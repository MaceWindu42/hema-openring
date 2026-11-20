// Downloads a rule set as a file that another club can import.
import { requireOrganiser } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";
import { exportRuleSet } from "@/lib/server/desk";
import { route } from "@/lib/server/http";

export const GET = route(async (request, context: { params: Promise<{ id: string }> }) => {
  await requireOrganiser(request);
  const { id } = await context.params;
  const file = await exportRuleSet(await getDb(), id);
  return new Response(file.text, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="${file.fileName}"`,
      "Cache-Control": "no-store",
    },
  });
});
