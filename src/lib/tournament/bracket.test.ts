import { describe, expect, it } from "vitest";
import {
  BRONZE_KEY,
  bracketComplete,
  bracketMatchCount,
  bracketPlacings,
  bracketSize,
  cellKey,
  followers,
  layoutBracket,
  matchesToMake,
  placeTheRest,
  roundHeading,
  roundName,
  seedPositions,
  standingsGroups,
  standingsPlacings,
  viewBracket,
  type BracketEntrant,
  type CellResult,
} from "./bracket";
import { makeRandom } from "./random";

// People named by their seed: "s1" is the top seed.
const seeds = (count: number, poolOf: (seed: number) => number | null = () => null): BracketEntrant[] =>
  Array.from({ length: count }, (_, index) => ({ id: `s${index + 1}`, seed: index + 1, poolNumber: poolOf(index + 1) }));

// Plays a whole bracket. "pick" chooses the winner of each match. Returns
// every match that was made, in the order it was made.
function play(slots: (string | null)[], bronze: boolean, pick: (red: string, blue: string) => string) {
  const results = new Map<string, CellResult>();
  const made: { key: string; stage: string; roundOf: number; red: string; blue: string }[] = [];
  for (let turn = 0; turn < 200; turn++) {
    const wanted = matchesToMake(viewBracket(slots, results, bronze), new Set(made.map((match) => match.key)));
    if (wanted.length === 0) break;
    for (const match of wanted) {
      const key = match.stage === "bronze" ? BRONZE_KEY : cellKey(match.roundOf, match.index);
      made.push({ key, stage: match.stage, roundOf: match.roundOf, red: match.red, blue: match.blue });
      const winner = pick(match.red, match.blue);
      results.set(key, { winner, loser: winner === match.red ? match.blue : match.red });
    }
  }
  return { made, results, view: viewBracket(slots, results, bronze) };
}

const betterSeed = (red: string, blue: string) => (Number(red.slice(1)) < Number(blue.slice(1)) ? red : blue);

describe("the shape of a bracket", () => {
  it("is the smallest of 2, 4, 8, 16 that holds everyone", () => {
    expect([2, 3, 4, 5, 8, 9, 16, 17, 33].map(bracketSize)).toEqual([2, 4, 4, 8, 8, 16, 16, 32, 64]);
  });

  it("uses the usual seeding order", () => {
    expect(seedPositions(2)).toEqual([1, 2]);
    expect(seedPositions(4)).toEqual([1, 4, 2, 3]);
    expect(seedPositions(8)).toEqual([1, 8, 4, 5, 2, 7, 3, 6]);
    expect(seedPositions(16)).toEqual([1, 16, 8, 9, 4, 13, 5, 12, 2, 15, 7, 10, 3, 14, 6, 11]);
  });

  it("draws first against last, second against second to last", () => {
    for (const size of [2, 4, 8, 16, 32, 64]) {
      const order = seedPositions(size);
      expect([...order].sort((a, b) => a - b)).toEqual(Array.from({ length: size }, (_, index) => index + 1));
      for (let index = 0; index < size; index += 2) expect(order[index] + order[index + 1]).toBe(size + 1);
    }
  });

  it("keeps the top two seeds apart until the final, and the top four until the semi-finals", () => {
    for (const size of [4, 8, 16, 32]) {
      const order = seedPositions(size);
      const half = (seed: number) => Math.floor(order.indexOf(seed) / (size / 2));
      const quarter = (seed: number) => Math.floor(order.indexOf(seed) / (size / 4));
      expect(half(1)).not.toBe(half(2));
      expect(new Set([1, 2, 3, 4].map(quarter)).size).toBe(4);
    }
  });

  it("names its rounds", () => {
    expect([2, 4, 8, 16, 32].map(roundName)).toEqual(["Final", "Semi-final", "Quarter-final", "Round of 16", "Round of 32"]);
    expect([2, 4, 8, 16].map(roundHeading)).toEqual(["Final", "Semi-finals", "Quarter-finals", "Round of 16"]);
  });
});

