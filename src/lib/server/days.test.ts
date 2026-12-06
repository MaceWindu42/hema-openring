// An event over several days, against a real data file.
//
// "Try a two-day event" puts the made-up tournament over two days: the
// longsword division (rings 1 and 3) on the first day, today, and the
// women's division (ring 2) on the second, tomorrow. Marit Solberg, Ines
// Carvalho and Linnea Storm are in both.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { FIRST_DAY_ID, addDays, localDate } from "@/lib/event-days";
import { freshDb, freshDemo } from "@/test/helpers";
import { loadCheckIn, setCheckedIn, setGear } from "./check-in";
import { addDay, loadDayContext, removeDay, setCurrentDay, setDivisionDay, setGearEachDay, updateDay } from "./days";
import { closeDb, type Db } from "./db";
import { loadTwoDayDemo } from "./demo";
import { loadDeskData, putMatchOnNow, setUpTournament, updateSettings } from "./desk";
import { loadDivisionView } from "./divisions";
import { forgetPublicBody, loadPublicState } from "./public-state";
import { receiveEntries } from "./receive";
import { loadBoardState, loadRingSnapshot } from "./ring-state";

let db: Db;
const OPEN = "demo-division";
const WOMENS = "demo-division-2";

async function secondDay(): Promise<string> {
  const context = await loadDayContext(db);
  return context.days[1].id;
}

beforeEach(async () => {
  db = await freshDemo();
  await db.event.updateMany({ data: { gearAtRing: "none" } });
  await db.tournament.update({ where: { id: "main" }, data: { restSeconds: 0 } });
  await loadTwoDayDemo(db);
  forgetPublicBody();
});

afterAll(async () => {
  await closeDb();
});

describe("setting the event up", () => {
  it("is one day, today, unless the organiser says otherwise", async () => {
    db = await freshDb();
    await setUpTournament(db, { eventName: "One day", organiserName: "desk", password: "correct horse battery", eventCode: "RING42" });
    expect(await db.eventDay.findMany({ select: { id: true, date: true } })).toEqual([{ id: FIRST_DAY_ID, date: localDate(Date.now()) }]);
    const desk = await loadDeskData(db, "desk");
    expect(desk.days.list).toHaveLength(1);
    expect(desk.divisions[0].dayId).toBe(FIRST_DAY_ID);
  });

  it("can be three days from a chosen date", async () => {
    db = await freshDb();
    await setUpTournament(db, { eventName: "Three days", organiserName: "desk", password: "correct horse battery", eventCode: "RING42", firstDay: "2027-03-12", dayCount: 3 });
    const desk = await loadDeskData(db, "desk");
    expect(desk.days.list.map((day) => [day.date, day.name])).toEqual([
      ["2027-03-12", "Day 1"],
      ["2027-03-13", "Day 2"],
      ["2027-03-14", "Day 3"],
    ]);
    expect(desk.days.list[0].title).toBe("Day 1 of 3, Friday");
  });

  it("keeps the setup browser's time zone, and runs the day by the hall's calendar, not the server's", async () => {
    db = await freshDb();
    await setUpTournament(db, {
      eventName: "Two days in California",
      organiserName: "desk",
      password: "correct horse battery",
      eventCode: "RING42",
      firstDay: "2026-11-20",
      dayCount: 2,
      timeZone: "America/Los_Angeles",
    });
    const desk = await loadDeskData(db, "desk");
    expect(desk.tournament).toMatchObject({ timeZone: "America/Los_Angeles", zone: "America/Los_Angeles" });
    // 03:00 UTC on the 21st is still the evening of the 20th in the hall:
    // the first day is running, whatever zone the server keeps.
    const evening = await loadDayContext(db, Date.UTC(2026, 10, 21, 3, 0));
    expect(evening.today).toBe("2026-11-20");
    expect(evening.current.dayId).toBe(FIRST_DAY_ID);
    const morning = await loadDayContext(db, Date.UTC(2026, 10, 21, 17, 0));
    expect(morning.today).toBe("2026-11-21");
    expect(morning.current.dayId).toBe(morning.days[1].id);
  });

  it("ignores a time zone it does not know, and lets the organiser choose one", async () => {
    db = await freshDb();
    await setUpTournament(db, { eventName: "Somewhere", organiserName: "desk", password: "correct horse battery", eventCode: "RING42", timeZone: "Nowhere/At_All" });
    expect((await loadDeskData(db, "desk")).tournament.timeZone).toBe("");
    await expect(updateSettings(db, { timeZone: "Nowhere/At_All" })).rejects.toThrow(/time zone/);
    await updateSettings(db, { timeZone: "Europe/Madrid" });
    expect((await loadDeskData(db, "desk")).tournament.zone).toBe("Europe/Madrid");
  });
});

