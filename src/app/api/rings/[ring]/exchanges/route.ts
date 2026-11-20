// Receives what a scorekeeper entered. Safe to send the same entries again:
// see src/lib/server/receive.ts.
import { batchSchema } from "@/lib/entries-schema";
import type { ReceiveResponse } from "@/lib/ring-types";
import { requireRingDevice } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";
import { HttpError, assertSameOrigin, ok, readJson, ringNumberFrom, route } from "@/lib/server/http";
import { forgetPublicBody } from "@/lib/server/public-state";
import { receiveEntries } from "@/lib/server/receive";
import { loadRingSnapshot } from "@/lib/server/ring-state";

export const POST = route(async (request, context: { params: Promise<{ ring: string }> }) => {
  // Note the time before doing anything else, so that the time each entry
  // happened is not pushed later by the checks below.
  const arrivedAt = Date.now();
  assertSameOrigin(request);
  const ringNumber = ringNumberFrom((await context.params).ring);
  const device = await requireRingDevice(request, ringNumber);
  const batch = await readJson(request, batchSchema);
  const db = await getDb();
  const results = await receiveEntries(db, {
    ringNumber,
    deviceId: device.id,
    sentAt: batch.sentAt,
    entries: batch.entries,
    now: arrivedAt,
  });
  // The overview and the live page should see this the next time they ask.
  forgetPublicBody();
  const snapshot = await loadRingSnapshot(db, ringNumber);
  if (!snapshot) throw new HttpError(404, "There is no ring with that number.");
  const body: ReceiveResponse = { results, snapshot };
  return ok(body);
});
