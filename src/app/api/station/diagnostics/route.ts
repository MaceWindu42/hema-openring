// A ring station's own program sends the diagnostics report the organiser
// asked for on the desk's Ring stations page. Not for browsers: only a
// station that has collected the request, with its own key. The report is
// cleaned of passwords and cut to 256 KB again here, and kept in memory
// only. See src/lib/server/stations.ts.
import { z } from "zod";
import { getDb } from "@/lib/server/db";
import { assertSameOrigin, ok, readJson, route } from "@/lib/server/http";
import { saveDiagnostics } from "@/lib/server/stations";

const schema = z.object({
  id: z.string().max(32),
  key: z.string().max(64),
  // A little over 256 KB of text: anything longer is cut on the server.
  text: z.string().max(300 * 1024),
});

export const POST = route(async (request) => {
  assertSameOrigin(request);
  const input = await readJson(request, schema);
  const db = await getDb();
  await saveDiagnostics(db, input);
  return ok({ saved: true });
});
