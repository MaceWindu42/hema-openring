// How quickly this server's storage takes a small write, and how often the
// screens should ask for news because of it.
//
// A cheap USB stick takes small writes slowly: each saved score entry waits
// for the stick, and while it waits the server answers nobody. When that is
// so, the screens are asked to check in less often, which leaves the stick
// more time for the writes that matter. Score entries are never held back.
//
// Every PROBE_EVERY_MS the server writes one small file in its data folder
// and waits until the storage says it is safely stored, timing it. That
// runs beside the server, so it never holds a request up. The storage counts
// as slow while the 90th percentile of the last few timings is at or over
// SLOW_WRITE_MS, and as fast again once the slow timings have aged out.
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { POLL_BOUNDS, POLL_HEADER, type PollKind } from "@/lib/poll-hint";
import { dataDir } from "./paths";

export const PROBE_EVERY_MS = 15_000;
// How many timings count: 12 at one every 15 seconds is the last 3 minutes.
export const WINDOW = 12;
// A small write that a solid-state drive does in a few milliseconds.
export const SLOW_WRITE_MS = 40;

export interface StorageHealth {
  storage: "fast" | "slow";
  // The 90th percentile of the recent write timings, or null before the first.
  writeMs: number | null;
}

interface Holder {
  samples: number[];
  timer: ReturnType<typeof setInterval> | null;
  probing: boolean;
}

const holder = globalThis as unknown as { __openringStorage?: Holder };

function state(): Holder {
  holder.__openringStorage ??= { samples: [], timer: null, probing: false };
  return holder.__openringStorage;
}

// Notes how long one write took.
export function noteWriteMs(ms: number): void {
  const samples = state().samples;
  samples.push(Math.max(0, ms));
  if (samples.length > WINDOW) samples.splice(0, samples.length - WINDOW);
}

export function storageHealth(): StorageHealth {
  const samples = [...state().samples].sort((a, b) => a - b);
  if (samples.length === 0) return { storage: "fast", writeMs: null };
  const p90 = samples[Math.min(samples.length - 1, Math.floor(samples.length * 0.9))];
  return { storage: p90 >= SLOW_WRITE_MS ? "slow" : "fast", writeMs: Math.round(p90) };
}

// How long a kind of screen should wait before asking again.
export function suggestedPollMs(kind: PollKind): number {
  const bounds = POLL_BOUNDS[kind];
  return storageHealth().storage === "slow" ? bounds.slowMs : bounds.fastMs;
}

// The header that carries the suggestion, for a poll's answer. Also makes
// sure the timing has started.
export function pollHeaders(kind: PollKind): Record<string, string> {
  startStorageProbe();
  return { [POLL_HEADER]: String(suggestedPollMs(kind)) };
}

// Times one small write that waits until the data is really stored.
export async function probeOnce(folder = dataDir()): Promise<number | null> {
  const file = path.join(folder, ".storage-check");
  const started = performance.now();
  let handle: fs.FileHandle | null = null;
  try {
    handle = await fs.open(file, "w");
    await handle.write(crypto.randomBytes(4096));
    await handle.datasync();
  } catch {
    return null;
  } finally {
    await handle?.close().catch(() => undefined);
  }
  return performance.now() - started;
}

// Starts timing writes, once. Not in tests, which feed timings themselves.
export function startStorageProbe(): void {
  const held = state();
  if (held.timer || process.env.NODE_ENV === "test") return;
  const probe = async () => {
    if (held.probing) return;
    held.probing = true;
    try {
      const ms = await probeOnce();
      if (ms !== null) noteWriteMs(ms);
    } finally {
      held.probing = false;
    }
  };
  held.timer = setInterval(() => void probe(), PROBE_EVERY_MS);
  held.timer.unref?.();
  void probe();
}

// Forgets every timing. For tests.
export function forgetStorageHealth(): void {
  const held = holder.__openringStorage;
  if (held?.timer) clearInterval(held.timer);
  holder.__openringStorage = undefined;
}
