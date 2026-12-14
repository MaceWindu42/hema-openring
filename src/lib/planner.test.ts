// The day planner as plain functions: how long a match is planned to take,
// rough start times that follow the rings' own rules (busy fighters, rest),
// predicted bracket matches after the matches they wait for, and the clash
// table.
import { describe, expect, it } from "vitest";
import { CHANGEOVER_MS, MINUTE_MS, clashTable, clashWarningText, clashWarningsText, matchLength, planDay, type PlanMatch, dayFinish, dayFit, dayFitWarning, plannedMatches, timelineLine } from "./planner";

const T = Date.UTC(2026, 10, 21, 9, 0, 0);
const FOUR = 4 * MINUTE_MS;

let counter = 0;
const match = (ringNumber: number, red: string, blue: string, extra: Partial<PlanMatch> = {}): PlanMatch => {
  const key = extra.key ?? `m${++counter}`;
  return {
    key,
    matchId: key,
    ringNumber,
    divisionId: "d1",
    division: "Open",
    stage: null,
    red: { id: red, name: red },
    blue: { id: blue, name: blue },
    startedAt: null,
    restWaived: false,
    predicted: false,
    after: [],
    lengthMs: FOUR,
    ...extra,
  };
};
const starts = (plan: ReturnType<typeof planDay>) => plan.rings.map((ring) => ring.matches.map((item) => (item.start === null ? null : (item.start - T) / MINUTE_MS)));

describe("how long a match is planned to take", () => {
  it("starts from the organiser's guess and learns from finished matches", () => {
    expect(matchLength(4, [])).toBe(FOUR);
    // One 6 minute match (7 with the changeover) moves the guess a third of the way.
    expect(matchLength(4, [{ startedAt: 0, finishedAt: 6 * MINUTE_MS }])).toBe(Math.round((2 * FOUR + 6 * MINUTE_MS + CHANGEOVER_MS) / 3));
    // Many short matches pull it down towards their length.
    const quick = Array.from({ length: 30 }, () => ({ startedAt: 0, finishedAt: 2 * MINUTE_MS }));
    expect(matchLength(4, quick)).toBeLessThan(3.2 * MINUTE_MS);
  });

  it("does not let one very long match swing it far", () => {
    expect(matchLength(4, [{ startedAt: 0, finishedAt: 60 * MINUTE_MS }])).toBe(Math.round((2 * FOUR + 12 * MINUTE_MS) / 3));
  });
});

describe("planning the day", () => {
  it("runs each ring's list in order, one match after another", () => {
    const plan = planDay({ now: T, restMs: 0, lastFinished: new Map(), rings: [1, 2], matches: [match(1, "a", "b"), match(1, "c", "d"), match(2, "e", "f")] });
    expect(starts(plan)).toEqual([[0, 4], [0]]);
    expect(plan.rings[0].freeAt).toBe(T + 8 * MINUTE_MS);
  });

  it("lets a match under way run its length, and at least a minute more", () => {
    const plan = planDay({
      now: T,
      restMs: 0,
      lastFinished: new Map(),
      rings: [1],
      matches: [match(1, "a", "b", { startedAt: T - 6 * MINUTE_MS }), match(1, "c", "d")],
    });
    expect(starts(plan)).toEqual([[-6, 1]]);
  });

  it("passes over a match whose fighter is due on another ring, as the ring itself does", () => {
    // Ring 2's first match needs "a", who fights on ring 1 first.
    const plan = planDay({
      now: T,
      restMs: 0,
      lastFinished: new Map(),
      rings: [1, 2],
      matches: [match(1, "a", "b"), match(2, "a", "c"), match(2, "d", "e")],
    });
    expect(starts(plan)).toEqual([[0], [4, 0]]);
  });

  it("keeps a fighter's rest between fights, unless the organiser waived it", () => {
    const rest = 5 * MINUTE_MS;
    const plan = planDay({ now: T, restMs: rest, lastFinished: new Map([["a", T - MINUTE_MS]]), rings: [1], matches: [match(1, "a", "b"), match(1, "c", "d")] });
    // "a" rests until 4 minutes from now, so c against d goes first.
    expect(starts(plan)).toEqual([[4, 0]]);
    const waived = planDay({ now: T, restMs: rest, lastFinished: new Map([["a", T - MINUTE_MS]]), rings: [1], matches: [match(1, "a", "b", { restWaived: true }), match(1, "c", "d")] });
    expect(starts(waived)).toEqual([[0, 4]]);
  });

  it("puts a predicted bracket match after the matches it waits for, with their rest", () => {
    const semiOne = match(1, "a", "b", { key: "s1" });
    const semiTwo = match(2, "c", "d", { key: "s2" });
    const final = match(1, "", "", {
      key: "predicted:final",
      matchId: null,
      predicted: true,
      red: { id: null, name: "Winner of semi-final 1" },
      blue: { id: null, name: "Winner of semi-final 2" },
      after: ["s1", "s2"],
    });
    const plan = planDay({ now: T, restMs: 5 * MINUTE_MS, lastFinished: new Map(), rings: [1, 2], matches: [semiOne, semiTwo, final] });
    expect(starts(plan)).toEqual([[0, 9], [0]]);
    expect(plan.rings[0].matches[1].predicted).toBe(true);
  });

  it("leaves a match with no time when what it waits for cannot be planned", () => {
    const orphan = match(1, "", "", { key: "p", matchId: null, predicted: true, red: { id: null, name: "?" }, blue: { id: null, name: "?" }, after: ["missing"] });
    const plan = planDay({ now: T, restMs: 0, lastFinished: new Map(), rings: [1], matches: [match(1, "a", "b"), orphan] });
    expect(starts(plan)).toEqual([[0, null]]);
  });
});