describe("the rings over two days", () => {
  it("never offer the second day's matches on the first day, even when they are on the rings already", async () => {
    const context = await loadDayContext(db);
    expect(context.current).toEqual({ dayId: FIRST_DAY_ID, how: "date" });
    // Ring 2 only has the women's division's matches: nothing today.
    expect((await loadBoardState(db, 2))?.current).toBeNull();
    expect((await loadBoardState(db, 2))?.queued).toBe(0);
    expect((await loadRingSnapshot(db, 2))?.matches).toEqual([]);
    expect((await loadBoardState(db, 1))?.current?.id).toBe("demo-match-1");
    const desk = await loadDeskData(db, "desk");
    expect(desk.rings.find((ring) => ring.number === 2)?.status).toMatchObject({ next: null, onNow: null, waiting: 0 });
    expect(desk.rings.find((ring) => ring.number === 2)?.matches.every((match) => match.dayId === context.days[1].id)).toBe(true);
    const shown = await loadPublicState(db);
    const ring2 = shown?.rings.find((ring) => ring.number === 2);
    expect(ring2?.current ?? null).toBeNull();
    expect(ring2?.waiting ?? []).toEqual([]);
    await expect(putMatchOnNow(db, "demo-match-6")).rejects.toThrow(/Day 2/);
  });

  it("offer the second day's matches once it is the running day, and no longer the first day's", async () => {
    const second = await secondDay();
    await setCurrentDay(db, second);
    expect((await loadDayContext(db)).current).toEqual({ dayId: second, how: "chosen" });
    expect((await loadBoardState(db, 2))?.current?.id).toBe("demo-match-5");
    expect((await loadBoardState(db, 1))?.current).toBeNull();
    expect((await loadRingSnapshot(db, 1))?.matches).toEqual([]);
    const desk = await loadDeskData(db, "desk");
    expect(desk.days.currentId).toBe(second);
  });

  it("carry on a first-day match that started before the running day changed", async () => {
    const verdicts = await receiveEntries(db, {
      ringNumber: 1,
      deviceId: null,
      sentAt: 1_000,
      entries: [{ id: "days-entry-1", matchId: "demo-match-1", kind: "clock_start", clockMs: 0, createdAt: 1_000 }],
    });
    expect(verdicts.filter((verdict) => verdict.status !== "accepted")).toEqual([]);
    await setCurrentDay(db, await secondDay());
    expect((await loadBoardState(db, 1))?.current?.id).toBe("demo-match-1");
  });
});

describe("check-in by day", () => {
  it("starts empty on the second day, for that day's divisions only", async () => {
    const second = await secondDay();
    const first = await loadCheckIn(db);
    expect(first.dayId).toBe(FIRST_DAY_ID);
    expect(first.divisions.map((division) => division.id)).toContain(OPEN);
    expect(first.divisions.map((division) => division.id)).not.toContain(WOMENS);
    expect(first.people.find((person) => person.name === "Marit Solberg")).toMatchObject({ checkedIn: true, otherDays: ["Day 2"] });
    expect(first.people.some((person) => person.name === "Freya Lindqvist")).toBe(false);

    const next = await loadCheckIn(db, Date.now(), second);
    expect(next.divisions.map((division) => division.id)).toEqual([WOMENS]);
    expect(next.people.every((person) => !person.checkedIn)).toBe(true);
    expect(next.divisions[0]).toMatchObject({ entered: 7, checkedIn: 0, gearPassed: 0 });

    expect(await setCheckedIn(db, "demo-fighter-2", true, new Date(), second)).toBe("Marit Solberg is checked in on Day 2.");
    const after = await loadCheckIn(db, Date.now(), second);
    expect(after.people.find((person) => person.name === "Marit Solberg")?.checkedIn).toBe(true);
    // The first day's check-in is untouched.
    expect((await loadCheckIn(db)).people.find((person) => person.name === "Marit Solberg")?.checkedIn).toBe(true);
    await setCheckedIn(db, "demo-fighter-2", false, new Date(), second);
    expect((await loadCheckIn(db, Date.now(), second)).people.find((person) => person.name === "Marit Solberg")?.checkedIn).toBe(false);
    expect((await loadCheckIn(db)).people.find((person) => person.name === "Marit Solberg")?.checkedIn).toBe(true);
  });

  it("keeps gear passed on the first day for the next day, unless gear is checked again each day", async () => {
    const second = await secondDay();
    await setCheckedIn(db, "demo-fighter-9", true, new Date(), second);
    const freya = async () => (await loadCheckIn(db, Date.now(), second)).people.find((person) => person.name === "Freya Lindqvist")?.entries[0].gear;
    expect(await freya()).toBe("passed");
    expect((await loadCheckIn(db, Date.now(), second)).divisions[0]).toMatchObject({ checkedIn: 1, gearPassed: 1 });

    await setGearEachDay(db, true);
    expect(await freya()).toBe("notYet");
    expect((await loadCheckIn(db, Date.now(), second)).divisions[0]).toMatchObject({ checkedIn: 1, gearPassed: 0 });
    await setGear(db, "demo-fighter-9", WOMENS, "passed", "", new Date(), "desk", second);
    expect(await freya()).toBe("passed");
  });

  it("draws the second day's division from the people checked in that day", async () => {
    const second = await secondDay();
    const leftOut = async () => (await loadDivisionView(db, WOMENS, "desk")).checkIn.leftOut.map((item) => item.name);
    expect(await leftOut()).toHaveLength(7);
    await setCheckedIn(db, "demo-fighter-9", true, new Date(), second);
    expect(await leftOut()).not.toContain("Freya Lindqvist");
    expect(await leftOut()).toHaveLength(6);
  });
});

