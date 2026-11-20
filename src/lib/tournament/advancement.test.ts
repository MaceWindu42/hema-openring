import { describe, expect, it } from "vitest";
import { planAdvancement, seedDirect, type PoolTable } from "./advancement";
import type { Separation } from "./ranking";
import type { StandingRow } from "./standings";

// A table written as rows of [id, what separated them from the row above].
// "level" means level with the row above.
function table(rows: [string, Separation | "level" | "top"][]): StandingRow[] {
  const out: StandingRow[] = [];
  rows.forEach(([id, by], index) => {
    const level = by === "level";
    out.push({
      id,
      rank: level ? out[index - 1].rank : index + 1,
      tied: false,
      stats: { fought: 0, wins: 0, losses: 0, draws: 0, pointsFor: 0, pointsAgainst: 0, doubles: 0, clean: 0, dirty: 0 },
      values: [],
      separatedBy: by === "level" || by === "top" ? null : by,
    });
  });
  out.forEach((row, index) => {
    row.tied = (index > 0 && row.separatedBy === null) || (index + 1 < out.length && out[index + 1].separatedBy === null);
  });
  return out;
}

const poolA: PoolTable = { number: 1, rows: table([["a1", "top"], ["a2", "wins"], ["a3", "wins"], ["a4", "wins"]]) };
const poolB: PoolTable = { number: 2, rows: table([["b1", "top"], ["b2", "wins"], ["b3", "pointsDifference"], ["b4", "wins"]]) };
const overall = table([
  ["b1", "top"],
  ["a1", "pointsDifference"],
  ["a2", "wins"],
  ["b2", "pointsDifference"],
  ["b3", "pointsDifference"],
  ["a3", "wins"],
  ["a4", "wins"],
  ["b4", "pointsDifference"],
]);

describe("a number overall", () => {
  it("takes the best across every pool and seeds them in that order", () => {
    const plan = planAdvancement({ pools: [poolA, poolB], overall, mode: "overall", count: 4 });
    expect(plan.advancers.map((item) => [item.seed, item.id, item.poolNumber, item.poolPlace])).toEqual([
      [1, "b1", 2, 1],
      [2, "a1", 1, 1],
      [3, "a2", 1, 2],
      [4, "b2", 2, 2],
    ]);
    expect(plan.staying).toEqual(["b3", "a3", "a4", "b4"]);
    expect(plan.openTies).toEqual([]);
  });

  it("says how the last person in was separated from the first person out", () => {
    const plan = planAdvancement({ pools: [poolA, poolB], overall, mode: "overall", count: 4 });
    expect(plan.cutNotes).toEqual([{ poolNumber: null, lastIn: "b2", firstOut: "b3", separatedBy: "pointsDifference" }]);
  });

  it("takes everyone when more are asked for than there are, with no cut to explain", () => {
    const plan = planAdvancement({ pools: [poolA, poolB], overall, mode: "overall", count: 20 });
    expect(plan.advancers).toHaveLength(8);
    expect(plan.staying).toEqual([]);
    expect(plan.cutNotes).toEqual([]);
  });

  it("stops at a tie across the cut, and names everyone in it", () => {
    const level = table([["x1", "top"], ["x2", "wins"], ["x3", "level"], ["x4", "level"], ["x5", "wins"]]);
    const plan = planAdvancement({ pools: [], overall: level, mode: "overall", count: 2 });
    expect(plan.openTies).toEqual([{ where: "cut", poolNumber: null, ids: ["x2", "x3", "x4"] }]);
    // Nobody is said to have been separated when they were not.
    expect(plan.cutNotes).toEqual([]);
  });

  it("flags a tie among people who all advance as a seeding tie", () => {
    const level = table([["x1", "top"], ["x2", "level"], ["x3", "wins"], ["x4", "wins"], ["x5", "level"]]);
    const plan = planAdvancement({ pools: [], overall: level, mode: "overall", count: 3 });
    expect(plan.openTies).toEqual([{ where: "seeding", poolNumber: null, ids: ["x1", "x2"] }]);
  });

  it("does not care about a tie among people who all stay behind", () => {
    const level = table([["x1", "top"], ["x2", "wins"], ["x3", "wins"], ["x4", "level"]]);
    const plan = planAdvancement({ pools: [], overall: level, mode: "overall", count: 2 });
    expect(plan.openTies).toEqual([]);
    expect(plan.staying).toEqual(["x3", "x4"]);
  });

  it("takes nobody when the number is nothing", () => {
    const plan = planAdvancement({ pools: [poolA, poolB], overall, mode: "overall", count: 0 });
    expect(plan.advancers).toEqual([]);
    expect(plan.staying).toHaveLength(8);
  });
});

