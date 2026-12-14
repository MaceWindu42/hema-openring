// The desk's Today page: what needs attention and the getting-ready list,
// against a real data file with the made-up tournament.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { freshDemo } from "@/test/helpers";
import { backupReminder, deskAlerts, deskBadges, ringList } from "./desk-today";
import { setGear } from "./server/check-in";
import { closeDb, type Db } from "./server/db";
import { loadDeskData, resultsSinceBackup, updateSettings } from "./server/desk";
import { EMPTY_GUIDE } from "./guide";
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

  it("count people the same on Today and on the check-in page, after a withdrawal", async () => {
    const { loadCheckIn } = await import("./server/check-in");
    const { checkInCounts, filterPeople } = await import("./check-in-filter");
    const { withdrawFromDivision } = await import("./server/withdrawals");
    // Someone checked in, in one division only, withdraws.
    const data = await loadDeskData(db, "desk");
    const leaving = data.fighters.find((fighter) => fighter.checkedIn && fighter.divisions.length === 1);
    expect(leaving).toBeDefined();
    const division = data.divisions.find((item) => item.name === leaving?.divisions[0]);
    await withdrawFromDivision(db, division?.id ?? "", { personId: leaving?.id ?? "", reason: "left" });
    const after = await loadDeskData(db, "desk");
    const fighting = after.fighters.filter((fighter) => fighter.divisions.length > 0);
    const counted = checkInCounts(filterPeople((await loadCheckIn(db)).people, { search: "", show: "everyone", division: "all" }), "all");
    expect(counted).toMatchObject({ people: fighting.length, checkedIn: fighting.filter((fighter) => fighter.checkedIn).length });
  });
});

describe("the backup reminder", () => {
  const HOUR = 60 * 60 * 1000;
  const at = (ms: number) => ({ status: "finished", finishedAt: new Date(ms), isDemo: false });

  it("counts real results confirmed since the last backup", () => {
    const matches = [at(1_000), at(5_000), at(9_000), { status: "queued", finishedAt: null, isDemo: false }, { ...at(7_000), isDemo: true }];
    expect(resultsSinceBackup(matches, null)).toEqual({ results: 3, firstAt: 1_000 });
    expect(resultsSinceBackup(matches, 4_000)).toEqual({ results: 2, firstAt: 5_000 });
    expect(resultsSinceBackup(matches, 9_000)).toBeNull();
  });

  it("speaks up only once a result has waited over an hour for a backup", () => {
    const now = 10 * HOUR;
    const data = (firstAt: number, backupAt: number | null) => ({ serverNow: now, sinceBackup: { results: 4, firstAt }, guide: { ...EMPTY_GUIDE, backupAt } });
    expect(backupReminder({ serverNow: now, sinceBackup: null, guide: EMPTY_GUIDE })).toBeNull();
    expect(backupReminder(data(now - HOUR + 1, 0))).toBeNull();
    expect(backupReminder(data(now - HOUR - 1, 0))).toMatchObject({
      tone: "neutral",
      text: "4 results have been confirmed since the last backup copy, the first over an hour ago. Download a new one at the next break.",
      href: "/desk/settings?tab=backup",
    });
    expect(backupReminder(data(now - 2 * HOUR, null))?.text).toBe("4 results have been confirmed and no backup copy has been downloaded yet. Download one at the next break.");
  });
});
