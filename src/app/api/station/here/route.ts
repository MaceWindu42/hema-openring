// Whether the screen asking is a ring station's own browser, so the ring
// start page can offer "Station settings" there and nowhere else. See
// src/lib/server/stations.ts.
import { getDb } from "@/lib/server/db";
import { clientAddress, ok, route } from "@/lib/server/http";
import { isStationAddress } from "@/lib/server/stations";

export const GET = route(async (request) => {
  const db = await getDb();
  return ok({ station: await isStationAddress(db, clientAddress(request)) });
});