describe("putting people into a bracket", () => {
  it("fills a bracket of eight in seeding order", () => {
    expect(layoutBracket(seeds(8))).toEqual({ size: 8, slots: ["s1", "s8", "s4", "s5", "s2", "s7", "s3", "s6"], notes: [] });
  });

  it("gives the byes to the top seeds when the number is not 2, 4, 8 or 16", () => {
    for (let count = 2; count <= 40; count++) {
      const layout = layoutBracket(seeds(count));
      const byes: string[] = [];
      for (let index = 0; index < layout.size; index += 2) {
        const pair = [layout.slots[index], layout.slots[index + 1]];
        // Never an empty match.
        expect(pair.filter(Boolean).length).toBeGreaterThanOrEqual(1);
        if (pair.filter(Boolean).length === 1) byes.push(pair.find(Boolean) as string);
      }
      const expected = Array.from({ length: layout.size - count }, (_, index) => `s${index + 1}`);
      expect(byes.sort(), `${count} people`).toEqual(expected.sort());
      expect(layout.slots.filter(Boolean).sort()).toEqual(seeds(count).map((entrant) => entrant.id).sort());
    }
  });

  it("gives five people three byes and one first-round match", () => {
    expect(layoutBracket(seeds(5)).slots).toEqual(["s1", null, "s4", "s5", "s2", null, "s3", null]);
  });

  it("does not care what order the people are handed over in", () => {
    expect(layoutBracket([...seeds(6)].reverse())).toEqual(layoutBracket(seeds(6)));
  });
});

describe("keeping people from the same pool apart in the first round", () => {
  // Two pools of four, four advancing: seeds 1 and 2 won their pools.
  // Seed 1 (pool 1) would meet seed 4 (pool 1).
  const twoPools = [
    { id: "a1", seed: 1, poolNumber: 1 },
    { id: "b1", seed: 2, poolNumber: 2 },
    { id: "b2", seed: 3, poolNumber: 2 },
    { id: "a2", seed: 4, poolNumber: 1 },
  ];

  it("swaps the two lower seeds when that keeps both matches clear", () => {
    const layout = layoutBracket(twoPools);
    expect(layout.slots).toEqual(["a1", "b2", "b1", "a2"]);
    expect(layout.notes).toEqual([{ kind: "swapped", a: "a2", b: "b2", poolNumber: 1 }]);
  });

  it("keeps the plain seeding, with no swaps and no notes, when the organiser switches this off", () => {
    const layout = layoutBracket(twoPools, { separatePools: false });
    expect(layout.slots).toEqual(["a1", "a2", "b1", "b2"]);
    expect(layout.notes).toEqual([]);
  });

  it("leaves the seeding alone when nobody from one pool meets", () => {
    const fine = [
      { id: "a1", seed: 1, poolNumber: 1 },
      { id: "b1", seed: 2, poolNumber: 2 },
      { id: "a2", seed: 3, poolNumber: 1 },
      { id: "b2", seed: 4, poolNumber: 2 },
    ];
    expect(layoutBracket(fine)).toEqual({ size: 4, slots: ["a1", "b2", "b1", "a2"], notes: [] });
  });

  it("says so when it cannot be avoided", () => {
    // Everyone is from one pool.
    const layout = layoutBracket(seeds(4, () => 1));
    expect(layout.slots).toEqual(["s1", "s4", "s2", "s3"]);
    expect(layout.notes).toEqual([
      { kind: "samePool", a: "s1", b: "s4", poolNumber: 1 },
      { kind: "samePool", a: "s2", b: "s3", poolNumber: 1 },
    ]);
  });

  it("picks the swap that moves people the least in the seeding", () => {
    // Seed 1 and seed 8 are both from pool 1. Seed 7 is nearest to seed 8.
    const eight = seeds(8, (seed) => (seed === 1 || seed === 8 ? 1 : seed + 10));
    const layout = layoutBracket(eight);
    expect(layout.slots).toEqual(["s1", "s7", "s4", "s5", "s2", "s8", "s3", "s6"]);
    expect(layout.notes).toEqual([{ kind: "swapped", a: "s8", b: "s7", poolNumber: 1 }]);
  });

  it("never changes who gets a bye, and never moves a higher seed", () => {
    for (let trial = 1; trial <= 300; trial++) {
      const random = makeRandom(trial);
      const count = 3 + Math.floor(random() * 30);
      const pools = 1 + Math.floor(random() * 6);
      const entrants = seeds(count, () => 1 + Math.floor(random() * pools));
      const plain = layoutBracket(seeds(count));
      const layout = layoutBracket(entrants);
      expect(layout.slots.filter(Boolean).sort()).toEqual(plain.slots.filter(Boolean).sort());
      for (let index = 0; index < layout.size; index += 2) {
        const before = [plain.slots[index], plain.slots[index + 1]];
        const after = [layout.slots[index], layout.slots[index + 1]];
        // A bye stays exactly as it was.
        if (before.includes(null)) expect(after).toEqual(before);
        // The higher seed of every first-round match stays put.
        else expect(after).toContain(betterSeed(before[0] as string, before[1] as string));
      }
    }
  });

  it("leaves no first-round meeting from one pool without reporting it", () => {
    for (let trial = 1; trial <= 300; trial++) {
      const random = makeRandom(trial + 5000);
      const count = 3 + Math.floor(random() * 30);
      const pools = 1 + Math.floor(random() * 6);
      const entrants = seeds(count, () => 1 + Math.floor(random() * pools));
      const poolOf = new Map(entrants.map((entrant) => [entrant.id, entrant.poolNumber]));
      const layout = layoutBracket(entrants);
      const reported = new Set(layout.notes.filter((note) => note.kind === "samePool").map((note) => [note.a, note.b].sort().join("+")));
      for (let index = 0; index < layout.size; index += 2) {
        const a = layout.slots[index];
        const b = layout.slots[index + 1];
        if (a && b && poolOf.get(a) === poolOf.get(b)) expect(reported.has([a, b].sort().join("+")), `trial ${trial}: ${a} v ${b}`).toBe(true);
      }
    }
  });

  it("avoids every meeting when two pools send two each, whoever is seeded where", () => {
    const people = ["a1", "a2", "b1", "b2"];
    const orders = [
      [0, 1, 2, 3],
      [0, 2, 1, 3],
      [0, 2, 3, 1],
      [2, 0, 1, 3],
      [2, 3, 0, 1],
      [2, 0, 3, 1],
    ];
    for (const seedOrder of orders) {
      const entrants = seedOrder.map((person, index) => ({ id: people[person], seed: index + 1, poolNumber: people[person].startsWith("a") ? 1 : 2 }));
      const layout = layoutBracket(entrants);
      for (let index = 0; index < 4; index += 2) {
        expect((layout.slots[index] as string)[0]).not.toBe((layout.slots[index + 1] as string)[0]);
      }
      expect(layout.notes.every((note) => note.kind === "swapped")).toBe(true);
    }
  });
});

