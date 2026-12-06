"use client";

// Keeps a scorekeeper page in step with the server, and keeps it working
// when the server cannot be reached.
//
// One loop runs for as long as the page is open. Each turn it either sends
// the oldest waiting entries or, when nothing is waiting, asks for the latest
// picture of the ring. Only one request is ever in flight, so answers cannot
// arrive out of order, and requests never pile up behind a slow server.
//
// The connection is only called offline after several requests in a row
// got no answer, or nothing was heard for 10 seconds (see link-health.ts).
// A request that takes more than 3 seconds makes it "slow" instead, and
// the page carries on as before.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { storageKeys } from "@/lib/client/api";
import { freshLink, linkAnswered, linkFailed, linkSent, linkStatus, type LinkFacts } from "@/lib/client/link-health";
import { POLL_BOUNDS, POLL_HEADER, pollWaitMs } from "@/lib/poll-hint";
import { newEntryId, OfflineQueue, type RejectedEntry, type SendOutcome } from "@/lib/offline-queue";
import { MAX_BATCH, type ReceiveResponse, type RingSnapshot, type WireEntry } from "@/lib/ring-types";
import { buildRingView, type RingView } from "@/lib/ring-view";
import { clockReadingMs, type LogEntry } from "@/lib/scoring/score";

export type LinkState = "connecting" | "online" | "offline" | "refused";

// How long one request may wait for its answer.
const REQUEST_TIMEOUT_MS = 8000;
// How often the connection's state is looked at again while waiting.
const LOOK_EVERY_MS = 500;

interface Saved {
  snapshot: RingSnapshot;
  offsetMs: number;
}

// An entry before it is given an id, a clock reading and a match.
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
export type NewEntry = DistributiveOmit<LogEntry, "id" | "clockMs" | "at"> & { clockMs?: number };

function readSaved(ringNumber: number): Saved | null {
  try {
    const text = window.localStorage.getItem(storageKeys.snapshot(ringNumber));
    if (!text) return null;
    const saved = JSON.parse(text) as Saved;
    return saved && saved.snapshot && Array.isArray(saved.snapshot.matches) ? saved : null;
  } catch {
    return null;
  }
}