describe("the clash table", () => {
  it("lists people in several divisions with where and when each is due", () => {
    const plan = planDay({
      now: T,
      restMs: 0,
      lastFinished: new Map(),
      rings: [1, 2],
      matches: [match(1, "marit", "b", { division: "Open" }), match(2, "marit", "c", { division: "Women's" }), match(2, "d", "e")],
    });
    const table = clashTable(plan, [
      { id: "marit", name: "Marit Solberg", divisions: ["Open", "Women's"] },
      { id: "b", name: "Only Open", divisions: ["Open"] },
    ]);
    expect(table.map((person) => person.name)).toEqual(["Marit Solberg"]);
    expect(table[0].due.map((item) => [item.ringNumber, item.division, (item.start as number) - T])).toEqual([
      [1, "Open", 0],
      [2, "Women's", FOUR],
    ]);
    // Due on ring 2 straight after ring 1: a warning.
    expect(table[0].warnings).toEqual([{ ringNumber: 2, start: T + FOUR, afterRing: 1, gapMinutes: 0 }]);
    expect(clashWarningText("Marit Solberg", table[0].warnings[0], () => "10:40")).toBe("Marit Solberg is due on ring 2 at 10:40, 0 minutes after the match on ring 1.");
    expect(clashWarningText("Marit Solberg", { ...table[0].warnings[0], gapMinutes: null }, () => "10:40")).toBe(
      "Marit Solberg is due on ring 2 at 10:40, before the match on ring 1 is expected to end.",
    );
  });

  it("writes one line per person, however many warnings they have", () => {
    const warning = (minute: number) => ({ ringNumber: 2, start: minute, afterRing: 1, gapMinutes: 3 });
    const when = (at: number) => `11:${String(at).padStart(2, "0")}`;
    expect(clashWarningsText("Bram Larkholt", [], when)).toBe("");
    expect(clashWarningsText("Bram Larkholt", [warning(5)], when)).toBe("Bram Larkholt is due on ring 2 at 11:05, 3 minutes after the match on ring 1.");
    expect(clashWarningsText("Bram Larkholt", [warning(5), warning(30)], when)).toBe(
      "Bram Larkholt is due on ring 2 at 11:05, 3 minutes after the match on ring 1. 1 more time like this: 11:30.",
    );
    const six = clashWarningsText("Bram Larkholt", [5, 10, 15, 20, 25, 30].map(warning), when);
    expect(six).toBe("Bram Larkholt is due on ring 2 at 11:05, 3 minutes after the match on ring 1. 5 more times like this: 11:10, 11:15, 11:20, 11:25 and 11:30.");
    expect(six.match(/Bram Larkholt/g)).toHaveLength(1);
  });

  it("does not warn when the matches are on one ring, or far enough apart", () => {
    const plan = planDay({
      now: T,
      restMs: 15 * MINUTE_MS,
      lastFinished: new Map(),
      rings: [1, 2],
      matches: [match(1, "marit", "b"), match(1, "marit", "c"), match(2, "marit", "d")],
    });
    const table = clashTable(plan, [{ id: "marit", name: "Marit Solberg", divisions: ["Open", "Women's"] }]);
    expect(table[0].warnings).toEqual([]);
  });
});