describe("a bracket as it is played", () => {
  it("has one match fewer than it has people, plus the bronze match when chosen", () => {
    for (let count = 2; count <= 40; count++) {
      for (const bronze of [false, true]) {
        const random = makeRandom(count * 2 + (bronze ? 1 : 0));
        const { made, view } = play(layoutBracket(seeds(count)).slots, bronze, (red, blue) => (random() < 0.5 ? red : blue));
        expect(made.length, `${count} people, bronze ${bronze}`).toBe(bracketMatchCount(count, bronze));
        expect(made.length).toBe(count - 1 + (bronze && count >= 4 ? 1 : 0));
        expect(made.filter((match) => match.stage === "bronze")).toHaveLength(bronze && count >= 4 ? 1 : 0);
        expect(bracketComplete(view)).toBe(true);
        // Nobody fights themselves, and nobody fights after losing (apart
        // from the bronze match).
        const out = new Set<string>();
        for (const match of made) {
          expect(match.red).not.toBe(match.blue);
          if (match.stage === "bracket") {
            expect(out.has(match.red) || out.has(match.blue)).toBe(false);
          }
          if (match.stage === "bracket") out.add(view.rounds.flat().find((cell) => cellKey(cell.roundOf, cell.index) === match.key)?.result?.loser as string);
        }
      }
    }
  });

  it("starts with only the first-round matches that can be fought", () => {
    const view = viewBracket(layoutBracket(seeds(6)).slots, new Map(), true);
    expect(matchesToMake(view, new Set())).toEqual([
      { stage: "bracket", roundOf: 8, index: 1, red: "s4", blue: "s5" },
      { stage: "bracket", roundOf: 8, index: 3, red: "s3", blue: "s6" },
    ]);
    // The top two seeds are already through to the semi-finals.
    expect(view.rounds[1].map((cell) => [cell.a, cell.b])).toEqual([
      ["s1", null],
      ["s2", null],
    ]);
  });

  it("makes the next match as soon as both of its fighters are known", () => {
    const slots = layoutBracket(seeds(6)).slots;
    const results = new Map<string, CellResult>([[cellKey(8, 1), { winner: "s5", loser: "s4" }]]);
    const existing = new Set([cellKey(8, 1), cellKey(8, 3)]);
    expect(matchesToMake(viewBracket(slots, results, true), existing)).toEqual([{ stage: "bracket", roundOf: 4, index: 0, red: "s1", blue: "s5" }]);
    // Nothing is made twice.
    existing.add(cellKey(4, 0));
    expect(matchesToMake(viewBracket(slots, results, true), existing)).toEqual([]);
  });

  it("makes the bronze match and the final together, bronze first", () => {
    const slots = layoutBracket(seeds(4)).slots;
    const results = new Map<string, CellResult>([
      [cellKey(4, 0), { winner: "s1", loser: "s4" }],
      [cellKey(4, 1), { winner: "s3", loser: "s2" }],
    ]);
    const existing = new Set([cellKey(4, 0), cellKey(4, 1)]);
    expect(matchesToMake(viewBracket(slots, results, true), existing)).toEqual([
      { stage: "bronze", roundOf: 4, index: 0, red: "s4", blue: "s2" },
      { stage: "bracket", roundOf: 2, index: 0, red: "s1", blue: "s3" },
    ]);
    expect(matchesToMake(viewBracket(slots, results, false), existing)).toEqual([{ stage: "bracket", roundOf: 2, index: 0, red: "s1", blue: "s3" }]);
  });

  it("has no bronze match with three people: only one semi-final is fought", () => {
    const { made, view } = play(layoutBracket(seeds(3)).slots, true, betterSeed);
    expect(view.bronze).toBeNull();
    expect(made.map((match) => `${match.red} v ${match.blue}`)).toEqual(["s2 v s3", "s1 v s2"]);
  });

  it("holds everyone back from a match that was confirmed with no winner", () => {
    const slots = layoutBracket(seeds(4)).slots;
    const results = new Map<string, CellResult>([
      [cellKey(4, 0), { winner: null, loser: null }],
      [cellKey(4, 1), { winner: "s2", loser: "s3" }],
    ]);
    const view = viewBracket(slots, results, true);
    expect(view.rounds[1][0]).toMatchObject({ a: null, b: "s2" });
    expect(view.bronze).toMatchObject({ a: null, b: "s3" });
    expect(matchesToMake(view, new Set([cellKey(4, 0), cellKey(4, 1)]))).toEqual([]);
    expect(bracketComplete(view)).toBe(false);
  });

  it("takes a fighter back out when the result that sent them on is set aside", () => {
    const slots = layoutBracket(seeds(4)).slots;
    const results = new Map<string, CellResult>([[cellKey(4, 0), { winner: "s1", loser: "s4" }]]);
    expect(viewBracket(slots, results, false).rounds[1][0].a).toBe("s1");
    results.delete(cellKey(4, 0));
    expect(viewBracket(slots, results, false).rounds[1][0].a).toBeNull();
  });

  it("knows which matches follow a match", () => {
    expect(followers(8, 3)).toEqual([cellKey(4, 1)]);
    expect(followers(8, 0)).toEqual([cellKey(4, 0)]);
    expect(followers(4, 1)).toEqual([cellKey(2, 0), BRONZE_KEY]);
    expect(followers(2, 0)).toEqual([]);
    expect(followers(4, 0, "bronze")).toEqual([]);
    expect(followers(16, 5)).toEqual([cellKey(8, 2)]);
  });
});