async function request(path: string, init?: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(path, { ...init, credentials: "same-origin", cache: "no-store", signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function errorMessage(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { error?: string };
    if (typeof body.error === "string") return body.error;
  } catch {
    // Fall through to the general message.
  }
  return "The server refused this screen.";
}

export function useRing(ringNumber: number) {
  const [saved, setSaved] = useState<Saved | null>(null);
  const [pending, setPending] = useState<WireEntry[]>([]);
  const [link, setLink] = useState<LinkState>("connecting");
  // True while the server is answering, but slowly. The link stays
  // "online" then: entries are still being sent.
  const [slow, setSlow] = useState(false);
  const [refusedMessage, setRefusedMessage] = useState<string | null>(null);
  const [rejected, setRejected] = useState<RejectedEntry[]>([]);
  const [saveFailed, setSaveFailed] = useState(false);
  const [ready, setReady] = useState(false);

  const queueRef = useRef<OfflineQueue | null>(null);
  const kickRef = useRef<() => void>(() => {});
  // Takes a picture of the ring the server sent in answer to something
  // other than the usual requests (Start anyway).
  const applyRef = useRef<(snapshot: RingSnapshot, sentAt: number, receivedAt: number) => void>(() => {});
  const viewRef = useRef<RingView>({ current: null, upcoming: [], skipped: [], resting: [], onDeck: null, afterThat: null, finishedHere: 0 });
  // This device's time, moved on every few seconds while a fighter is
  // resting, so that a match comes back by itself when the rest is over,
  // with or without a connection.
  const [restNow, setRestNow] = useState(0);
  // True while the server cannot be reached (or will not answer this screen).
  // The view then stops waiting to hear that a busy fighter is free.
  const offline = link === "offline" || link === "refused";
  const offlineRef = useRef(offline);

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let running = false;
    let runAgain = false;
    let online = false;
    // How long to wait before asking again when nothing is waiting to be
    // sent: 2 seconds, or up to 3 when the server asks for longer.
    let idleMs: number = POLL_BOUNDS.score.fastMs;
    let facts: LinkFacts = freshLink(Date.now());
    let refused = false;

    // Shows what the facts say now. Called after every request and on a
    // timer, so a request that is still waiting turns the link "slow" and
    // then "offline" while it waits.
    const show = () => {
      if (stopped) return;
      if (refused) {
        setSlow(false);
        setLink("refused");
        return;
      }
      const status = linkStatus(facts, Date.now());
      setSlow(status === "slow");
      setLink(status === "slow" ? "online" : status);
    };
    const looking = setInterval(show, LOOK_EVERY_MS);

    const applySnapshot = (snapshot: RingSnapshot, sentAt: number, receivedAt: number) => {
      // The server's clock minus this device's clock, taking the middle of
      // the request as the moment the server answered.
      const offsetMs = snapshot.serverNow - (sentAt + receivedAt) / 2;
      const next = { snapshot, offsetMs };
      setSaved(next);
      try {
        window.localStorage.setItem(storageKeys.snapshot(ringNumber), JSON.stringify(next));
      } catch {
        // Not being able to save the picture only matters after a reload.
      }
    };

    const markSent = () => {
      facts = linkSent(facts, Date.now());
    };
    const markOnline = () => {
      online = true;
      refused = false;
      facts = linkAnswered(facts, Date.now());
      setRefusedMessage(null);
      show();
    };
    const markOffline = () => {
      online = false;
      facts = linkFailed(facts);
      show();
    };
    const markRefused = (message: string) => {
      online = false;
      refused = true;
      // The server did answer: it is reachable, but will not take this screen.
      facts = linkAnswered(facts, Date.now());
      setRefusedMessage(message);
      show();
    };

    const send = async (entries: WireEntry[]): Promise<SendOutcome> => {
      const sentAt = Date.now();
      markSent();
      let response: Response;
      try {
        response = await request(`/api/rings/${ringNumber}/exchanges`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sentAt, entries }),
        });
      } catch {
        markOffline();
        return { kind: "offline" };
      }
      if (response.status >= 400 && response.status < 500) {
        const message = await errorMessage(response);
        markRefused(message);
        return { kind: "refused", message };
      }
      if (!response.ok) {
        markOffline();
        return { kind: "offline" };
      }
      try {
        const body = (await response.json()) as ReceiveResponse;
        applySnapshot(body.snapshot, sentAt, Date.now());
        markOnline();
        return { kind: "delivered", verdicts: body.results };
      } catch {
        markOffline();
        return { kind: "offline" };
      }
    };

    const refresh = async () => {
      const sentAt = Date.now();
      markSent();
      try {
        const response = await request(`/api/rings/${ringNumber}/score`);
        idleMs = pollWaitMs("score", response.headers.get(POLL_HEADER));
        if (response.status >= 400 && response.status < 500) {
          markRefused(await errorMessage(response));
          return;
        }
        if (!response.ok) {
          markOffline();
          return;
        }
        applySnapshot((await response.json()) as RingSnapshot, sentAt, Date.now());
        markOnline();
      } catch {
        markOffline();
      }
    };

    const queue = new OfflineQueue(
      {
        read: () => window.localStorage.getItem(storageKeys.queue(ringNumber)),
        write: (value) => window.localStorage.setItem(storageKeys.queue(ringNumber), value),
      },
      send,
      MAX_BATCH,
    );
    queueRef.current = queue;

    const run = async () => {
      if (stopped) return;
      if (running) {
        runAgain = true;
        return;
      }
      running = true;
      if (timer) clearTimeout(timer);
      try {
        if (queue.size > 0) {
          const result = await queue.flush();
          if (stopped) return;
          setPending([...queue.pending]);
          setSaveFailed(queue.saveFailed);
          if (result.rejected.length > 0) setRejected((earlier) => [...earlier, ...result.rejected]);
        } else {
          await refresh();
        }
      } finally {
        running = false;
      }
      if (stopped) return;
      // Go straight round again if something is waiting and the server is
      // answering: entries are never held back. Otherwise wait a moment.
      const soon = runAgain || (queue.size > 0 && online);
      runAgain = false;
      timer = setTimeout(run, soon ? 0 : idleMs);
    };
    kickRef.current = () => void run();
    applyRef.current = (snapshot, sentAt, receivedAt) => {
      applySnapshot(snapshot, sentAt, receivedAt);
      markOnline();
    };

    // Pick up where the page left off before a reload. This reads the
    // device's own storage, which only exists once the page is in a browser.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSaved(readSaved(ringNumber));
    setPending([...queue.pending]);
    setReady(true);
    void run();

    const wake = () => void run();
    window.addEventListener("online", wake);
    document.addEventListener("visibilitychange", wake);
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      clearInterval(looking);
      window.removeEventListener("online", wake);
      document.removeEventListener("visibilitychange", wake);
    };
  }, [ringNumber]);

  const anyResting = saved?.snapshot.matches.some((match) => match.rest) ?? false;
  useEffect(() => {
    if (!anyResting) return;
    const timer = setInterval(() => setRestNow(Date.now()), 2000);
    return () => clearInterval(timer);
  }, [anyResting]);
  // Until the first tick, buildRingView reads the time itself.
  const restClock = anyResting && restNow > 0 ? restNow : undefined;
  const view = useMemo(
    () => buildRingView(saved?.snapshot ?? null, pending, saved?.offsetMs ?? 0, { offline, now: restClock }),
    [saved, pending, offline, restClock],
  );
  useEffect(() => {
    viewRef.current = view;
    offlineRef.current = offline;
  }, [view, offline]);

  // Records an entry for the match on now. Returns false if there is none.
  const record = useCallback((entry: NewEntry): boolean => {
    const queue = queueRef.current;
    const current = viewRef.current.current;
    if (!queue || !current) return false;
    const clockMs = entry.clockMs ?? clockReadingMs(current.state.clock, Date.now(), current.state.clockLimitMs);
    const wire = {
      ...entry,
      id: newEntryId(),
      matchId: current.match.id,
      clockMs,
      createdAt: Date.now(),
    } as WireEntry;
    queue.add(wire);
    setPending([...queue.pending]);
    setSaveFailed(queue.saveFailed);
    // Work out the new picture now, so that a second entry made in the same
    // moment (stop the clock, then record a hit) sees the first.
    viewRef.current = buildRingView(saved?.snapshot ?? null, queue.pending, saved?.offsetMs ?? 0, { offline: offlineRef.current });
    kickRef.current();
    return true;
  }, [saved]);

  // Records a gear check from the ring's gear check round, in the fighter's
  // first waiting match (not always the one on now).
  const recordFor = useCallback(
    (matchId: string, entry: NewEntry): boolean => {
      const queue = queueRef.current;
      if (!queue) return false;
      const wire = { ...entry, id: newEntryId(), matchId, clockMs: entry.clockMs ?? 0, createdAt: Date.now() } as WireEntry;
      queue.add(wire);
      setPending([...queue.pending]);
      setSaveFailed(queue.saveFailed);
      viewRef.current = buildRingView(saved?.snapshot ?? null, queue.pending, saved?.offsetMs ?? 0, { offline: offlineRef.current });
      kickRef.current();
      return true;
    },
    [saved],
  );

  const dismissRejected = useCallback(() => setRejected([]), []);

  // Start anyway: asks the server to let a match start before a fighter's
  // rest is over (see src/app/api/rings/[ring]/start-anyway/route.ts). It
  // needs the server, which decides for every screen. Gives back null when
  // it was done, else what to tell the person at the table.
  const startAnyway = useCallback(
    async (matchId: string): Promise<string | null> => {
      const sentAt = Date.now();
      let response: Response;
      try {
        response = await request(`/api/rings/${ringNumber}/start-anyway`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ matchId }),
        });
      } catch {
        return "This screen cannot reach the server just now, so the match was not started. Try again in a moment.";
      }
      if (!response.ok) return errorMessage(response);
      try {
        const body = (await response.json()) as { snapshot: RingSnapshot };
        applyRef.current(body.snapshot, sentAt, Date.now());
        return null;
      } catch {
        return "The server's answer did not arrive in full. The match shows here as soon as this screen next hears from the server.";
      }
    },
    [ringNumber],
  );

  return {
    ready,
    view,
    viewRef,
    snapshot: saved?.snapshot ?? null,
    // The server's clock minus this device's clock.
    offsetMs: saved?.offsetMs ?? 0,
    pendingCount: pending.length,
    link,
    // True while the link is "online" but answers are taking more than 3
    // seconds, or one or two in a row went missing: show "Slow connection".
    slow,
    refusedMessage,
    rejected,
    dismissRejected,
    saveFailed,
    record,
    recordFor,
    startAnyway,
  };
}