describe("a day of an event over several days", () => {
  const at = (hours: number, minutes = 0) => Date.UTC(2026, 10, 22, hours, minutes);
  const clock = (ms: number) => `${String(new Date(ms).getUTCHours()).padStart(2, "0")}:${String(new Date(ms).getUTCMinutes()).padStart(2, "0")}`;

  it("counts the matches of pools and a bracket not made yet", () => {
    const base = { entered: 12, advanceCount: 8, pooled: true, bracketType: "single" as const, bronzeMatch: true };
    // Two pools of six: 15 matches each.
    expect(plannedMatches("pools", base)).toBe(30);
    // 13 people: two pools, of seven and six.
    expect(plannedMatches("pools", { ...base, entered: 13 })).toBe(21 + 15);
    // Eight in the bracket: 7 matches and the bronze match.
    expect(plannedMatches("bracket", base)).toBe(8);
    expect(plannedMatches("bracket", { ...base, pooled: false, bronzeMatch: false })).toBe(11);
    expect(plannedMatches("bracket", { ...base, bracketType: "double" })).toBe(15);
    expect(plannedMatches("pools", { ...base, entered: 1 })).toBe(0);
  });

  it("shares the matches still to be made over the day's rings, the ring free soonest first", () => {
    expect(dayFinish([at(9), at(9)], 60 * MINUTE_MS)).toBe(at(9, 30));
    // One ring busy until 10: the other takes the first hour alone.
    expect(dayFinish([at(9), at(10)], 60 * MINUTE_MS)).toBe(at(10));
    expect(dayFinish([at(9), at(10)], 120 * MINUTE_MS)).toBe(at(10, 30));
    expect(dayFinish([at(9), at(12)], 0)).toBe(at(12));
  });

  it("warns when the day's matches will not fit before the hall closes, and not when they do", () => {
    const fits = dayFit({ freeAt: [at(15), at(16)], extraMs: 0, closesAt: at(18) });
    expect(fits.overMs).toBeNull();
    expect(dayFitWarning("Day 2", fits, clock)).toBeNull();
    // Four rings free at 16:00 with 10 hours of matches still to make: 18:30.
    const late = dayFit({ freeAt: [at(16), at(16), at(16), at(16)], extraMs: 600 * MINUTE_MS, closesAt: at(18) });
    expect(late).toEqual({ endsAt: at(18, 30), closesAt: at(18), overMs: 30 * MINUTE_MS });
    expect(dayFitWarning("Day 2", late, clock)).toBe(
      "Day 2: the matches are expected to end at 18:30, 30 minutes after the hall closes at 18:00. Start earlier, use more rings or move a division to another day.",
    );
    expect(dayFitWarning("Sunday", dayFit({ freeAt: [at(19, 15)], extraMs: 0, closesAt: at(18) }), clock)).toMatch(/1 hour 15 minutes after/);
    // With no closing time there is nothing to warn about.
    expect(dayFit({ freeAt: [at(23)], extraMs: 0, closesAt: null }).overMs).toBeNull();
  });
});

describe("the timeline line for a division", () => {
  const clock = (at: number) => `${String(new Date(at).getUTCHours()).padStart(2, "0")}:${String(new Date(at).getUTCMinutes()).padStart(2, "0")}`;
  const at = (hour: number, minute = 0) => Date.UTC(2026, 10, 25, hour, minute);

  it("gives the times when the division keeps to its planned start", () => {
    expect(timelineLine({ matches: 7, firstStart: at(9, 30), lastEnd: at(10, 40), plannedStart: at(9, 30), started: false, toMake: 0 }, clock)).toBe("7 matches listed, about 09:30 to 10:40.");
  });

  it("says it started early instead of a time before its planned start", () => {
    expect(timelineLine({ matches: 4, firstStart: at(8, 25), lastEnd: at(8, 33), plannedStart: at(9, 30), started: true, toMake: 2 }, clock)).toBe(
      "Started early. 4 matches listed, expected to end about 08:33. About 2 matches still to be drawn.",
    );
    expect(timelineLine({ matches: 1, firstStart: at(8, 25), lastEnd: at(8, 33), plannedStart: at(9, 30), started: false, toMake: 0 }, clock)).toBe(
      "1 match listed, about 08:25 to 08:33: the rings can start it before the planned time.",
    );
  });
});

describe("keeping a busy fighter clear of a class", () => {
  it("holds their match until the class and its gap are over, and the ring takes the next one meanwhile", () => {
    const busy = new Map([["ada", [{ from: T - 15 * MINUTE_MS, to: T + 45 * MINUTE_MS }]]]);
    const input = { now: T, restMs: 0, lastFinished: new Map<string, number>(), rings: [1], matches: [match(1, "ada", "x"), match(1, "y", "z"), match(1, "v", "w")] };
    expect(starts(planDay(input))).toEqual([[0, 4, 8]]);
    expect(starts(planDay({ ...input, busy }))).toEqual([[45, 0, 4]]);
  });

  it("leaves a match under way where it is", () => {
    const busy = new Map([["ada", [{ from: T - 15 * MINUTE_MS, to: T + 45 * MINUTE_MS }]]]);
    const plan = planDay({ now: T, restMs: 0, lastFinished: new Map(), rings: [1], matches: [match(1, "ada", "x", { startedAt: T - MINUTE_MS })], busy });
    expect(starts(plan)).toEqual([[-1]]);
  });
});
