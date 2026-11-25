// Shared set-up for tests that need a real data file. Each call makes a new,
// empty data folder in the system's temporary folder.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { deviceCookie } from "@/lib/server/auth";
import { closeDb, getDb, type Db } from "@/lib/server/db";
import { loadDemo } from "@/lib/server/demo";
import { setUpTournament } from "@/lib/server/desk";

export async function freshDb(): Promise<Db> {
  await closeDb();
  process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "scoring-test-"));
  return getDb();
}

// A set-up event with the whole made-up tournament loaded: twelve fighters
// in two divisions and eleven matches over three rings.
//
// Everyone is checked in with their gear passed, rest time is off and no
// division checks gear at the ring, as before those existed: most tests are
// about other rules. Tests of check-in, rest and gear at the ring use
// freshDemo, which leaves the made-up tournament as it loads.
export async function freshThreeRings(): Promise<Db> {
  const db = await freshDemo();
  await db.event.updateMany({ data: { gearAtRing: "none" } });
  await db.person.updateMany({ data: { checkedIn: true } });
  await db.entry.updateMany({ data: { gearStatus: "passed", gearNote: "" } });
  await db.tournament.update({ where: { id: "main" }, data: { restSeconds: 0 } });
  return db;
}

// The made-up tournament exactly as it loads in a new event: two people not
// checked in, one with gear to fix, and 5 minutes' rest between fights.
export async function freshDemo(): Promise<Db> {
  const db = await freshDb();
  await setUpTournament(db, {
    eventName: "Test event",
    organiserName: "desk",
    password: "correct horse battery",
    eventCode: "RING42",
  });
  await loadDemo(db);
  return db;
}

// A smaller event for tests that are about one ring: only the first ring of
// the made-up tournament. Eight fighters in one division, four matches on
// ring 1, and one ring.
export async function freshEvent(): Promise<Db> {
  const db = await freshThreeRings();
  await db.match.deleteMany({ where: { ring: { number: { gt: 1 } } } });
  await db.event.delete({ where: { id: "demo-division-2" } });
  await db.person.deleteMany({ where: { id: { in: ["demo-fighter-9", "demo-fighter-10", "demo-fighter-11", "demo-fighter-12"] } } });
  await db.tournament.update({ where: { id: "main" }, data: { ringCount: 1 } });
  return db;
}

// Adds a device that has entered the code and claimed a ring, and returns
// the Cookie header its browser would send.
export async function ringDevice(db: Db, ringNumber: number): Promise<{ id: string; cookie: string }> {
  const tournament = await db.tournament.findUniqueOrThrow({ where: { id: "main" } });
  const device = await db.device.create({
    data: {
      label: `Test screen ${ringNumber}`,
      role: "ring",
      ringNumber,
      claimedAt: new Date(),
      codeEpoch: tournament.codeEpoch,
      rings: { create: { ringNumber } },
    },
  });
  const setCookie = deviceCookie(device.id);
  return { id: device.id, cookie: setCookie.split(";")[0] };
}
