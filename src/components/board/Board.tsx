"use client";

// The scoreboard for one ring, for a TV facing the fighters and the crowd.
// It only reads: it asks the server for the ring's state once a second (up
// to every 3 seconds while the server's storage is slow, as the server
// says) and draws it. If the server stops answering it says so, quietly in
// a corner, so nobody mistakes an old score for the current one.
//
// The pictures it draws are in BoardScreen.tsx, sized for a TV across a
// hall at 1920 by 1080 or 1280 by 720 (see docs/DESIGN.md).
import { useEffect, useState } from "react";
import { freshLink, linkAnswered, linkFailed, linkSent, linkStatus, offlineAfterMs, type LinkFacts } from "@/lib/client/link-health";
import { POLL_BOUNDS, POLL_HEADER, pollWaitMs } from "@/lib/poll-hint";
import type { BoardState } from "@/lib/ring-types";
import { BoardScreen, ConnectingScreen } from "./BoardScreen";
import { CloseBoardButton } from "./CloseBoardButton";

// How long one request may wait for its answer.
const REQUEST_TIMEOUT_MS = 8000;

interface Live {
  board: BoardState;
  // The server's clock minus this screen's clock.
  offsetMs: number;
  receivedAt: number;
}

export function Board({ ringNumber }: { ringNumber: number }) {
  const [live, setLive] = useState<Live | null>(null);
  const [missing, setMissing] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [link, setLink] = useState<LinkFacts>(() => freshLink(Date.now()));
  const [pollMs, setPollMs] = useState(POLL_BOUNDS.board.fastMs);

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    // The next request is only planned when this one has finished, so
    // requests never pile up behind a slow server.
    const poll = async () => {
      const sentAt = Date.now();
      setLink((before) => linkSent(before, sentAt));
      const controller = new AbortController();
      const giveUp = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
      let waitMs: number = POLL_BOUNDS.board.fastMs;
      try {
        const response = await fetch(`/api/rings/${ringNumber}/board`, { cache: "no-store", signal: controller.signal });
        waitMs = pollWaitMs("board", response.headers.get(POLL_HEADER));
        if (response.status === 404) {
          if (!stopped) {
            setMissing(true);
            setLink((before) => linkAnswered(before, Date.now()));
          }
        } else if (response.ok) {
          const board = (await response.json()) as BoardState | { notSetUp: true };
          const receivedAt = Date.now();
          if ("notSetUp" in board) {
            // The event is not set up yet: shown like a ring that is not there.
            if (!stopped) {
              setMissing(true);
              setLink((before) => linkAnswered(before, receivedAt));
            }
          } else if (!stopped) {
            setMissing(false);
            setLive({ board, offsetMs: board.serverNow - (sentAt + receivedAt) / 2, receivedAt });
            setLink((before) => linkAnswered(before, receivedAt));
          }
        } else if (!stopped) {
          setLink(linkFailed);
        }
      } catch {
        // No answer. The mark appears once that has lasted long enough.
        if (!stopped) setLink(linkFailed);
      } finally {
        clearTimeout(giveUp);
      }
      if (!stopped) {
        setPollMs(waitMs);
        timer = setTimeout(poll, waitMs);
      }
    };
    void poll();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
    };
  }, [ringNumber]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(timer);
  }, []);

  // When this screen first saw the current last action, so the bar can show
  // it for a few seconds and then fade. An older server sends no id: the
  // words themselves stand in for it. This is the documented way to reset
  // state when something it depends on changes.
  const current = live?.board.current ?? null;
  const actionKey = current?.lastAction?.id ?? current?.lastExchange ?? null;
  const [seen, setSeen] = useState<{ key: string | null; at: number }>({ key: null, at: 0 });
  if (seen.key !== actionKey) setSeen({ key: actionKey, at: now });

  if (!live) {
    return (
      <>
        <ConnectingScreen ringNumber={ringNumber} missing={missing} />
        <CloseBoardButton />
      </>
    );
  }

  // "Reconnecting" only after several answers in a row are missing, not
  // after one slow one (see link-health.ts).
  const status = linkStatus(link, now, offlineAfterMs(pollMs, REQUEST_TIMEOUT_MS));
  return (
    <>
      <BoardScreen board={live.board} serverNow={now + live.offsetMs} link={status} actionAgeMs={now - seen.at} />
      <CloseBoardButton />
    </>
  );
}