describe("final placings", () => {
  const seedOf = (count: number) => new Map(seeds(count).map((entrant) => [entrant.id, entrant.seed]));

  it("are not given until the last match is confirmed", () => {
    const slots = layoutBracket(seeds(4)).slots;
    expect(bracketPlacings(viewBracket(slots, new Map(), true), seedOf(4))).toBeNull();
    const results = new Map<string, CellResult>([
      [cellKey(4, 0), { winner: "s1", loser: "s4" }],
      [cellKey(4, 1), { winner: "s2", loser: "s3" }],
      [cellKey(2, 0), { winner: "s1", loser: "s2" }],
    ]);
    // The final is done but the bronze match is not.
    expect(bracketPlacings(viewBracket(slots, results, true), seedOf(4))).toBeNull();
    expect(bracketPlacings(viewBracket(slots, results, false), seedOf(4))).not.toBeNull();
  });

  it("give first, second, third and fourth with a bronze match", () => {
    const { view } = play(layoutBracket(seeds(8)).slots, true, betterSeed);
    expect(bracketPlacings(view, seedOf(8))).toEqual([
      { id: "s1", place: 1, shared: false },
      { id: "s2", place: 2, shared: false },
      { id: "s3", place: 3, shared: false },
      { id: "s4", place: 4, shared: false },
      { id: "s5", place: 5, shared: false },
      { id: "s6", place: 6, shared: false },
      { id: "s7", place: 7, shared: false },
      { id: "s8", place: 8, shared: false },
    ]);
  });

  it("give two thirds when there is no bronze match, and carry on from fifth", () => {
    const { view } = play(layoutBracket(seeds(8)).slots, false, betterSeed);
    expect(bracketPlacings(view, seedOf(8))?.map((item) => [item.id, item.place, item.shared])).toEqual([
      ["s1", 1, false],
      ["s2", 2, false],
      ["s3", 3, true],
      ["s4", 3, true],
      ["s5", 5, false],
      ["s6", 6, false],
      ["s7", 7, false],
      ["s8", 8, false],
    ]);
  });

  it("follow the results, not the seeding", () => {
    // The lower seed wins every match.
    const worse = (red: string, blue: string) => (betterSeed(red, blue) === red ? blue : red);
    const { view } = play(layoutBracket(seeds(4)).slots, true, worse);
    expect(bracketPlacings(view, seedOf(4))?.map((item) => item.id)).toEqual(["s4", "s3", "s2", "s1"]);
  });

  it("place everyone in the bracket exactly once, whatever happens", () => {
    for (let count = 2; count <= 33; count++) {
      for (const bronze of [false, true]) {
        const random = makeRandom(count * 31 + (bronze ? 7 : 0));
        const { view } = play(layoutBracket(seeds(count)).slots, bronze, (red, blue) => (random() < 0.5 ? red : blue));
        const placings = bracketPlacings(view, seedOf(count)) ?? [];
        expect(placings.map((item) => item.id).sort()).toEqual(seeds(count).map((entrant) => entrant.id).sort());
        const places = placings.map((item) => item.place);
        expect([...places].sort((a, b) => a - b)).toEqual(places);
        expect(places[0]).toBe(1);
        expect(places[1]).toBe(2);
        // A place is only ever repeated for two shared thirds.
        placings.forEach((item, index) => {
          if (index > 0 && item.place === placings[index - 1].place) expect(item.place).toBe(3);
          else expect(item.place).toBe(index + 1);
        });
      }
    }
  });

  it("gives the one beaten semi-finalist third when there are three people", () => {
    const { view } = play(layoutBracket(seeds(3)).slots, true, betterSeed);
    expect(bracketPlacings(view, seedOf(3))).toEqual([
      { id: "s1", place: 1, shared: false },
      { id: "s2", place: 2, shared: false },
      { id: "s3", place: 3, shared: false },
    ]);
  });

  it("carry on with the people who did not reach the bracket, in pool order", () => {
    const { view } = play(layoutBracket(seeds(4)).slots, true, betterSeed);
    const top = bracketPlacings(view, seedOf(4)) ?? [];
    const all = placeTheRest(top, [["p5"], ["p6", "p7"], ["p8"]]);
    expect(all.slice(4)).toEqual([
      { id: "p5", place: 5, shared: false },
      { id: "p6", place: 6, shared: true },
      { id: "p7", place: 6, shared: true },
      { id: "p8", place: 8, shared: false },
    ]);
  });

  it("come straight from the standings in a division with pools only", () => {
    const rows = [
      { id: "a", rank: 1, tied: false },
      { id: "b", rank: 2, tied: true },
      { id: "c", rank: 2, tied: true },
      { id: "d", rank: 4, tied: false },
    ];
    expect(standingsPlacings(rows)).toEqual([
      { id: "a", place: 1, shared: false },
      { id: "b", place: 2, shared: true },
      { id: "c", place: 2, shared: true },
      { id: "d", place: 4, shared: false },
    ]);
    expect(standingsGroups(rows)).toEqual([["a"], ["b", "c"], ["d"]]);
  });
});
