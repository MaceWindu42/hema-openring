// Downloads for the people list, both in the import layout:
//   /api/desk/people?file=template   an empty sheet with this tournament's divisions as columns
//   /api/desk/people?file=list       everyone on the list, ready to correct and import again
import { requireOrganiser } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";
import { HttpError, route } from "@/lib/server/http";
import { exportCsv, templateCsv } from "@/lib/server/people";

export const GET = route(async (request) => {
  await requireOrganiser(request);
  const file = new URL(request.url).searchParams.get("file");
  if (file !== "template" && file !== "list") throw new HttpError(400, "Ask for the template or the list.");
  const db = await getDb();
  const text = file === "template" ? await templateCsv(db) : await exportCsv(db);
  // The mark at the start tells spreadsheet programs the file is UTF-8, so
  // accented names open correctly.
  return new Response("﻿" + text, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${file === "template" ? "people-template.csv" : "people.csv"}"`,
      "Cache-Control": "no-store",
    },
  });
});
