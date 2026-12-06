// The desk's Ring stations page: every ring station that has asked this
// server for its settings (GET), and the organiser's changes to one
// (POST): change its settings, take back a change it has not collected
// yet, or forget it. Both need the organiser sign-in. A Wi-Fi password is
// never sent back. See src/lib/server/stations.ts.
import { z } from "zod";
import { requireOrganiser } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";
import { HttpError, assertSameOrigin, ok, readJson, route } from "@/lib/server/http";
import { cancelChange, changeStation, forgetStation, listStations } from "@/lib/server/stations";
import { SettingProblem, checkStationChange, type StationChange } from "@/lib/station-settings";

const id = z.string().regex(/^[0-9a-f]{32}$/, "That ring station is not known here.");

const change = z.object({
  wifi: z.object({ name: z.string().max(64), password: z.string().max(80), country: z.string().max(4).optional() }).optional(),
  server: z.string().max(200).optional(),
  screen: z.enum(["waveshare-10.1", "rpi-touch-2-7", "rpi-touch-7", "auto"]).optional(),
  screenConnector: z.enum(["0", "1"]).optional(),
  touchscreen: z.string().max(40).optional(),
  rotation: z.enum(["right", "left", "normal", "inverted"]).optional(),
  tv: z.enum(["on", "off"]).optional(),
  hostname: z.string().max(70).optional(),
});

const body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("change"), stationId: id, change }),
  z.object({ action: z.literal("cancel"), stationId: id }),
  z.object({ action: z.literal("forget"), stationId: id }),
]);

export const GET = route(async (request) => {
  await requireOrganiser(request);
  const db = await getDb();
  return ok({ stations: await listStations(db), now: Date.now() });
});

export const POST = route(async (request) => {
  assertSameOrigin(request);
  const organiser = await requireOrganiser(request);
  const input = await readJson(request, body);
  const db = await getDb();
  if (input.action === "change") {
    let checked: StationChange;
    try {
      checked = checkStationChange(input.change as StationChange);
    } catch (problem) {
      if (problem instanceof SettingProblem) throw new HttpError(400, problem.message);
      throw problem;
    }
    await changeStation(db, input.stationId, checked, organiser.name);
  } else if (input.action === "cancel") {
    await cancelChange(db, input.stationId);
  } else {
    await forgetStation(db, input.stationId);
  }
  return ok({ stations: await listStations(db), now: Date.now() });
});
