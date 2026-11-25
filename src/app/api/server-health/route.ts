// How the server's storage is doing, for the organiser desk: whether small
// writes are slow (as on a USB stick), the 90th percentile of the recent
// write timings in milliseconds, the longest the server was held up lately,
// and how often each kind of screen is being asked to check in because of
// it. Read-only, and holds nothing private.
//
//   { "storage": "fast" | "slow", "writeMs": number | null,
//     "stallMs": number | null, "pollMs": { "score": 2000, "board": 1000, ... } }
import { POLL_BOUNDS, type PollKind } from "@/lib/poll-hint";
import { ok, route } from "@/lib/server/http";
import { startStorageProbe, storageHealth, suggestedPollMs } from "@/lib/server/storage-health";

export const dynamic = "force-dynamic";

export const GET = route(async () => {
  startStorageProbe();
  const pollMs = Object.fromEntries((Object.keys(POLL_BOUNDS) as PollKind[]).map((kind) => [kind, suggestedPollMs(kind)]));
  return ok({ ...storageHealth(), pollMs });
});
