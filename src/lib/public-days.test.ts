// The overview and the live page on an event over two days, from a real
// data file: the made-up tournament as "Try a two-day event" sets it up,
// with the longsword division's pools drawn for the first day and the
// women's bracket made for the second.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { FIRST_DAY_ID, weekdayOf } from "./event-days";
import { buildPages } from "./overview";
import { divisionOnDay, nextDayLine, publicDays, resultOnDay, runningDayId, todaysDivisions } from "./public-days";
import { nextFor } from "./live-view";
import type { PublicState } from "./public-types";
import { playMatch, stageMatches } from "@/test/division-helpers";
import { freshThreeRings } from "@/test/helpers";
import { loadDayContext, setCurrentDay } from "./server/days";
import { closeDb, type Db } from "./server/db";
import { loadTwoDayDemo } from "./server/demo";
import { acceptDraw, confirmAdvancement, makePoolMatches, setDivisionCheckIn } from "./server/divisions";
import { forgetPublicBody, loadPublicState } from "./server/public-state";

let db: Db;
const OPEN = "demo-division";
const WOMENS = "demo-division-2";
const NOW = Date.now();

const picture = async () => (await loadPublicState(db, Date.now())) as PublicState;
const kinds = (state: PublicState, view?: Parameters<typeof buildPages>[2]) => buildPages(state, NOW, view).map((page) => `${page.kind}:${"divisionId" in page ? page.divisionId : ""}`);

beforeEach(async () => {
  db = await freshThreeRings();
  await loadTwoDayDemo(db);
  await acceptDraw(db, OPEN, { poolCount: 2, drawNumber: 424242 });
  await makePoolMatches(db, OPEN);
  await setDivisionCheckIn(db, WOMENS, { drawNeedsCheckIn: false });
  const seeds = (await import("@/test/division-helpers").then((helpers) => helpers.view(db, WOMENS))).advance?.expect ?? [];
  await confirmAdvancement(db, WOMENS, { ringNumber: 2, expect: seeds });
  forgetPublicBody();
});

afterAll(async () => {
  await closeDb();
});

describe("the public picture of a two-day event", () => {
  it("names the days and the running one, and each division's day", async () => {
    const state = await picture();
    const days = publicDays(state);
    expect(days.map((day) => day.name)).toEqual(["Day 1", "Day 2"]);
    expect(runningDayId(state)).toBe(FIRST_DAY_ID);
    expect(divisionOnDay(state, OPEN, FIRST_DAY_ID)).toBe(true);
    expect(divisionOnDay(state, WOMENS, FIRST_DAY_ID)).toBe(false);
    expect(divisionOnDay(state, WOMENS, days[1].id)).toBe(true);
    expect(divisionOnDay(state, WOMENS, null)).toBe(true);
  });
});

describe("the overview", () => {
  it("shows the running day's pools and brackets, and the other day's once that day is running", async () => {
    const today = await picture();
    expect(todaysDivisions(today).map((division) => division.id)).toEqual([OPEN]);
    expect(kinds(today).filter((kind) => kind.includes(WOMENS))).toEqual([]);
    expect(kinds(today).some((kind) => kind === `pools:${OPEN}`)).toBe(true);

    await setCurrentDay(db, (await loadDayContext(db)).days[1].id);
    forgetPublicBody();
    const tomorrow = await picture();
    expect(kinds(tomorrow).filter((kind) => kind.endsWith(`:${OPEN}`))).toEqual([]);
    expect(kinds(tomorrow).some((kind) => kind === `bracket:${WOMENS}`)).toBe(true);
  });

  it("still shows a division chosen for a screen, whatever the day", async () => {
    const today = await picture();
    expect(kinds(today, { show: "divisions", divisionIds: [WOMENS] }).every((kind) => kind === `bracket:${WOMENS}`)).toBe(true);
    expect(kinds(today, { show: "divisions", divisionIds: [WOMENS] }).length).toBeGreaterThan(0);
  });
});

describe("the live page", () => {
  it("knows which day each result was fought on", async () => {
    const [match] = await stageMatches(db, OPEN, "pool");
    await playMatch(db, match.id, { red: 3 });
    forgetPublicBody();
    const state = await picture();
    const [result] = state.finished;
    expect(result.dayId).toBe(FIRST_DAY_ID);
    expect(resultOnDay(result, FIRST_DAY_ID)).toBe(true);
    expect(resultOnDay(result, publicDays(state)[1].id)).toBe(false);
    expect(resultOnDay(result, null)).toBe(true);
  });

  it("says which day and division a starred person is in next once nothing of theirs is on today", async () => {
    const state = await picture();
    const second = publicDays(state)[1];
    // Freya Lindqvist is only in the women's division, fought tomorrow.
    expect(nextDayLine(state, "demo-fighter-9")).toBe(`${weekdayOf(second.date)}: Try-it women's longsword, bracket`);
    expect(nextFor(state, "demo-fighter-9")).toMatchObject({ text: `${weekdayOf(second.date)}: Try-it women's longsword, bracket`, tone: "later" });
    // Aldous Venn fights today: his ring comes first.
    expect(nextFor(state, "demo-fighter-1").text).toMatch(/ring/i);
  });

  it("changes nothing for a one-day event", async () => {
    db = await freshThreeRings();
    forgetPublicBody();
    const state = await picture();
    expect(state.days).toBeUndefined();
    expect(state.allDivisions?.[0]).toEqual({ id: expect.any(String), name: "Open", format: expect.any(String) });
    expect(publicDays(state)).toEqual([]);
    expect(todaysDivisions(state)).toEqual(state.divisions);
    expect(nextDayLine(state, "demo-fighter-9")).toBeNull();
  });
});
