// One finished match's scorecard, for the live page when a phone taps it:
// the result and every exchange that counted, in order. Read-only and open
// to anyone on the network, like the rest of the live page. What it may
// carry is decided in loadPublicScorecard (public-state.ts).
import { getDb } from "@/lib/server/db";
import { fail, ok, route } from "@/lib/server/http";
import { loadPublicScorecard } from "@/lib/server/public-state";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export const GET = route(async (_request, context: Context) => {
  const { id } = await context.params;
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) return fail(404, "There is no finished match with that id.");
  const card = await loadPublicScorecard(await getDb(), id);
  if (!card) return fail(404, "There is no finished match with that id.");
  return ok(card);
});
