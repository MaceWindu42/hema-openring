// The event report for the developers (Settings, Send a report): the report
// itself (GET), and a note that the organiser downloaded it or opened it on
// GitHub (POST), for the guide's last step. Both need the organiser
// sign-in. The server never sends the report anywhere: the organiser's own
// browser does, if they choose to. See src/lib/event-report.ts.
import { z } from "zod";
import { requireOrganiser } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";
import { noteDownload } from "@/lib/server/desk";
import { loadEventReport } from "@/lib/server/event-report";
import { assertSameOrigin, ok, readJson, route } from "@/lib/server/http";
import { startStorageProbe } from "@/lib/server/storage-health";

export const dynamic = "force-dynamic";

const body = z.object({ action: z.literal("noted") });

export const GET = route(async (request) => {
  await requireOrganiser(request);
  startStorageProbe();
  return ok({ report: await loadEventReport(await getDb()) });
});

export const POST = route(async (request) => {
  assertSameOrigin(request);
  await requireOrganiser(request);
  await readJson(request, body);
  await noteDownload(await getDb(), { report: true });
  return ok({ noted: true });
});
