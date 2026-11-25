// What this screen is: whether it has entered the event code and which ring
// it has claimed. Asking also tells the server the screen is still alive.
import { getDb } from "@/lib/server/db";
import { deviceInfo } from "@/lib/server/devices";
import { ok, route } from "@/lib/server/http";
import { pollHeaders } from "@/lib/server/storage-health";

export const GET = route(async (request) => {
  const db = await getDb();
  return ok(await deviceInfo(db, request), { headers: pollHeaders("device") });
});
