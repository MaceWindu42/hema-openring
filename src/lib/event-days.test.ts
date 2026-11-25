import { describe, expect, it } from "vitest";
import {
  FIRST_DAY_ID,
  addDays,
  checkedInOn,
  currentDayOf,
  dateText,
  dayName,
  dayTitle,
  divisionDays,
  gearOnDay,
  isDate,
  isTime,
  matchDayId,
  readRings,
  ringsOfDay,
  writeRings,
} from "./event-days";
import { offeredToday, pickCurrent, pickOnDeck } from "./queue";

const DAYS = [
  { id: "day-3", date: "2026-11-23", label: "" },
  { id: FIRST_DAY_ID, date: "2026-11-21", label: "" },
  { id: "day-2", date: "2026-11-22", label: "Sunday finals" },
];

describe("dates and names", () => {
  it("reads dates and times and moves dates on", () => {
    expect(isDate("2026-11-21")).toBe(true);
    expect(isDate("2026-02-30")).toBe(false);
    expect(isDate("21/11/2026")).toBe(false);
    expect(isTime("09:30")).toBe(true);
    expect(isTime("24:00")).toBe(false);
    expect(addDays("2026-11-30", 1)).toBe("2026-12-01");
    expect(addDays("2026-12-31", 2)).toBe("2027-01-02");
    expect(dateText("2026-11-21")).toBe("Saturday 21 November 2026");
  });

  it("names each day by its place in date order, or by the organiser's name for it", () => {
    expect(dayName(DAYS[1], DAYS)).toBe("Day 1");
    expect(dayName(DAYS[2], DAYS)).toBe("Sunday finals");
    expect(dayName(DAYS[0], DAYS)).toBe("Day 3");
    expect(dayTitle(DAYS[1], DAYS)).toBe("Day 1 of 3, Saturday");
    expect(dayTitle(DAYS[2], DAYS)).toBe("Day 2 of 3, Sunday finals");
    expect(dayTitle({ id: "x", date: "2026-11-22", label: "Day 2" }, [DAYS[1], { id: "x", date: "2026-11-22" }])).toBe("Day 2 of 2, Sunday");
  });

  it("keeps the rings in use as a list, every ring when none is chosen", () => {
    expect(readRings("4, 1,x,3,1")).toEqual([1, 3, 4]);
    expect(writeRings([4, 1, 3, 1])).toBe("1,3,4");
    expect(ringsOfDay({ rings: [] }, 3)).toEqual([1, 2, 3]);
    expect(ringsOfDay({ rings: [2, 9] }, 3)).toEqual([2]);
    expect(ringsOfDay({ rings: [9] }, 3)).toEqual([1, 2, 3]);
  });
});

describe("the running day", () => {
  it("is the day whose date is today", () => {
    expect(currentDayOf(DAYS, "2026-11-22", null)).toEqual({ dayId: "day-2", how: "date" });
  });

  it("is the organiser's choice when they made it today, so a day can run past midnight", () => {
    expect(currentDayOf(DAYS, "2026-11-22", { dayId: FIRST_DAY_ID, on: "2026-11-22" })).toEqual({ dayId: FIRST_DAY_ID, how: "chosen" });
  });

  it("follows the date again once a new day's date comes, whatever was chosen the day before", () => {
    expect(currentDayOf(DAYS, "2026-11-23", { dayId: "day-2", on: "2026-11-22" })).toEqual({ dayId: "day-3", how: "date" });
  });

  it("keeps an earlier choice when today is none of the event's days", () => {
    expect(currentDayOf(DAYS, "2026-12-05", { dayId: "day-2", on: "2026-11-30" })).toEqual({ dayId: "day-2", how: "kept" });
  });

  it("guesses the next day to come, or the last day, when nothing matches and nothing was chosen", () => {
    expect(currentDayOf(DAYS, "2026-11-01", null)).toEqual({ dayId: FIRST_DAY_ID, how: "guess" });
    expect(currentDayOf(DAYS, "2026-12-01", null)).toEqual({ dayId: "day-3", how: "guess" });
    // A choice of a day that was removed counts for nothing.
    expect(currentDayOf(DAYS, "2026-11-01", { dayId: "gone", on: "2026-11-01" })).toEqual({ dayId: FIRST_DAY_ID, how: "guess" });
  });
});

