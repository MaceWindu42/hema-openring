// What a ring's scoreboard shows. Read-only and open to anyone on the
// network: there is nothing here that changes a score. Before the event is
// set up the answer is a plain {"notSetUp": true}, a normal state the
// scoreboard shows, not a fault.
import { getDb } from "@/lib/server/db";
import { HttpError, ok, ringNumberFrom, route } from "@/lib/server/http";
import { getTournament } from "@/lib/server/auth";
import { loadBoardState } from "@/lib/server/ring-state";
import { pollHeaders } from "@/lib/server/storage-health";

export const GET = route(async (_request, context: { params: Promise<{ ring: string }> }) => {
  const ringNumber = ringNumberFrom((await context.params).ring);
  const db = await getDb();
  if (!(await getTournament(db))) return ok({ notSetUp: true }, { headers: pollHeaders("board") });
  const board = await loadBoardState(db, ringNumber);
  if (!board) throw new HttpError(404, "There is no ring with that number.");
  return ok(board, { headers: pollHeaders("board") });
});
