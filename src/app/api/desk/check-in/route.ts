// The check-in desk at the door: everything the check-in page shows (GET)
// and checking a person in or their gear for a division (POST), and
// withdrawing a person from the whole event: "?withdraw=<person id>" says
// what that would do in each of their divisions, and the "withdrawEvent"
// action does it. Checking in and gear are allowed to a check-in helper
// too; withdrawing needs the organiser sign-in.
import { z } from "zod";
import { GEAR_NOTE_MAX } from "@/lib/check-in";
import { requireDeskUser, requireOrganiser } from "@/lib/server/auth";
import { loadCheckIn, setCheckedIn, setGear } from "@/lib/server/check-in";
import { WITHDRAW_NOTE_MAX, eventWithdrawalPreview, withdrawFromEvent } from "@/lib/server/withdrawals";
import { getDb } from "@/lib/server/db";
import { assertSameOrigin, ok, readJson, route } from "@/lib/server/http";
import { forgetPublicBody } from "@/lib/server/public-state";

const id = z.string().min(1).max(64);

const action = z.discriminatedUnion("action", [
  z.object({ action: z.literal("checkIn"), personId: id, checkedIn: z.boolean(), dayId: id.nullish() }),
  z.object({
    action: z.literal("gear"),
    personId: id,
    divisionId: id,
    status: z.enum(["notYet", "passed", "needsFixing"]),
    note: z.string().max(GEAR_NOTE_MAX * 2, `Keep the note to ${GEAR_NOTE_MAX} letters or fewer.`).optional(),
    dayId: id.nullish(),
  }),
  z.object({
    action: z.literal("withdrawEvent"),
    personId: id,
    reason: z.enum(["injury", "left", "disqualified", "other"], "Choose why they are withdrawing."),
    note: z.string().max(WITHDRAW_NOTE_MAX * 2).optional(),
    dayId: id.nullish(),
  }),
]);

// "?day=<id>" shows another day than the one running.
export const GET = route(async (request) => {
  const params = new URL(request.url).searchParams;
  const withdraw = params.get("withdraw");
  if (withdraw) {
    await requireOrganiser(request);
    return ok({ preview: await eventWithdrawalPreview(await getDb(), withdraw.slice(0, 64)) });
  }
  await requireDeskUser(request);
  return ok(await loadCheckIn(await getDb(), Date.now(), params.get("day")));
});

export const POST = route(async (request) => {
  assertSameOrigin(request);
  const user = await requireDeskUser(request);
  const input = await readJson(request, action);
  // A withdrawal changes divisions and matches: organisers only.
  if (input.action === "withdrawEvent") await requireOrganiser(request);
  const db = await getDb();
  const message =
    input.action === "checkIn"
      ? await setCheckedIn(db, input.personId, input.checkedIn, new Date(), input.dayId)
      : input.action === "withdrawEvent"
        ? await withdrawFromEvent(db, input.personId, { reason: input.reason, note: input.note })
        : await setGear(db, input.personId, input.divisionId, input.status, input.note ?? "", new Date(), user.name, input.dayId);
  forgetPublicBody();
  return ok({ message, data: await loadCheckIn(db, Date.now(), input.dayId) });
});
