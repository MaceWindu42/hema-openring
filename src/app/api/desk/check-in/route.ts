// The check-in desk at the door: everything the check-in page shows (GET)
// and checking a person in or their gear for a division (POST). Both need
// the organiser sign-in.
import { z } from "zod";
import { GEAR_NOTE_MAX } from "@/lib/check-in";
import { requireOrganiser } from "@/lib/server/auth";
import { loadCheckIn, setCheckedIn, setGear } from "@/lib/server/check-in";
import { getDb } from "@/lib/server/db";
import { assertSameOrigin, ok, readJson, route } from "@/lib/server/http";
import { forgetPublicBody } from "@/lib/server/public-state";

const id = z.string().min(1).max(64);

const action = z.discriminatedUnion("action", [
  z.object({ action: z.literal("checkIn"), personId: id, checkedIn: z.boolean() }),
  z.object({
    action: z.literal("gear"),
    personId: id,
    divisionId: id,
    status: z.enum(["notYet", "passed", "needsFixing"]),
    note: z.string().max(GEAR_NOTE_MAX * 2, `Keep the note to ${GEAR_NOTE_MAX} letters or fewer.`).optional(),
  }),
]);

export const GET = route(async (request) => {
  await requireOrganiser(request);
  return ok(await loadCheckIn(await getDb()));
});

export const POST = route(async (request) => {
  assertSameOrigin(request);
  const organiser = await requireOrganiser(request);
  const input = await readJson(request, action);
  const db = await getDb();
  const message =
    input.action === "checkIn"
      ? await setCheckedIn(db, input.personId, input.checkedIn)
      : await setGear(db, input.personId, input.divisionId, input.status, input.note ?? "", new Date(), organiser.name);
  forgetPublicBody();
  return ok({ message, data: await loadCheckIn(db) });
});
