// Start anyway: a ring's scorekeeper starts a match before one of its
// fighters' rest is over. Only for the screen set as this ring's
// scorekeeper, and only for a match on this ring whose fighter is resting
// (see putMatchOnNow, which the desk's Put on now uses too). Answers with
// the ring's new picture, which offers the match.
import { z } from "zod";
import { requireRingDevice } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";
import { putMatchOnNow } from "@/lib/server/desk";
import { HttpError, assertSameOrigin, ok, readJson, ringNumberFrom, route } from "@/lib/server/http";
import { forgetPublicBody } from "@/lib/server/public-state";
import { loadRingSnapshot } from "@/lib/server/ring-state";

const body = z.object({ matchId: z.string().min(1).max(64) });

export const POST = route(async (request, context: { params: Promise<{ ring: string }> }) => {
  assertSameOrigin(request);
  const ringNumber = ringNumberFrom((await context.params).ring);
  await requireRingDevice(request, ringNumber);
  const { matchId } = await readJson(request, body);
  const db = await getDb();
  const message = await putMatchOnNow(db, matchId, { ringNumber });
  // The overview and the live page should see this the next time they ask.
  forgetPublicBody();
  const snapshot = await loadRingSnapshot(db, ringNumber);
  if (!snapshot) throw new HttpError(404, "There is no ring with that number.");
  return ok({ message, snapshot });
});
