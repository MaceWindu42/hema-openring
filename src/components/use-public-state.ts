"use client";

// Keeps a page in step with the public picture of the event (see
// /api/live). Used by the overview screen and the live page.
//
// One request is in flight at a time and the next is only planned when the
// last has finished, so a slow or missing server cannot pile requests up. It
// never gives up: a screen left open all day carries on by itself when the
// server comes back.
import { useEffect, useState } from "react";
import type { PublicState } from "@/lib/public-types";

export interface PublicLive {
  state: PublicState | null;
  // The server's clock minus this device's clock.
  offsetMs: number;
  // When the server last answered, on this device's clock. Null until it has.
  heardAt: number | null;
  // True when the server answered that the event has not been set up.
  notSetUp: boolean;
}

const REQUEST_TIMEOUT_MS = 5000;

export function usePublicState(pollMs: number, options: { pauseWhenHidden?: boolean } = {}): PublicLive {
  const pauseWhenHidden = options.pauseWhenHidden ?? false;
  const [live, setLive] = useState<PublicLive>({ state: null, offsetMs: 0, heardAt: null, notSetUp: false });

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let running = false;
    // Which picture this page already has, so the server can answer
    // "nothing new" instead of sending it again.
    let etag: string | null = null;

    const poll = async () => {
      if (stopped || running) return;
      if (timer) clearTimeout(timer);
      if (pauseWhenHidden && document.hidden) return;
      running = true;
      const sentAt = Date.now();
      const controller = new AbortController();
      const giveUp = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
      try {
        const response = await fetch("/api/live", {
          cache: "no-store",
          headers: etag ? { "If-None-Match": etag } : undefined,
          signal: controller.signal,
        });
        const receivedAt = Date.now();
        // Every answer carries the server's time, taken to be the middle of
        // the request, which gives how far this device's clock is out.
        const middle = (sentAt + receivedAt) / 2;
        const serverTime = Number(response.headers.get("x-server-time"));
        const measured = Number.isFinite(serverTime) && serverTime > 0 ? serverTime - middle : null;
        if (response.status === 304) {
          if (!stopped) setLive((before) => ({ ...before, offsetMs: measured ?? before.offsetMs, heardAt: receivedAt, notSetUp: false }));
        } else if (response.ok) {
          const state = (await response.json()) as PublicState;
          etag = response.headers.get("etag");
          if (!stopped) setLive({ state, offsetMs: measured ?? state.serverNow - middle, heardAt: Date.now(), notSetUp: false });
        } else if (response.status === 409) {
          etag = null;
          if (!stopped) setLive((before) => ({ ...before, state: null, heardAt: receivedAt, notSetUp: true }));
        }
      } catch {
        // No answer. The page says so once the silence has lasted a while.
      } finally {
        clearTimeout(giveUp);
        running = false;
      }
      if (!stopped) timer = setTimeout(poll, pollMs);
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
  }, [pollMs, pauseWhenHidden]);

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
