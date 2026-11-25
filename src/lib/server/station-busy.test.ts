// A ring station never updates while a match is running on it: the server
// says so in its answer to /station-update/manifest, going by the rings a
// scorekeeper page at the station's address has been scoring. Against a
// real (temporary) data file with the made-up tournament.
import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { freshThreeRings, ringDevice } from "@/test/helpers";
import { requireRingDevice } from "./auth";
import { closeDb, type Db } from "./db";
import { manifestResponse, stationBusy } from "./station-update";
import { forgetStations } from "./updates";

let db: Db;
const STATION = "192.168.1.30";

beforeEach(async () => {
  forgetStations();
  db = await freshThreeRings();
  const folder = path.join(process.env.DATA_DIR ?? "", "station-updates");
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, "manifest"), "openring-update 1\nkind ring-station\nversion 0.2.0\n");
  process.env.OPENRING_STATION_UPDATES_DIR = folder;
});

afterAll(async () => {
  await closeDb();
});

// The scorekeeper page at the station asks the server about ring 1.
async function scoreFrom(address: string, ringNumber: number): Promise<void> {
  const device = await ringDevice(db, ringNumber);
  await requireRingDevice(new Request(`http://server:3400/api/rings/${ringNumber}/score`, { headers: { cookie: device.cookie, "x-forwarded-for": address } }), ringNumber);
}

const ask = (address: string) =>
  manifestResponse(new Request("http://server:3400/station-update/manifest?station=ring1&version=0.1.1", { headers: { "x-forwarded-for": address } }));

describe("is a match running on this station?", () => {
  it("no, while its ring's match has not started", async () => {
    await scoreFrom(STATION, 1);
    expect(await stationBusy(STATION)).toBe(false);
    expect((await ask(STATION)).headers.get("X-OpenRing-Busy")).toBe("no");
  });

  it("yes, once the match on its ring has started, and only for that station", async () => {
    await scoreFrom(STATION, 1);
    await db.match.update({ where: { id: "demo-match-1" }, data: { startedAt: new Date() } });
    expect(await stationBusy(STATION)).toBe(true);
    expect((await ask(STATION)).headers.get("X-OpenRing-Busy")).toBe("yes");
    expect(await stationBusy("192.168.1.31")).toBe(false);
  });

  it("no again once that match is finished", async () => {
    await scoreFrom(STATION, 2);
    await db.match.update({ where: { id: "demo-match-5" }, data: { startedAt: new Date() } });
    expect(await stationBusy(STATION)).toBe(true);
    await db.match.update({ where: { id: "demo-match-5" }, data: { status: "finished", finishedAt: new Date() } });
    expect(await stationBusy(STATION)).toBe(false);
  });

  it("a match running on another ring does not count", async () => {
    await scoreFrom(STATION, 1);
    await db.match.update({ where: { id: "demo-match-5" }, data: { startedAt: new Date() } });
    expect(await stationBusy(STATION)).toBe(false);
  });
});
