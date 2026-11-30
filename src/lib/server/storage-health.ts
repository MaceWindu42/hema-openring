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
// runs beside the server, so it never holds a request up. It also notes the
// longest time the server's one thread was held up in each interval (a save
// that waited for the storage, for example). The storage counts as slow
// while the 90th percentile of the last few write timings is at or over
// SLOW_WRITE_MS, or the thread was held up for STALL_MS or more in that
// time, and as fast again once those timings have aged out.
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { monitorEventLoopDelay, type IntervalHistogram } from "node:perf_hooks";
import { POLL_BOUNDS, POLL_HEADER, type PollKind } from "@/lib/poll-hint";
import { dataDir } from "./paths";

export const PROBE_EVERY_MS = 15_000;
// How many timings count: 12 at one every 15 seconds is the last 3 minutes.
export const WINDOW = 12;
// A small write that a solid-state drive does in a few milliseconds.
export const SLOW_WRITE_MS = 40;
// The server answering nobody for this long counts as slow too.
export const STALL_MS = 1000;

export interface StorageHealth {
  storage: "fast" | "slow";
  // The 90th percentile of the recent write timings, or null before the first.
  writeMs: number | null;
  // The longest the server's thread was held up lately, or null before the
  // first interval.
  stallMs: number | null;
}

interface Holder {
  samples: number[];
  stalls: number[];
  // Since the server started, for the event report (see
  // storageSinceStart): how many write timings, how many of them found the
  // storage slow, and the worst write and hold-up.
  checks: number;
  slowChecks: number;
  worstWriteMs: number | null;
  worstStallMs: number | null;
  timer: ReturnType<typeof setInterval> | null;
  probing: boolean;
  delays: IntervalHistogram | null;
}

const holder = globalThis as unknown as { __openringStorage?: Holder };

function state(): Holder {
  holder.__openringStorage ??= { samples: [], stalls: [], checks: 0, slowChecks: 0, worstWriteMs: null, worstStallMs: null, timer: null, probing: false, delays: null };
  return holder.__openringStorage;
}

// Notes how long one write took.
export function noteWriteMs(ms: number): void {
  const held = state();
  const samples = held.samples;
  samples.push(Math.max(0, ms));
  if (samples.length > WINDOW) samples.splice(0, samples.length - WINDOW);
  held.checks += 1;
  held.worstWriteMs = Math.max(held.worstWriteMs ?? 0, Math.max(0, ms));
  if (storageHealth().storage === "slow") held.slowChecks += 1;
}

// Notes the longest the server's thread was held up in one interval.
export function noteStallMs(ms: number): void {
  const held = state();
  const stalls = held.stalls;
  stalls.push(Math.max(0, ms));
  if (stalls.length > WINDOW) stalls.splice(0, stalls.length - WINDOW);
  held.worstStallMs = Math.max(held.worstStallMs ?? 0, Math.max(0, ms));
}

export function storageHealth(): StorageHealth {
  const held = state();
  const samples = [...held.samples].sort((a, b) => a - b);
  const p90 = samples.length === 0 ? null : samples[Math.min(samples.length - 1, Math.floor(samples.length * 0.9))];
  const stall = held.stalls.length === 0 ? null : Math.max(...held.stalls);
  const slow = (p90 !== null && p90 >= SLOW_WRITE_MS) || (stall !== null && stall >= STALL_MS);
  return {
    storage: slow ? "slow" : "fast",
    writeMs: p90 === null ? null : Math.round(p90),
    stallMs: stall === null ? null : Math.round(stall),
  };
}

export interface StorageSinceStart {
  checks: number;
  slowChecks: number;
  worstWriteMs: number | null;
  worstStallMs: number | null;
}

// How the storage has done since the server started, for the event report.
export function storageSinceStart(): StorageSinceStart {
  const held = state();
  return {
    checks: held.checks,
    slowChecks: held.slowChecks,
    worstWriteMs: held.worstWriteMs === null ? null : Math.round(held.worstWriteMs),
    worstStallMs: held.worstStallMs === null ? null : Math.round(held.worstStallMs),
  };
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
  held.delays = monitorEventLoopDelay({ resolution: 20 });
  held.delays.enable();
  const probe = async () => {
    if (held.delays && held.delays.count > 0) {
      noteStallMs(held.delays.max / 1e6);
      held.delays.reset();
    }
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
  held?.delays?.disable();
  holder.__openringStorage = undefined;
}