describe("a number from each pool", () => {
  it("seeds every pool winner before every runner up, in the order of the overall standings", () => {
    const plan = planAdvancement({ pools: [poolA, poolB], overall, mode: "perPool", count: 2 });
    expect(plan.advancers.map((item) => [item.seed, item.id, item.poolNumber, item.poolPlace])).toEqual([
      [1, "b1", 2, 1],
      [2, "a1", 1, 1],
      [3, "a2", 1, 2],
      [4, "b2", 2, 2],
    ]);
    expect(plan.staying).toEqual(["b3", "a3", "a4", "b4"]);
  });

  it("puts a runner up below every pool winner, even one with a better record", () => {
    // Overall, a2 is ahead of b1. With two from each pool, b1 is still a pool winner.
    const flipped = table([["a1", "top"], ["a2", "wins"], ["b1", "wins"], ["b2", "wins"], ["a3", "wins"], ["b3", "wins"], ["a4", "wins"], ["b4", "wins"]]);
    const plan = planAdvancement({ pools: [poolA, poolB], overall: flipped, mode: "perPool", count: 2 });
    expect(plan.advancers.map((item) => item.id)).toEqual(["a1", "b1", "a2", "b2"]);
  });

  it("says how the cut was made in each pool", () => {
    const plan = planAdvancement({ pools: [poolA, poolB], overall, mode: "perPool", count: 2 });
    expect(plan.cutNotes).toEqual([
      { poolNumber: 1, lastIn: "a2", firstOut: "a3", separatedBy: "wins" },
      { poolNumber: 2, lastIn: "b2", firstOut: "b3", separatedBy: "pointsDifference" },
    ]);
  });

  it("stops at a tie across the cut in one pool", () => {
    const tiedPool: PoolTable = { number: 2, rows: table([["b1", "top"], ["b2", "wins"], ["b3", "level"], ["b4", "wins"]]) };
    const plan = planAdvancement({ pools: [poolA, tiedPool], overall, mode: "perPool", count: 2 });
    expect(plan.openTies).toEqual([{ where: "cut", poolNumber: 2, ids: ["b2", "b3"] }]);
  });

  it("flags two pool winners the overall standings cannot separate", () => {
    const level = table([["a1", "top"], ["b1", "level"], ["a2", "wins"], ["b2", "wins"], ["a3", "wins"], ["b3", "wins"], ["a4", "wins"], ["b4", "wins"]]);
    const plan = planAdvancement({ pools: [poolA, poolB], overall: level, mode: "perPool", count: 2 });
    expect(plan.openTies).toEqual([{ where: "seeding", poolNumber: null, ids: ["a1", "b1"] }]);
  });

  it("does not flag an overall tie between people with different pool places", () => {
    // a2 (a runner up) and b1 (a pool winner) are level overall. Their
    // pool places already settle the seeding.
    const level = table([["a1", "top"], ["b1", "wins"], ["a2", "level"], ["b2", "wins"], ["a3", "wins"], ["b3", "wins"], ["a4", "wins"], ["b4", "wins"]]);
    const plan = planAdvancement({ pools: [poolA, poolB], overall: level, mode: "perPool", count: 2 });
    expect(plan.openTies).toEqual([]);
    expect(plan.advancers.map((item) => item.id)).toEqual(["a1", "b1", "a2", "b2"]);
  });

  it("takes a whole pool that is smaller than the number asked for", () => {
    const small: PoolTable = { number: 3, rows: table([["c1", "top"], ["c2", "wins"]]) };
    const all = table([["a1", "top"], ["b1", "wins"], ["c1", "wins"], ["a2", "wins"], ["b2", "wins"], ["c2", "wins"], ["a3", "wins"], ["b3", "wins"], ["a4", "wins"], ["b4", "wins"]]);
    const plan = planAdvancement({ pools: [poolA, poolB, small], overall: all, mode: "perPool", count: 3 });
    expect(plan.advancers.map((item) => item.id)).toEqual(["a1", "b1", "c1", "a2", "b2", "c2", "a3", "b3"]);
    expect(plan.staying).toEqual(["a4", "b4"]);
  });

  it("gives every advancer a different seed, counting from one", () => {
    const plan = planAdvancement({ pools: [poolA, poolB], overall, mode: "perPool", count: 3 });
    expect(plan.advancers.map((item) => item.seed)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(new Set(plan.advancers.map((item) => item.id)).size).toBe(6);
  });
});

describe("seeding a bracket with no pools", () => {
  const entrants = [
    { id: "a", seed: null },
    { id: "b", seed: 2 },
    { id: "c", seed: null },
    { id: "d", seed: 1 },
    { id: "e", seed: null },
    { id: "f", seed: null },
  ];

  it("puts people with a seed number first, strongest first, and everyone else after", () => {
    const order = seedDirect(entrants, 4242);
    expect(order.slice(0, 2)).toEqual(["d", "b"]);
    expect(order.slice(2).sort()).toEqual(["a", "c", "e", "f"]);
  });

  it("gives the same order for the same draw number, whatever order the people are handed over in", () => {
    expect(seedDirect([...entrants].reverse(), 4242)).toEqual(seedDirect(entrants, 4242));
  });

  it("gives a different order for a different draw number", () => {
    const orders = new Set(Array.from({ length: 12 }, (_, index) => seedDirect(entrants, 100 + index).join("")));
    expect(orders.size).toBeGreaterThan(3);
  });
});
