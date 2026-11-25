// Downloads one division's results as a .csv file: placings, pool tables
// and every match with its score and how it ended. Organiser only.
import { requireOrganiser } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";
import { noteDownload } from "@/lib/server/desk";
import { divisionResultsCsv } from "@/lib/server/divisions";
import { route } from "@/lib/server/http";

export const GET = route(async (request, context: { params: Promise<{ id: string }> }) => {
  await requireOrganiser(request);
  const { id } = await context.params;
  const db = await getDb();
  const file = await divisionResultsCsv(db, id);
  // For the guide's "Results downloaded" step.
  await noteDownload(db, { results: id });
  // The mark at the start tells spreadsheet programs the file is UTF-8, so
  // accented names open correctly.
  return new Response("﻿" + file.text, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${file.fileName}"`,
      "Cache-Control": "no-store",
    },
  });
});
