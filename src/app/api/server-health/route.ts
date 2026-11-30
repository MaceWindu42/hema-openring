// How the server's storage is doing, for the organiser desk: whether small
// writes are slow (as on a USB stick), the 90th percentile of the recent
// write timings in milliseconds, the longest the server was held up lately,
// and how often each kind of screen is being asked to check in because of
// it. Also OpenRing's version and how many minutes the event's clock is
// from UTC, for the status screen on the server rack (openring-status-screen
// on the server stick, whose own clock is on UTC). Read-only, and holds
// nothing private.
//
//   { "storage": "fast" | "slow", "writeMs": number | null,
//     "stallMs": number | null, "pollMs": { "score": 2000, "board": 1000, ... },
//     "version": "0.2.1", "utcOffsetMinutes": -300 }
import { APP_VERSION } from "@/lib/app";
import { POLL_BOUNDS, type PollKind } from "@/lib/poll-hint";
import { getDb } from "@/lib/server/db";
import { loadEventZone } from "@/lib/server/days";
import { ok, route } from "@/lib/server/http";
import { startStorageProbe, storageHealth, suggestedPollMs } from "@/lib/server/storage-health";
import { utcOffsetMinutes } from "@/lib/utc-offset";

export const dynamic = "force-dynamic";

// The event's distance from UTC, or nothing if the data file cannot be
// read just now: the rest of the answer still counts.
async function eventOffset(): Promise<number | undefined> {
  try {
    return utcOffsetMinutes(Date.now(), await loadEventZone(await getDb()));
  } catch {
    return undefined;
  }
}

export const GET = route(async () => {
  startStorageProbe();
  const pollMs = Object.fromEntries((Object.keys(POLL_BOUNDS) as PollKind[]).map((kind) => [kind, suggestedPollMs(kind)]));
  return ok({ ...storageHealth(), pollMs, version: APP_VERSION, utcOffsetMinutes: await eventOffset() });
});
