// The schedule on the desk: each division's rough times, warnings and the
// plain text to paste. Needs the organiser sign-in. Changes go through the
// desk's own address (setDivisionSchedule).
import { requireOrganiser } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";
import { ok, route } from "@/lib/server/http";
import { loadSchedule } from "@/lib/server/schedule";

export const GET = route(async (request) => {
  await requireOrganiser(request);
  return ok(await loadSchedule(await getDb()));
});
