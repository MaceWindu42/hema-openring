// The day planner as plain functions: how long a match is planned to take,
// rough start times that follow the rings' own rules (busy fighters, rest),
// predicted bracket matches after the matches they wait for, and the clash
// table.
import { describe, expect, it } from "vitest";
import { CHANGEOVER_MS, MINUTE_MS, clashTable, clashWarningText, matchLength, planDay, type PlanMatch } from "./planner";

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