describe("changing the days", () => {
  it("adds, renames, re-dates and limits the rings of a day", async () => {
    const message = await addDay(db, {});
    expect(message).toMatch(/^Day 3 added/);
    const context = await loadDayContext(db);
    expect(context.days.map((day) => day.date)).toEqual([0, 1, 2].map((count) => addDays(localDate(Date.now()), count)));
    const third = context.days[2].id;
    await updateDay(db, third, { label: "Finals", rings: [1, 2], hallCloses: "17:00" });
    const desk = await loadDeskData(db, "desk");
    expect(desk.days.list[2]).toMatchObject({ name: "Finals", rings: [1, 2], allRings: false, hallCloses: "17:00" });
    await expect(updateDay(db, third, { date: context.days[1].date })).rejects.toThrow(/already has a day on that date/);
    await expect(updateDay(db, third, { hallCloses: "teatime" })).rejects.toThrow(/6:30 pm or 18:30/);
    // A time typed on the 12-hour clock is kept as the 24-hour "17:30".
    await updateDay(db, third, { hallCloses: "5:30 pm" });
    expect((await loadDeskData(db, "desk")).days.list[2].hallCloses).toBe("17:30");
    await expect(addDay(db, { date: context.days[0].date })).rejects.toThrow(/already has a day/);
  });

  it("keeps the first day, and a day that has been fought on, and moves a removed day's divisions", async () => {
    const second = await secondDay();
    await expect(removeDay(db, FIRST_DAY_ID)).rejects.toThrow(/stays/);
    await setCurrentDay(db, second);
    await receiveEntries(db, { ringNumber: 2, deviceId: null, sentAt: 1_000, entries: [{ id: "days-entry-2", matchId: "demo-match-6", kind: "clock_start", clockMs: 0, createdAt: 1_000 }] });
    await expect(removeDay(db, second)).rejects.toThrow(/fought/);
    await expect(updateDay(db, second, { date: "2030-01-01" })).rejects.toThrow(/fought/);
    // A day with nothing fought goes, and its divisions move to the first day.
    await addDay(db, {});
    const third = (await loadDayContext(db)).days[2].id;
    await setDivisionDay(db, OPEN, { bracketDayId: third });
    expect(await removeDay(db, third)).toMatch(/Day 3 removed/);
    const open = await db.event.findUniqueOrThrow({ where: { id: OPEN } });
    expect(open.bracketDayId).toBeNull();
  });

  it("puts a division's bracket on a later day, never an earlier one", async () => {
    const second = await secondDay();
    expect(await setDivisionDay(db, OPEN, { bracketDayId: second, startTime: "09:00" })).toBe("Try-it longsword: Day 1 from 9:00 am, bracket on Day 2.");
    await expect(setDivisionDay(db, WOMENS, { bracketDayId: second })).rejects.toThrow(/no pools before its bracket/);
    await expect(setDivisionDay(db, OPEN, { startTime: "nine" })).rejects.toThrow(/9:30 am or 14:00/);
    const desk = await loadDeskData(db, "desk");
    expect(desk.divisions.find((division) => division.id === OPEN)).toMatchObject({ dayId: FIRST_DAY_ID, bracketDayId: second, startTime: "09:00" });
    // Pools moved to the second day take the bracket with them, and the
    // bracket cannot then go back to the first day.
    await setDivisionDay(db, OPEN, { dayId: second });
    expect((await loadDeskData(db, "desk")).divisions.find((division) => division.id === OPEN)).toMatchObject({ dayId: second, bracketDayId: second });
    await expect(setDivisionDay(db, OPEN, { bracketDayId: FIRST_DAY_ID })).rejects.toThrow(/before the pools/);
  });
});
