// A page on a ring station (the ring start page) asks the station to open
// its own settings screen. The page cannot reach the station's helper, so
// the server marks the stations at the page's own address and each one
// opens the screen the next time it asks for its settings, within a few
// seconds. See src/lib/server/stations.ts.
import { getDb } from "@/lib/server/db";
import { assertSameOrigin, clientAddress, ok, route } from "@/lib/server/http";
import { askToOpenSettings } from "@/lib/server/stations";

export const POST = route(async (request) => {
  assertSameOrigin(request);
  const db = await getDb();
  const withinSeconds = await askToOpenSettings(db, clientAddress(request));
  return ok({ asked: true, withinSeconds });
});
