// The day planner on the desk: every ring's list as a timeline with rough
// times, and the clash table. Needs the organiser sign-in. Changes to the
// running order go through the desk's own address (moveMatch, shiftMatch,
// putMatchOnNow).
import { requireOrganiser } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";
import { ok, route } from "@/lib/server/http";
import { loadPlanner } from "@/lib/server/planner";

export const GET = route(async (request) => {
  await requireOrganiser(request);
  // "?day=<id>" plans another day than the one running.
  return ok(await loadPlanner(await getDb(), Date.now(), new URL(request.url).searchParams.get("day")));
});
