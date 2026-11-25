"use client";

// Keeps a page in step with the public picture of the event (see
// /api/live). Used by the overview screen and the live page.
//
// One request is in flight at a time and the next is only planned when the
// last has finished, so a slow or missing server cannot pile requests up. It
// never gives up: a screen left open all day carries on by itself when the
// server comes back. The server says how long to wait between requests
// (longer while its storage is slow), within the bounds in poll-hint.ts.
import { useEffect, useState } from "react";
import { freshLink, linkAnswered, linkFailed, linkSent, linkStatus, offlineAfterMs, type LinkFacts, type LinkStatus } from "@/lib/client/link-health";
import { POLL_BOUNDS, POLL_HEADER, pollWaitMs } from "@/lib/poll-hint";
import type { PublicState } from "@/lib/public-types";

export interface PublicLive {
  state: PublicState | null;
  // The server's clock minus this device's clock.
  offsetMs: number;
  // When the server last answered, on this device's clock. Null until it has.
  heardAt: number | null;
  // True when the server answered that the event has not been set up.
  notSetUp: boolean;
  // What the last few requests did, for linkStatusOf.
  link: LinkFacts;
  // How long this page waits between requests at the moment.
  pollMs: number;
}

const REQUEST_TIMEOUT_MS = 8000;

// "online", "slow", "offline" or "connecting", at the time now.
export function linkStatusOf(live: PublicLive, now: number): LinkStatus {
  return linkStatus(live.link, now, offlineAfterMs(live.pollMs, REQUEST_TIMEOUT_MS));
}

export function usePublicState(kind: "overview" | "live", options: { pauseWhenHidden?: boolean } = {}): PublicLive {
  const pauseWhenHidden = options.pauseWhenHidden ?? false;
  const [live, setLive] = useState<PublicLive>(() => ({
    state: null,
    offsetMs: 0,
    heardAt: null,
    notSetUp: false,
    link: freshLink(Date.now()),
    pollMs: POLL_BOUNDS[kind].fastMs,
  }));

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let running = false;
    let waitMs = POLL_BOUNDS[kind].fastMs;
    // Which picture this page already has, so the server can answer
    // "nothing new" instead of sending it again.
    let etag: string | null = null;

    const poll = async () => {
      if (stopped || running) return;
      if (timer) clearTimeout(timer);
      if (pauseWhenHidden && document.hidden) return;
      running = true;
      const sentAt = Date.now();
      setLive((before) => ({ ...before, link: linkSent(before.link, sentAt) }));
      const controller = new AbortController();
      const giveUp = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
      try {
        const response = await fetch(`/api/live?for=${kind}`, {
          cache: "no-store",
          headers: etag ? { "If-None-Match": etag } : undefined,
          signal: controller.signal,
        });
        const receivedAt = Date.now();
        waitMs = pollWaitMs(kind, response.headers.get(POLL_HEADER));
        // Every answer carries the server's time, taken to be the middle of
        // the request, which gives how far this device's clock is out.
        const middle = (sentAt + receivedAt) / 2;
        const serverTime = Number(response.headers.get("x-server-time"));
        const measured = Number.isFinite(serverTime) && serverTime > 0 ? serverTime - middle : null;
        const pollMs = waitMs;
        if (response.status === 304) {
          if (!stopped) {
            setLive((before) => ({
              ...before,
              offsetMs: measured ?? before.offsetMs,
              heardAt: receivedAt,
              notSetUp: false,
              link: linkAnswered(before.link, receivedAt),
              pollMs,
            }));
          }
        } else if (response.ok) {
          const state = (await response.json()) as PublicState | { notSetUp: true };
          if ("notSetUp" in state) {
            // Not set up yet: a normal answer, the same as a 409 from an
            // older server.
            etag = null;
            if (!stopped) setLive((before) => ({ ...before, state: null, heardAt: receivedAt, notSetUp: true, link: linkAnswered(before.link, receivedAt), pollMs }));
          } else {
            etag = response.headers.get("etag");
            const now = Date.now();
            if (!stopped) {
              setLive((before) => ({ state, offsetMs: measured ?? state.serverNow - middle, heardAt: now, notSetUp: false, link: linkAnswered(before.link, now), pollMs }));
            }
          }
        } else if (response.status === 409) {
          etag = null;
          if (!stopped) {
            setLive((before) => ({ ...before, state: null, heardAt: receivedAt, notSetUp: true, link: linkAnswered(before.link, receivedAt), pollMs }));
          }
        } else if (!stopped) {
          // The server answered, but with a fault: count it as no answer.
          setLive((before) => ({ ...before, link: linkFailed(before.link) }));
        }
      } catch {
        // No answer. The page says so once that has lasted a while.
        if (!stopped) setLive((before) => ({ ...before, link: linkFailed(before.link) }));
      } finally {
        clearTimeout(giveUp);
        running = false;
      }
      if (!stopped) timer = setTimeout(poll, waitMs);
    };

    void poll();
    const wake = () => void poll();
    window.addEventListener("online", wake);
    document.addEventListener("visibilitychange", wake);
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      window.removeEventListener("online", wake);
      document.removeEventListener("visibilitychange", wake);
    };
  }, [kind, pauseWhenHidden]);

  return live;
}

// The time now, refreshed on a timer so that clocks and countdowns move.
export function useNow(intervalMs: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}
