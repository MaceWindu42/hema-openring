import { describe, expect, it } from "vitest";
import { layoutBracket, staleMatches, type BracketEntrant, type CellResult } from "./bracket";
import {
  GRAND_FINAL_KEY,
  RESET_KEY,
  doubleCells,
  doubleFollowers,
  doubleMatchCount,
  doubleMatchesToMake,
  doublePlacings,
  dropOrder,
  losersMatchCount,
  losersRoundCount,
  partKey,
  partMatchName,
  partRoundHeading,
  viewDouble,
  type BracketPart,
} from "./double-elimination";
import { makeRandom } from "./random";

// People named by their seed: "s1" is the top seed.
const seeds = (count: number): BracketEntrant[] => Array.from({ length: count }, (_, index) => ({ id: `s${index + 1}`, seed: index + 1, poolNumber: null }));
const slotsFor = (count: number) => layoutBracket(seeds(count)).slots;
const seedNumber = (id: string) => Number(id.slice(1));
const betterSeed = (red: string, blue: string) => (seedNumber(red) < seedNumber(blue) ? red : blue);
const worseSeed = (red: string, blue: string) => (seedNumber(red) > seedNumber(blue) ? red : blue);

interface Made {
  key: string;
  part: BracketPart;
  round: number;
  red: string;
  blue: string;
  winner: string;
  loser: string;
}

// Plays a whole bracket, a wave at a time: every match that is due is made,
// checked, and then all of them are fought. "pick" chooses each winner.
function play(count: number, reset: boolean, pick: (red: string, blue: string, part: BracketPart) => string) {
  const slots = slotsFor(count);
  const results = new Map<string, CellResult>();
  const made: Made[] = [];
  let busyTwice = false;
  for (let turn = 0; turn < 500; turn++) {
    const wanted = doubleMatchesToMake(viewDouble(slots, results, { reset }), new Set(made.map((match) => match.key)));
    if (wanted.length === 0) break;
    // Nobody may be due in two matches at once, in either bracket.
    const due = wanted.flatMap((match) => [match.red, match.blue]);
    if (new Set(due).size !== due.length) busyTwice = true;
    for (const match of wanted) {
      const key = partKey(match.part, match.round, match.index);
      const winner = pick(match.red, match.blue, match.part);
      const loser = winner === match.red ? match.blue : match.red;
      made.push({ key, part: match.part, round: match.round, red: match.red, blue: match.blue, winner, loser });
      results.set(key, { winner, loser });
    }
  }
  return { slots, made, results, view: viewDouble(slots, results, { reset }), busyTwice };
}

describe("the shape of a double elimination bracket", () => {
  it("has 2 x (log2 N - 1) losers rounds, halving every other round", () => {
    expect([2, 4, 8, 16, 32].map(losersRoundCount)).toEqual([0, 2, 4, 6, 8]);
    expect([1, 2, 3, 4].map((round) => losersMatchCount(8, round))).toEqual([2, 2, 1, 1]);
    expect([1, 2, 3, 4, 5, 6].map((round) => losersMatchCount(16, round))).toEqual([4, 4, 2, 2, 1, 1]);
  });

  it("drops losers in reversed order, then with the halves swapped, in turn", () => {
    expect(dropOrder(2, 4)).toEqual([3, 2, 1, 0]);
    expect(dropOrder(4, 4)).toEqual([2, 3, 0, 1]);
    expect(dropOrder(6, 4)).toEqual([3, 2, 1, 0]);
    expect(dropOrder(4, 1)).toEqual([0]);
  });

  it("keys the winners bracket like a single elimination bracket", () => {
    expect(partKey("winners", 8, 2)).toBe("8:2");
    expect(partKey("losers", 3, 0)).toBe("losers:3:0");
    expect(GRAND_FINAL_KEY).toBe("grandFinal:1:0");
    expect(RESET_KEY).toBe("reset:1:0");
  });

  it("names every match and round", () => {
    expect(partMatchName("winners", 8, 4)).toBe("Winners quarter-final");
    expect(partMatchName("winners", 2, 4)).toBe("Winners final");
    expect(partMatchName("losers", 2, 4)).toBe("Losers round 2");
    expect(partMatchName("losers", 4, 4)).toBe("Losers final");
    expect(partMatchName("grandFinal", 1, 4)).toBe("Grand final");
    expect(partMatchName("reset", 1, 4)).toBe("Grand final, second match");
    expect(partRoundHeading("winners", 8, 4)).toBe("Winners quarter-finals");
    expect(partRoundHeading("winners", 16, 6)).toBe("Winners round of 16");
    expect(partRoundHeading("losers", 1, 4)).toBe("Losers round 1");
  });

  it("knows where each match's winner and loser go", () => {
    expect(doubleFollowers(8, "winners", 8, 0)).toEqual(["4:0", "losers:1:0"]);
    expect(doubleFollowers(8, "winners", 8, 3)).toEqual(["4:1", "losers:1:1"]);
    // The semi-final losers drop in reversed.
    expect(doubleFollowers(8, "winners", 4, 0)).toEqual(["2:0", "losers:2:1"]);
    expect(doubleFollowers(8, "winners", 4, 1)).toEqual(["2:0", "losers:2:0"]);
    expect(doubleFollowers(8, "winners", 2, 0)).toEqual([GRAND_FINAL_KEY, "losers:4:0"]);
    expect(doubleFollowers(8, "losers", 1, 1)).toEqual(["losers:2:1"]);
    expect(doubleFollowers(8, "losers", 2, 1)).toEqual(["losers:3:0"]);
    expect(doubleFollowers(8, "losers", 4, 0)).toEqual([GRAND_FINAL_KEY]);
    expect(doubleFollowers(8, "grandFinal", 1, 0)).toEqual([RESET_KEY]);
    expect(doubleFollowers(8, "reset", 1, 0)).toEqual([]);
    expect(doubleFollowers(2, "winners", 2, 0)).toEqual([GRAND_FINAL_KEY, GRAND_FINAL_KEY]);
  });
});

