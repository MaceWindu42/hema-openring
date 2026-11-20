// Receives what a scorekeeper entered. Safe to send the same entries again:
// see src/lib/server/receive.ts.
import { batchSchema } from "@/lib/entries-schema";
import type { ReceiveResponse } from "@/lib/ring-types";
import { requireRingDevice } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";
import { HttpError, assertSameOrigin, ok, readJson, ringNumberFrom, route } from "@/lib/server/http";
import { receiveEntries } from "@/lib/server/receive";
import { loadRingSnapshot } from "@/lib/server/ring-state";

export const POST = route(async (request, context: { params: Promise<{ ring: string }> }) => {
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
  });
  const snapshot = await loadRingSnapshot(db, ringNumber);
  if (!snapshot) throw new HttpError(404, "There is no ring with that number.");
  const body: ReceiveResponse = { results, snapshot };
  return ok(body);
});
