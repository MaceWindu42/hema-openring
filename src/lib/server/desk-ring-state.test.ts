// The desk shows what the match on each ring is in: a medical hold, sudden
// death, time up, a final call (finding M4 of the design review: a hold
// showed on the TV and the live page but nowhere on the desk).
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { deskAlerts } from "@/lib/desk-today";
import { freshThreeRings } from "@/test/helpers";
import { closeDb, type Db } from "./db";
import { loadDeskData } from "./desk";
import { receiveEntries } from "./receive";

let db: Db;
let counter = 0;
const NOW = Date.UTC(2026, 10, 21, 10, 0, 0);

const entry = (matchId: string, kind: string, extra: object = {}) => ({ id: `desk-state-${String(++counter).padStart(5, "0")}`, matchId, kind, clockMs: 0, createdAt: NOW, ...extra });
const send = (ringNumber: number, entries: object[], at = NOW) => receiveEntries(db, { ringNumber, deviceId: null, sentAt: at, entries, now: at });

beforeEach(async () => {
  db = await freshThreeRings();
});

afterAll(async () => {
  await closeDb();
});

describe("the state of each ring's match on the desk", () => {
  it("is nothing while a match is simply fought", async () => {
    await send(1, [entry("demo-match-1", "clock_start")]);
    const desk = await loadDeskData(db, "desk", NOW + 1000);
    expect(desk.rings[0].status.onNow).not.toBeNull();
    expect(desk.rings[0].status.state).toBeNull();
    expect(desk.rings.map((ring) => ring.status.state)).toEqual([null, null, null]);
  });

  it("names a medical hold on the ring, the match and in Needs attention", async () => {
    await send(1, [entry("demo-match-1", "clock_start"), entry("demo-match-1", "clock_stop", { clockMs: 20_000 }), entry("demo-match-1", "hold_start", { clockMs: 20_000 })]);
    const desk = await loadDeskData(db, "desk", NOW + 30_000);
    expect(desk.rings[0].status.state).toBe("medicalHold");
    expect(desk.rings[0].matches.find((match) => match.id === "demo-match-1")?.state).toBe("medicalHold");
    const hold = deskAlerts(desk).find((alert) => alert.tone === "info");
    expect(hold?.text).toMatch(/^Ring 1: medical hold\. .+ against .+ is paused\.( On hold for \d+:\d\d\.)?$/);
    expect(hold?.href).toBe("/desk/matches?ring=1");
  });

  it("says time is up once the clock has run out, and names a final call before a match starts", async () => {
    await send(1, [entry("demo-match-1", "clock_start")]);
    const later = await loadDeskData(db, "desk", NOW + 60 * 60_000);
    expect(later.rings[0].status.state).toBe("timeUp");
    const next = later.rings[1].matches.find((match) => match.status === "next");
    expect(next).toBeTruthy();
    await send(2, [entry(next!.id, "call_start", { side: "red" })]);
    const called = await loadDeskData(db, "desk", NOW + 1000);
    expect(called.rings[1].status.state).toBe("finalCall");
  });
});