describe("a whole bracket, for every size from 2 to 17", () => {
  const strategies: [string, (red: string, blue: string, part: BracketPart) => string][] = [
    ["the better seed always wins", betterSeed],
    ["the worse seed always wins", worseSeed],
    ["the losers bracket champion wins the grand final", (red, blue, part) => (part === "grandFinal" ? blue : betterSeed(red, blue))],
    ...[1, 2, 3].map((seed): [string, (red: string, blue: string) => string] => {
      const random = makeRandom(seed * 7919);
      return [`random winners, draw ${seed}`, (red, blue) => (random() < 0.5 ? red : blue)];
    }),
  ];

  for (let count = 2; count <= 17; count++) {
    for (const reset of [true, false]) {
      for (const [name, pick] of strategies) {
        it(`${count} people, reset ${reset ? "on" : "off"}: ${name}`, () => {
          const { made, view, busyTwice } = play(count, reset, pick);
          const everyone = seeds(count).map((entrant) => entrant.id);

          // Exactly one champion, and the bracket is decided.
          expect(view.champion).not.toBeNull();
          expect(everyone).toContain(view.champion);

          // Nobody loses more than twice, and everyone but the champion is
          // out: twice beaten, or the runner-up beaten once in a grand final
          // that decided it.
          const losses = new Map(everyone.map((id) => [id, 0]));
          for (const match of made) losses.set(match.loser, (losses.get(match.loser) ?? 0) + 1);
          for (const id of everyone) {
            const lost = losses.get(id) ?? 0;
            expect(lost).toBeLessThanOrEqual(2);
            if (id === view.champion) expect(lost).toBeLessThanOrEqual(1);
            else if (id === view.runnerUp) expect(lost).toBeGreaterThanOrEqual(1);
            else expect(lost).toBe(2);
          }

          // Nobody was due in two matches at once.
          expect(busyTwice).toBe(false);
          // No match was made twice, and nobody fought themselves.
          expect(new Set(made.map((match) => match.key)).size).toBe(made.length);
          for (const match of made) expect(match.red).not.toBe(match.blue);

          // The number of matches: 2 x (people - 1), and one more when the
          // reset was fought.
          const resetFought = made.some((match) => match.part === "reset");
          const gfWonByLosersChampion = made.find((match) => match.part === "grandFinal")?.winner === view.grandFinal.b;
          expect(made.length).toBe(doubleMatchCount(count) + (resetFought ? 1 : 0));
          if (!reset) expect(resetFought).toBe(false);
          if (reset) expect(resetFought).toBe(gfWonByLosersChampion);

          // The placings name everyone once, 1 to N, with no place shared.
          const placings = doublePlacings(view, new Map(everyone.map((id) => [id, seedNumber(id)])));
          expect(placings).not.toBeNull();
          expect(placings?.map((item) => item.id).sort()).toEqual([...everyone].sort());
          expect(placings?.map((item) => item.place)).toEqual(everyone.map((_, index) => index + 1));
          expect(placings?.[0].id).toBe(view.champion);
          // Third is the loser of the losers final, when there is one.
          const losersFinal = made.find((match) => match.part === "losers" && match.round === losersRoundCount(view.size));
          if (losersFinal && count >= 3) expect(placings?.[2].id).toBe(losersFinal.loser);
        });
      }
    }
  }
});

