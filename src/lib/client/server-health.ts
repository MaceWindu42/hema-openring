"use client";

// Whether the server's storage is slow (as on a USB stick), for a calm note
// on the desk's Today page. Read from GET /api/server-health, which older
// servers do not have: anything but a clear answer means "say nothing".
import { useEffect, useState } from "react";

export type StorageSpeed = "fast" | "slow";

// How often the desk asks. Storage does not change speed from one minute to
// the next.
export const SERVER_HEALTH_MS = 45_000;

export async function readServerHealth(fetchImpl: typeof fetch = fetch, timeoutMs = 5000): Promise<StorageSpeed | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl("/api/server-health", { cache: "no-store", credentials: "same-origin", signal: controller.signal });
    if (!response.ok) return null;
    const body = (await response.json()) as { storage?: unknown };
    return body && (body.storage === "fast" || body.storage === "slow") ? body.storage : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// The storage speed, asked now and then while the page is open. Null until
// known, and whenever the server does not say.
export function useServerHealth(): StorageSpeed | null {
  const [speed, setSpeed] = useState<StorageSpeed | null>(null);
  useEffect(() => {
    let stopped = false;
    const ask = async () => {
      if (document.hidden) return;
      const answer = await readServerHealth();
      if (!stopped) setSpeed(answer);
    };
    void ask();
    const timer = setInterval(ask, SERVER_HEALTH_MS);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, []);
  return speed;
}
