// The server health answer carries OpenRing's version and the event's
// distance from UTC, which the status screen on the server rack shows
// (openring-status-screen on the server stick).
import { afterAll, describe, expect, it } from "vitest";
import { GET } from "@/app/api/server-health/route";
import { APP_VERSION } from "@/lib/app";
import { utcOffsetMinutes } from "@/lib/utc-offset";
import { freshDb, freshThreeRings } from "@/test/helpers";
import { closeDb } from "./db";

afterAll(async () => {
  await closeDb();
});

const ask = async () => (await GET(new Request("http://scores.test/api/server-health"))).json();

describe("the server health answer", () => {
  it("gives the version and the event's distance from UTC", async () => {
    const db = await freshThreeRings();
    await db.tournament.update({ where: { id: "main" }, data: { timeZone: "America/New_York" } });
    const body = await ask();
    expect(body.version).toBe(APP_VERSION);
    expect(body.utcOffsetMinutes).toBe(utcOffsetMinutes(Date.now(), "America/New_York"));
    expect([-300, -240]).toContain(body.utcOffsetMinutes);
    expect(body.storage === "fast" || body.storage === "slow").toBe(true);
  });

  it("still answers before the event is set up", async () => {
    await freshDb();
    const body = await ask();
    expect(body.version).toBe(APP_VERSION);
    expect(typeof body.utcOffsetMinutes).toBe("number");
  });
});
