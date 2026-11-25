// What a ring's scorekeeper page needs: the match on now, the next few, and
// their rule sets. Only for the device that has claimed the ring.
import { requireRingDevice } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";
import { HttpError, ok, ringNumberFrom, route } from "@/lib/server/http";
import { loadRingSnapshot } from "@/lib/server/ring-state";
import { pollHeaders } from "@/lib/server/storage-health";

export const GET = route(async (request, context: { params: Promise<{ ring: string }> }) => {
  const ringNumber = ringNumberFrom((await context.params).ring);
  await requireRingDevice(request, ringNumber);
  const snapshot = await loadRingSnapshot(await getDb(), ringNumber);
  if (!snapshot) throw new HttpError(404, "There is no ring with that number.");
  return ok(snapshot, { headers: pollHeaders("score") });
});
