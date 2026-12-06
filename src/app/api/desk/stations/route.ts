// The desk's Ring stations page: every ring station that has asked this
// server for its settings, and the older stations and ring screens it
// knows of otherwise (GET), and the organiser's requests (POST): change a
// station's settings, take back a change it has not collected yet, forget
// it, update one or every station that is behind, restart one, or ask one
// for diagnostics. GET ?diagnostics=ID reads a station's last diagnostics
// report. All need the organiser sign-in. A Wi-Fi password is never sent
// back. See src/lib/server/stations.ts.
import { z } from "zod";
import { requireOrganiser } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";
import { HttpError, assertSameOrigin, ok, readJson, route } from "@/lib/server/http";
import {
  askForDiagnostics,
  askToRestart,
  askToUpdate,
  cancelChange,
  changeStation,
  forgetStation,
  listOtherStations,
  listStations,
  offeredStationVersion,
  readDiagnostics,
} from "@/lib/server/stations";
import type { Db } from "@/lib/server/db";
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
  z.object({ action: z.literal("update"), stationId: id }),
  z.object({ action: z.literal("update-all") }),
  z.object({ action: z.literal("restart"), stationId: id, anyway: z.boolean().optional() }),
  z.object({ action: z.literal("diagnostics"), stationId: id }),
]);

async function view(db: Db, extra: Record<string, unknown> = {}) {
  const stations = await listStations(db);
  return ok({ stations, others: await listOtherStations(db, stations), offered: offeredStationVersion(), now: Date.now(), ...extra });
}

export const GET = route(async (request) => {
  await requireOrganiser(request);
  const db = await getDb();
  const wanted = new URL(request.url).searchParams.get("diagnostics");
  if (wanted !== null) return ok(await readDiagnostics(db, id.parse(wanted)));
  return view(db);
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
  } else if (input.action === "forget") {
    await forgetStation(db, input.stationId);
  } else if (input.action === "update" || input.action === "update-all") {
    const asked = await askToUpdate(db, input.action === "update" ? input.stationId : null, organiser.name);
    return view(db, { asked });
  } else if (input.action === "restart") {
    const { refused } = await askToRestart(db, input.stationId, organiser.name, input.anyway === true);
    if (refused) return view(db, { restartRefused: refused });
  } else {
    await askForDiagnostics(db, input.stationId, organiser.name);
  }
  return view(db);
});
