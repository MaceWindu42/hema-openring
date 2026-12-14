// The desk's Today page: what needs attention and the getting-ready list,
// against a real data file with the made-up tournament.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { freshDemo } from "@/test/helpers";
import { deskAlerts, deskBadges, ringList } from "./desk-today";
import { setGear } from "./server/check-in";
import { closeDb, type Db } from "./server/db";
import { loadDeskData, updateSettings } from "./server/desk";
import { receiveEntries } from "./server/receive";
import { ringDevice } from "@/test/helpers";

let db: Db;

beforeEach(async () => {
  db = await freshDemo();
});

afterAll(async () => {
  await closeDb();
});

describe("what needs attention", () => {
  it("says once which rings have matches and no screen, however many rings", async () => {
    await updateSettings(db, { ringCount: 12 });
    const alerts = deskAlerts(await loadDeskData(db, "desk"));
    const screens = alerts.filter((alert) => alert.href === "/desk/rings");
    expect(screens.map((alert) => alert.text)).toEqual(["Rings 1, 2 and 3 have matches waiting and no screen. Open the start-up address on their screens."]);
    expect(ringList([4])).toBe("Ring 4");
  });

  it("names a fighter sent to the gear table, with the way to pass their gear, and counts it on the menu", async () => {
    await ringDevice(db, 1);
    await ringDevice(db, 2);
    await ringDevice(db, 3);
    const now = Date.now();
    await receiveEntries(db, {
      ringNumber: 2,
      deviceId: null,
      sentAt: now,
      now,
      entries: [{ id: "today-gear-0001", matchId: "demo-match-5", kind: "gear", side: "blue", check: "sticker", passed: false, clockMs: 0, createdAt: now }],
    });
    const data = await loadDeskData(db, "desk", now);
    const alerts = deskAlerts(data);
    expect(alerts[0]).toMatchObject({
      tone: "warn",
      href: "/desk/check-in",
      gearHold: { personId: "demo-fighter-9", divisionId: "demo-division-2", name: "Freya Lindqvist" },
    });
    expect(alerts[0].text).toContain("No sticker at ring 2");
    expect(deskBadges(data)).toEqual({ today: 1, checkIn: 1 });
    // What happened lately says so too.
    expect(data.activity.map((item) => item.text)).toContain("Freya Lindqvist: no sticker, sent to the gear table (ring 2)");

    await setGear(db, "demo-fighter-9", "demo-division-2", "passed");
    expect(deskAlerts(await loadDeskData(db, "desk")).some((alert) => alert.gearHold)).toBe(false);
  });

  it("says how long a medical hold has lasted", async () => {
    await ringDevice(db, 1);
    const now = Date.now();
    const entry = (id: string, kind: string, ago: number) => ({ id, matchId: "demo-match-1", kind, clockMs: 20_000, createdAt: now - ago });
    await receiveEntries(db, {
      ringNumber: 1,
      deviceId: null,
      sentAt: now,
      now,
      entries: [entry("today-hold-0001", "clock_start", 200_000), entry("today-hold-0002", "hold_start", 134_000)],
    });
    const alert = deskAlerts(await loadDeskData(db, "desk", now)).find((item) => item.tone === "info");
    expect(alert?.text).toBe("Ring 1: medical hold. Aldous Venn against Marit Solberg is paused. On hold for 2:14.");
  });
});

describe("gear checks to do", () => {
  it("are counted the same on Today and on the check-in page", async () => {
    const { loadCheckIn } = await import("./server/check-in");
    const { checkInCounts, filterPeople } = await import("./check-in-filter");
    const data = await loadDeskData(db, "desk");
    const today = data.divisions.reduce((sum, division) => sum + (division.checkIn.checkedIn - division.checkIn.gearPassed), 0);
    const checkIn = await loadCheckIn(db);
    const counted = checkInCounts(filterPeople(checkIn.people, { search: "", show: "everyone", division: "all" }), "all");
    expect(today).toBeGreaterThan(0);
    expect(counted.gearToCheck).toBe(today);
  });
});