describe("which day a division and a match are on", () => {
  it("puts a division with no day, or a day that is gone, on the first day", () => {
    expect(divisionDays({ dayId: null, bracketDayId: null }, DAYS)).toEqual({ dayId: FIRST_DAY_ID, bracketDayId: FIRST_DAY_ID });
    expect(divisionDays({ dayId: "gone", bracketDayId: null }, DAYS)).toEqual({ dayId: FIRST_DAY_ID, bracketDayId: FIRST_DAY_ID });
  });

  it("fights the bracket on the pools' day unless a later day is chosen", () => {
    expect(divisionDays({ dayId: FIRST_DAY_ID, bracketDayId: "day-2" }, DAYS)).toEqual({ dayId: FIRST_DAY_ID, bracketDayId: "day-2" });
    expect(divisionDays({ dayId: "day-3", bracketDayId: "day-2" }, DAYS)).toEqual({ dayId: "day-3", bracketDayId: "day-3" });
    const spread = divisionDays({ dayId: FIRST_DAY_ID, bracketDayId: "day-2" }, DAYS);
    expect(matchDayId("pool", spread)).toBe(FIRST_DAY_ID);
    expect(matchDayId("tiebreak", spread)).toBe(FIRST_DAY_ID);
    expect(matchDayId(null, spread)).toBe(FIRST_DAY_ID);
    expect(matchDayId("bracket", spread)).toBe("day-2");
    expect(matchDayId("bronze", spread)).toBe("day-2");
  });
});

describe("a ring's queue over several days", () => {
  const free = { busy: null };
  it("never offers another day's match, even first in the list and with nothing else to do", () => {
    const queue = [
      { id: "tomorrow-1", started: false, otherDay: true, ...free },
      { id: "today-1", started: false, ...free },
      { id: "tomorrow-2", started: false, otherDay: true, ...free },
    ];
    expect(pickCurrent(queue)).toEqual({ currentId: "today-1", skippedIds: [] });
    expect(pickOnDeck(queue, "today-1")).toEqual([]);
    expect(pickCurrent([queue[0], queue[2]])).toEqual({ currentId: null, skippedIds: [] });
    expect(pickCurrent([queue[0], queue[2]], { offline: true })).toEqual({ currentId: null, skippedIds: [] });
  });

  it("carries on a match of another day that has already started", () => {
    const queue = [
      { id: "today-1", started: false, ...free },
      { id: "yesterday", started: true, otherDay: true, ...free },
    ];
    expect(pickCurrent(queue).currentId).toBe("yesterday");
    expect(offeredToday({ started: true, otherDay: true })).toBe(true);
    expect(offeredToday({ started: false, otherDay: true })).toBe(false);
  });
});

describe("check-in and gear on a day", () => {
  it("keeps the first day's check-in on the person and every other day's apart", () => {
    const person = { checkedIn: true, days: ["day-3"] };
    expect(checkedInOn(person, FIRST_DAY_ID)).toBe(true);
    expect(checkedInOn(person, "day-2")).toBe(false);
    expect(checkedInOn(person, "day-3")).toBe(true);
  });

  it("carries a gear check over to the next day, unless gear is checked again each day", () => {
    const entry = { gearStatus: "passed", gearDayId: "" };
    expect(gearOnDay(entry, "day-2", false)).toBe("passed");
    expect(gearOnDay(entry, FIRST_DAY_ID, true)).toBe("passed");
    expect(gearOnDay(entry, "day-2", true)).toBe("notYet");
    expect(gearOnDay({ gearStatus: "needsFixing", gearDayId: "day-2" }, "day-2", true)).toBe("needsFixing");
  });
});