describe("the details", () => {
  it("never pairs a fighter with the person who sent them to the losers bracket straight away, in a bracket of 8", () => {
    const { made } = play(8, true, betterSeed);
    const metIn = (part: BracketPart, round: number) => made.filter((match) => match.part === part && match.round === round);
    const pairKey = (a: string, b: string) => [a, b].sort().join("-");
    const firstRound = new Set(metIn("winners", 8).map((match) => pairKey(match.red, match.blue)));
    const semis = new Set(metIn("winners", 4).map((match) => pairKey(match.red, match.blue)));
    for (const match of metIn("losers", 2)) {
      expect(firstRound.has(pairKey(match.red, match.blue))).toBe(false);
      expect(semis.has(pairKey(match.red, match.blue))).toBe(false);
    }
  });

  it("runs a bracket of 8 in the usual order, with the semi-final losers crossing over", () => {
    const { made } = play(8, true, betterSeed);
    expect(made.map((match) => `${match.key} ${match.red} ${match.blue}`)).toEqual([
      "8:0 s1 s8",
      "8:1 s4 s5",
      "8:2 s2 s7",
      "8:3 s3 s6",
      "losers:1:0 s8 s5",
      "losers:1:1 s7 s6",
      "4:0 s1 s4",
      "4:1 s2 s3",
      // The loser of the lower semi-final meets the winner from the top.
      "losers:2:0 s5 s3",
      "losers:2:1 s6 s4",
      "2:0 s1 s2",
      "losers:3:0 s3 s4",
      "losers:4:0 s3 s2",
      "grandFinal:1:0 s1 s2",
    ]);
  });

  it("gives three people a bye in each bracket and still finds a champion", () => {
    const { made, view } = play(3, true, betterSeed);
    expect(view.winners[0][0]).toMatchObject({ bye: true, through: "s1" });
    expect(view.losers[0][0]).toMatchObject({ bye: true, empty: false, through: "s3" });
    expect(made.map((match) => match.key)).toEqual(["4:1", "2:0", "losers:2:0", GRAND_FINAL_KEY]);
    expect(view.champion).toBe("s1");
  });

  it("leaves an empty place empty when both its feeders were byes", () => {
    const view = viewDouble(slotsFor(5), new Map(), { reset: true });
    // s1, s2 and s3 have byes, so losers round 1's second place has nobody.
    expect(view.losers[0][1]).toMatchObject({ bye: true, empty: true, a: null, b: null });
  });

  it("has two fighters play a grand final and maybe a second one, with two people", () => {
    const won = play(2, true, (red, blue, part) => (part === "winners" ? red : blue));
    expect(won.made.map((match) => match.key)).toEqual(["2:0", GRAND_FINAL_KEY, RESET_KEY]);
    expect(won.view.champion).toBe("s2");
  });

  it("decides the champion at the grand final when the reset is off", () => {
    const { made, view } = play(4, false, (red, blue, part) => (part === "grandFinal" ? blue : betterSeed(red, blue)));
    expect(made.some((match) => match.part === "reset")).toBe(false);
    expect(view.reset).toBeNull();
    expect(view.champion).toBe(view.grandFinal.b);
    expect(view.runnerUp).toBe(view.grandFinal.a);
  });

  it("shows the second grand final as maybe needed until the grand final is decided, then only if it is", () => {
    const slots = slotsFor(4);
    const results = new Map<string, CellResult>([
      ["4:0", { winner: "s1", loser: "s4" }],
      ["4:1", { winner: "s2", loser: "s3" }],
      ["2:0", { winner: "s1", loser: "s2" }],
      ["losers:1:0", { winner: "s3", loser: "s4" }],
      ["losers:2:0", { winner: "s2", loser: "s3" }],
    ]);
    const before = viewDouble(slots, results, { reset: true });
    expect(before.reset).toMatchObject({ a: null, b: null, bye: false });
    expect(doubleMatchesToMake(before, new Set()).map((match) => match.part)).not.toContain("reset");

    results.set(GRAND_FINAL_KEY, { winner: "s1", loser: "s2" });
    expect(viewDouble(slots, results, { reset: true }).reset).toBeNull();

    results.set(GRAND_FINAL_KEY, { winner: "s2", loser: "s1" });
    const after = viewDouble(slots, results, { reset: true });
    expect(after.reset).toMatchObject({ a: "s1", b: "s2" });
    expect(after.champion).toBeNull();
    results.set(RESET_KEY, { winner: "s2", loser: "s1" });
    expect(viewDouble(slots, results, { reset: true }).champion).toBe("s2");
  });

  it("lets nobody move on from a match confirmed with no winner", () => {
    const slots = slotsFor(3);
    const results = new Map<string, CellResult>([["4:1", { winner: null, loser: null }]]);
    const view = viewDouble(slots, results, { reset: true });
    expect(view.winners[1][0]).toMatchObject({ a: "s1", b: null });
    // The loser of that match would have a bye in losers round 1.
    expect(view.losers[0][0]).toMatchObject({ a: null, b: null, bye: true, empty: false, through: null });
    expect(doubleMatchesToMake(view, new Set(["4:1"]))).toEqual([]);
  });

  it("ignores a stored result between people who are no longer in the place", () => {
    const slots = slotsFor(4);
    const results = new Map<string, CellResult>([["2:0", { winner: "s3", loser: "s1" }]]);
    expect(viewDouble(slots, results, { reset: true }).winners[1][0].result).toBeNull();
  });

  it("lists every place, winners and losers rounds in the order they can be fought", () => {
    const view = viewDouble(slotsFor(16), new Map(), { reset: true });
    const order = doubleCells(view).map(({ cell }) => `${cell.part} ${cell.roundOf}`);
    const rounds = [...new Set(order)];
    expect(rounds).toEqual([
      "winners 16",
      "losers 1",
      "winners 8",
      "losers 2",
      "losers 3",
      "winners 4",
      "losers 4",
      "losers 5",
      "winners 2",
      "losers 6",
      "grandFinal 1",
      "reset 1",
    ]);
  });
});

