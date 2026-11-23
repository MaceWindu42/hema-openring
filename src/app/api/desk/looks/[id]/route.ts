// Downloads a saved look (corner names, colours and logo) as a small file
// that another event's server can import.
import { requireOrganiser } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";
import { route } from "@/lib/server/http";
import { exportLook } from "@/lib/server/looks";

export const GET = route(async (request, context: { params: Promise<{ id: string }> }) => {
  await requireOrganiser(request);
  const { id } = await context.params;
  const file = await exportLook(await getDb(), id);
  return new Response(file.text, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="${file.fileName}"`,
      "Cache-Control": "no-store",
    },
  });
});
