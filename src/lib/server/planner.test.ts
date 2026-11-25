// The day planner against a real data file with the made-up tournament: each
// ring's list with times, a bracket's matches still to come shown as
// predicted, and the clash table for the three people in both divisions.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { MINUTE_MS } from "@/lib/planner";
import { playMatch, stageMatches, view } from "@/test/division-helpers";
import { freshThreeRings } from "@/test/helpers";
import { closeDb, type Db } from "./db";
import { confirmAdvancement, setDivisionCheckIn, setDivisionFormat } from "./divisions";
import { loadPlanner } from "./planner";
import { loadTwoDayDemo } from "./demo";
import { loadDayContext, setDivisionDay, updateDay } from "./days";
import { momentOf } from "@/lib/event-days";

let db: Db;
const T = Date.UTC(2026, 10, 21, 9, 0, 0);
const WOMENS = "demo-division-2";

beforeEach(async () => {
  db = await freshThreeRings();
});

afterAll(async () => {
  await closeDb();
});

describe("the day planner", () => {
  it("shows every ring's list with expected start times from the division's minutes per match", async () => {
    await setDivisionCheckIn(db, "demo-division", { matchMinutes: 5 });
    const planner = await loadPlanner(db, T);
    expect(planner.rings.map((ring) => ring.matches.length)).toEqual([4, 4, 3]);
    const ringOne = planner.rings[0].matches;
    expect(ringOne.map((match) => match.status)).toEqual(["next", "waiting", "waiting", "waiting"]);
    // Ines Carvalho, in the second match, is planned on ring 2 from 4 to 8
    // minutes, so ring 1 is planned to take the third match first, as the
    // ring itself would.
    expect(ringOne.map((match) => ((match.start as number) - T) / MINUTE_MS)).toEqual([0, 10, 5, 15]);
    expect(ringOne[0]).toMatchObject({ canMove: true, canMoveUp: false, canMoveDown: true, predicted: false });
    expect(planner.divisions.find((division) => division.id === "demo-division")).toMatchObject({ lengthMs: 5 * MINUTE_MS, guessMinutes: 5, finished: 0 });
  });

  it("lists the people entered in both divisions, with where and when each is due", async () => {
    const planner = await loadPlanner(db, T);
    expect(planner.clashes.map((person) => person.name).sort()).toEqual(["Ines Carvalho", "Linnea Storm", "Marit Solberg"]);
    const marit = planner.clashes.find((person) => person.name === "Marit Solberg");
    expect(marit?.due.map((item) => item.ringNumber)).toEqual([1, 2]);
    // Marit fights first on ring 1, so ring 2 plans her match after it:
    // close enough together to be flagged.
    expect(marit?.warnings).toHaveLength(1);
    expect(marit?.warnings[0]).toMatchObject({ ringNumber: 2, afterRing: 1 });
  });

  it("shows a bracket's matches still to come as predicted, after the matches they wait for", async () => {
    await setDivisionFormat(db, WOMENS, { bracketType: "double" });
    const seeds = (await view(db, WOMENS)).advance?.expect ?? [];
    await confirmAdvancement(db, WOMENS, { expect: seeds, rings: [2], closingRing: 3 });
    const planner = await loadPlanner(db, T);
    const all = planner.rings.flatMap((ring) => ring.matches);
    const predicted = all.filter((match) => match.predicted);
    // Seven people: 12 matches in all, plus the second grand final while it
    // may be needed. Three first-round matches exist; the rest are predicted.
    const made = (await stageMatches(db, WOMENS, "bracket")).length;
    expect(made).toBe(3);
    expect(predicted.length).toBe(13 - made);
    expect(predicted.every((match) => match.status === "predicted" && match.matchId === null && !match.canMove)).toBe(true);
    const grandFinal = predicted.find((match) => match.stage === "Grand final");
    expect(grandFinal?.ringNumber).toBe(3);
    expect(grandFinal?.red.name).toBe("Winner of the winners final");
    // Every predicted match starts after every first-round match ends.
    const firstRoundEnd = Math.max(...all.filter((match) => !match.predicted && match.divisionId === WOMENS).map((match) => match.end as number));
    for (const match of predicted) expect(match.start === null || match.start >= firstRoundEnd).toBe(true);
    expect(predicted.every((match) => match.start !== null)).toBe(true);

    // When a result is confirmed, the match it makes stops being predicted.
    const [first] = await stageMatches(db, WOMENS, "bracket");
    await playMatch(db, first.id, { red: 3 });
    const after = await loadPlanner(db, T);
    expect(after.rings.flatMap((ring) => ring.matches).filter((match) => match.predicted).length).toBeLessThan(predicted.length);
  });
});

describe("the day planner over two days", () => {
  it("plans one day at a time: its own matches and rings, from its first planned start", async () => {
    await loadTwoDayDemo(db);
    const [first, second] = (await loadDayContext(db)).days;
    const now = momentOf(first.date, "08:00") as number;
    const today = await loadPlanner(db, now);
    expect(today.dayId).toBe(first.id);
    expect(today.days.map((day) => day.name)).toEqual(["Day 1", "Day 2"]);
    const todayMatches = today.rings.flatMap((ring) => ring.matches);
    expect(new Set(todayMatches.map((match) => match.divisionId))).toEqual(new Set(["demo-division"]));
    // The longsword division is planned to start at 09:30.
    expect(Math.min(...todayMatches.map((match) => match.start as number))).toBe(momentOf(first.date, "09:30"));
    expect(today.timeline.find((item) => item.id === "demo-division")).toMatchObject({ startTime: "09:30", part: "Pools and bracket", matches: 7 });

    const tomorrow = await loadPlanner(db, now, second.id);
    expect(tomorrow.dayId).toBe(second.id);
    expect(new Set(tomorrow.rings.flatMap((ring) => ring.matches).map((match) => match.divisionId))).toEqual(new Set(["demo-division-2"]));
    expect(tomorrow.day.startsAt).toBe(momentOf(second.date, "10:00"));
    // The women's division has no bracket yet: its matches are still to be
    // made, and counted.
    expect(tomorrow.timeline.find((item) => item.id === "demo-division-2")?.toMake).toBe(6);
  });

  it("warns when a day will run past the hall's closing time, and uses only that day's rings", async () => {
    await loadTwoDayDemo(db);
    const [first, second] = (await loadDayContext(db)).days;
    const now = momentOf(first.date, "08:00") as number;
    expect((await loadPlanner(db, now, second.id)).day.fit.overMs).toBeNull();
    await updateDay(db, second.id, { hallCloses: "10:20", rings: [2] });
    await setDivisionDay(db, "demo-division-2", { startTime: "10:00" });
    const tomorrow = await loadPlanner(db, now, second.id);
    expect(tomorrow.day.rings).toEqual([2]);
    expect(tomorrow.rings.map((ring) => ring.number)).toEqual([2]);
    expect(tomorrow.day.fit.closesAt).toBe(momentOf(second.date, "10:20"));
    expect(tomorrow.day.fit.overMs).toBeGreaterThan(0);
  });
});
