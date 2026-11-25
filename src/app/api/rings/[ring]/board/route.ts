// What a ring's scoreboard shows. Read-only and open to anyone on the
// network: there is nothing here that changes a score.
import { getDb } from "@/lib/server/db";
import { HttpError, ok, ringNumberFrom, route } from "@/lib/server/http";
import { loadBoardState } from "@/lib/server/ring-state";
import { pollHeaders } from "@/lib/server/storage-health";

export const GET = route(async (_request, context: { params: Promise<{ ring: string }> }) => {
  const ringNumber = ringNumberFrom((await context.params).ring);
  const board = await loadBoardState(await getDb(), ringNumber);
  if (!board) throw new HttpError(404, "There is no ring with that number.");
  return ok(board, { headers: pollHeaders("board") });
});