describe("taking a result back", () => {
  // Plays a bracket of 8 to the end, then works out which made matches are
  // out of step once one result is taken back.
  function takeBack(key: string, reset = true, pick = (red: string, blue: string, part: BracketPart) => (part === "grandFinal" ? blue : betterSeed(red, blue))) {
    const { made, results, slots } = play(8, reset, pick);
    const without = new Map(results);
    without.delete(key);
    return staleMatches(doubleCells(viewDouble(slots, without, { reset })), made);
  }

  // Every match that rests on the result is out of step. In a real event
  // the desk refuses the reopen when one of them has started, so in
  // practice it is only ever the next match or two.
  it("takes off everything that rests on a reopened losers match, and nothing else", () => {
    expect(takeBack("losers:2:1")).toEqual(["losers:3:0", "losers:4:0", GRAND_FINAL_KEY, RESET_KEY]);
  });

  it("takes off both the winner's next match and the loser's drop-in match of a winners match", () => {
    const stale = takeBack("4:0");
    expect(stale).toContain("2:0");
    expect(stale).toContain("losers:2:1");
    // The other drop-in match does not rest on it.
    expect(stale).not.toContain("losers:2:0");
    expect(stale).not.toContain("4:1");
  });

  it("takes off the second grand final when the grand final is reopened", () => {
    expect(takeBack(GRAND_FINAL_KEY)).toEqual([RESET_KEY]);
  });

  it("takes off the grand final when the losers final is reopened", () => {
    expect(takeBack("losers:4:0")).toEqual([GRAND_FINAL_KEY, RESET_KEY]);
  });

  it("follows a fighter through a bye: the match after the bye is taken off", () => {
    const { made, results, slots } = play(5, true, betterSeed);
    // 5 people: the only first-round match is s4 against s5. Its loser has
    // a bye in losers round 1 and fights next in losers round 2.
    const without = new Map(results);
    without.delete("8:1");
    const stale = staleMatches(doubleCells(viewDouble(slots, without, { reset: true })), made);
    expect(stale).toContain("4:0");
    expect(stale).toContain("losers:2:0");
  });
});
