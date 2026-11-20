import { describe, expect, it } from "vitest";
import { computeMatchState, type LogEntry } from "../scoring/score";
import { DEFAULT_RULESET } from "../scoring/bundled";
import { exchangeTally } from "./match-facts";
import { makeRandom, shuffled } from "./random";
import { describeRanking, type CriterionId, type RankingRules } from "./ranking";
import { criterionValue, formatValue, ordinal, rankFighters, tallyStats, tiedGroups, type MatchFacts } from "./standings";

let counter = 0;

// A confirmed result, written as "red beat blue 5 to 2".
function result(red: string, blue: string, redScore: number, blueScore: number, extra: Partial<MatchFacts> = {}): MatchFacts {
  return {
    id: `m${++counter}`,
    red,
    blue,
    winner: redScore > blueScore ? "red" : blueScore > redScore ? "blue" : "draw",
    forfeit: false,
    score: { red: redScore, blue: blueScore },
    doubles: 0,
    clean: { red: 0, blue: 0 },
    dirty: 0,
    tieBreak: false,
    ...extra,
  };
}

const recipe = (criteria: CriterionId[], extra: Partial<RankingRules> = {}): RankingRules => ({
  criteria,
  matchPoints: { win: 3, draw: 1, loss: 0 },
  average: false,
  lastResort: "lots",
  ...extra,
});

const order = (rows: { id: string }[]) => rows.map((row) => row.id);

describe("adding up a pool", () => {
  it("counts wins, losses, draws and points for each person", () => {
    const matches = [result("a", "b", 5, 2), result("c", "a", 3, 3), result("b", "c", 1, 4)];
    const stats = tallyStats(["a", "b", "c"], matches);
    expect(stats.get("a")).toMatchObject({ fought: 2, wins: 1, losses: 0, draws: 1, pointsFor: 8, pointsAgainst: 5 });
    expect(stats.get("b")).toMatchObject({ fought: 2, wins: 0, losses: 2, draws: 0, pointsFor: 3, pointsAgainst: 9 });
    expect(stats.get("c")).toMatchObject({ fought: 2, wins: 1, losses: 0, draws: 1, pointsFor: 7, pointsAgainst: 4 });
  });

  it("counts a forfeit as a win and a loss with no points", () => {
    // A forfeit is always recorded 0 to 0, but even if points were there
    // they must not count.
    const matches = [result("a", "b", 4, 0, { winner: "red", forfeit: true, doubles: 2, clean: { red: 3, blue: 0 }, dirty: 1 })];
    const stats = tallyStats(["a", "b"], matches);
    expect(stats.get("a")).toEqual({ fought: 1, wins: 1, losses: 0, draws: 0, pointsFor: 0, pointsAgainst: 0, doubles: 0, clean: 0, dirty: 0 });
    expect(stats.get("b")).toEqual({ fought: 1, wins: 0, losses: 1, draws: 0, pointsFor: 0, pointsAgainst: 0, doubles: 0, clean: 0, dirty: 0 });
  });

  it("counts a match stopped by injury as its recorded winner decides, with the points as they stood", () => {
    // Blue was ahead 4 to 2 but the referee gave the match to red.
    const stats = tallyStats(["a", "b"], [result("a", "b", 2, 4, { winner: "red" })]);
    expect(stats.get("a")).toMatchObject({ wins: 1, losses: 0, pointsFor: 2, pointsAgainst: 4 });
    expect(stats.get("b")).toMatchObject({ wins: 0, losses: 1, pointsFor: 4, pointsAgainst: 2 });
  });

  it("counts a match both fighters lost as a loss for each", () => {
    const stats = tallyStats(["a", "b"], [result("a", "b", 2, 2, { winner: "doubleLoss", doubles: 3, dirty: 3 })]);
    expect(stats.get("a")).toMatchObject({ wins: 0, losses: 1, draws: 0, doubles: 3, dirty: 3 });
    expect(stats.get("b")).toMatchObject({ wins: 0, losses: 1, draws: 0, doubles: 3, dirty: 3 });
  });

  it("leaves tie-break matches and strangers out of the totals", () => {
    const matches = [result("a", "b", 5, 2), result("a", "b", 0, 3, { tieBreak: true }), result("a", "zed", 1, 7)];
    const stats = tallyStats(["a", "b"], matches);
    expect(stats.get("a")).toMatchObject({ fought: 2, wins: 1, losses: 1, pointsFor: 6 });
    expect(stats.get("b")).toMatchObject({ fought: 1, wins: 0, losses: 1 });
    expect(stats.has("zed")).toBe(false);
  });

  it("gives clean and dirty exchanges to the right people", () => {
    const matches = [result("a", "b", 6, 1, { clean: { red: 2, blue: 1 }, dirty: 2, doubles: 1 })];
    const stats = tallyStats(["a", "b"], matches);
    expect(stats.get("a")).toMatchObject({ clean: 2, dirty: 2, doubles: 1 });
    expect(stats.get("b")).toMatchObject({ clean: 1, dirty: 2, doubles: 1 });
    expect(criterionValue("cleanMinusDirty", stats.get("a")!, recipe([]))).toBe(0);
    expect(criterionValue("cleanMinusDirty", stats.get("b")!, recipe([]))).toBe(-1);
  });
});

describe("clean and dirty exchanges from a match record", () => {
  let n = 0;
  const entry = (kind: string, extra: object = {}): LogEntry => ({ id: `e${++n}`, kind, clockMs: 0, ...extra }) as LogEntry;

  it("counts a hit with no afterblow as clean for the hitter, and afterblows and doubles as dirty", () => {
    const undone = entry("hit", { side: "blue", categoryId: "high" });
    const entries = [
      entry("clock_start"),
      entry("hit", { side: "red", categoryId: "high" }),
      entry("hit", { side: "red", categoryId: "low" }),
      entry("hit", { side: "blue", categoryId: "high", afterblow: { categoryId: "low" } }),
      entry("double", { higher: "equal" }),
      entry("double", { higher: "red" }),
      entry("ring_out", { side: "blue" }),
      entry("penalty", { side: "red", typeId: "penalty" }),
      entry("no_exchange"),
      undone,
      entry("undo", { undoesId: undone.id }),
    ];
    const state = computeMatchState(DEFAULT_RULESET, entries);
    expect(exchangeTally(state.log)).toEqual({ doubles: 2, clean: { red: 2, blue: 0 }, dirty: 3 });
    expect(state.doubles).toBe(2);
  });

  it("is all zeros for a match with nothing scored", () => {
    expect(exchangeTally(computeMatchState(DEFAULT_RULESET, []).log)).toEqual({ doubles: 0, clean: { red: 0, blue: 0 }, dirty: 0 });
  });
});

describe("each thing a pool can be ranked by", () => {
  const stats = { fought: 4, wins: 2, losses: 1, draws: 1, pointsFor: 14, pointsAgainst: 9, doubles: 3, clean: 5, dirty: 4 };
  const rules = recipe([], { matchPoints: { win: 9, draw: 6, loss: 3 } });

  it("gives the right number", () => {
    expect(criterionValue("wins", stats, rules)).toBe(2);
    expect(criterionValue("winsMinusLosses", stats, rules)).toBe(1);
    expect(criterionValue("matchPoints", stats, rules)).toBe(2 * 9 + 6 + 3);
    expect(criterionValue("pointsScored", stats, rules)).toBe(14);
    expect(criterionValue("pointsAgainst", stats, rules)).toBe(9);
    expect(criterionValue("pointsDifference", stats, rules)).toBe(5);
    expect(criterionValue("fewestDoubles", stats, rules)).toBe(3);
    expect(criterionValue("cleanMinusDirty", stats, rules)).toBe(1);
    expect(criterionValue("headToHead", stats, rules)).toBeNull();
  });

  it("divides by matches fought when averaging is on", () => {
    const averaged = { ...rules, average: true };
    expect(criterionValue("wins", stats, averaged)).toBe(0.5);
    expect(criterionValue("pointsDifference", stats, averaged)).toBe(1.25);
    expect(criterionValue("wins", { ...stats, fought: 0, wins: 0 }, averaged)).toBe(0);
  });
});

describe("ranking a pool", () => {
  it("puts the fighter with more wins first", () => {
    const matches = [result("a", "b", 5, 2), result("a", "c", 5, 1), result("b", "c", 4, 3)];
    const rows = rankFighters(["c", "b", "a"], matches, recipe(["wins"]));
    expect(order(rows)).toEqual(["a", "b", "c"]);
    expect(rows.map((row) => [row.rank, row.tied, row.separatedBy])).toEqual([
      [1, false, null],
      [2, false, "wins"],
      [3, false, "wins"],
    ]);
    expect(rows[0].values).toEqual([2]);
  });

  it("uses the next thing in the recipe only for people the first leaves level", () => {
    // a and b both have one win. c has none. b has the better points difference.
    const matches = [result("a", "c", 3, 2), result("b", "c", 7, 0), result("a", "b", 2, 2)];
    const rows = rankFighters(["a", "b", "c"], matches, recipe(["wins", "pointsDifference"]));
    expect(order(rows)).toEqual(["b", "a", "c"]);
    expect(rows.map((row) => row.separatedBy)).toEqual([null, "pointsDifference", "wins"]);
    expect(rows[0].values).toEqual([1, 7]);
  });

  it("ranks by wins minus losses, so a draw beats a loss", () => {
    const matches = [result("a", "b", 3, 3), result("a", "c", 4, 1), result("b", "c", 0, 2), result("a", "d", 5, 0), result("b", "d", 5, 0), result("c", "d", 5, 0)];
    const rows = rankFighters(["a", "b", "c", "d"], matches, recipe(["winsMinusLosses"]));
    // a: 2 wins, 0 losses (+2). c: 2 wins, 1 loss (+1). b: 1 win, 1 loss (0). d: -3.
    expect(rows.map((row) => [row.id, row.values[0]])).toEqual([
      ["a", 2],
      ["c", 1],
      ["b", 0],
      ["d", -3],
    ]);
  });

  it("ranks by match points with the values the rule set gives", () => {
    // 9 for a win, 6 for a draw, 3 for a loss: two draws (12) equal a win and a loss (12).
    const matches = [result("a", "b", 2, 2), result("a", "c", 1, 1), result("b", "c", 4, 0)];
    const rules = recipe(["matchPoints", "pointsScored"], { matchPoints: { win: 9, draw: 6, loss: 3 } });
    const rows = rankFighters(["a", "b", "c"], matches, rules);
    expect(rows.map((row) => [row.id, row.values[0]])).toEqual([
      ["b", 15],
      ["a", 12],
      ["c", 9],
    ]);
  });

  it("puts fewer points against, and fewer doubles, higher", () => {
    const matches = [result("a", "b", 3, 3, { doubles: 2 }), result("c", "d", 1, 1, { doubles: 0 })];
    expect(order(rankFighters(["a", "b", "c", "d"], matches, recipe(["pointsAgainst", "fewestDoubles"]))).slice(0, 2).sort()).toEqual(["c", "d"]);
    expect(order(rankFighters(["a", "c"], matches, recipe(["fewestDoubles"])))).toEqual(["c", "a"]);
    expect(order(rankFighters(["a", "c"], matches, recipe(["pointsAgainst"])))).toEqual(["c", "a"]);
  });

  it("ranks by clean exchanges minus dirty ones", () => {
    const matches = [result("a", "b", 4, 4, { clean: { red: 1, blue: 3 }, dirty: 1 })];
    const rows = rankFighters(["a", "b"], matches, recipe(["wins", "cleanMinusDirty"]));
    expect(rows.map((row) => [row.id, row.values[1], row.separatedBy])).toEqual([
      ["b", 2, null],
      ["a", 0, "cleanMinusDirty"],
    ]);
  });

  it("settles two level fighters by the match between them", () => {
    // a and b both win two. b beat a.
    const matches = [result("b", "a", 4, 3), result("a", "c", 5, 0), result("a", "d", 5, 0), result("b", "c", 5, 0), result("d", "b", 3, 1), result("c", "d", 2, 1)];
    const rows = rankFighters(["a", "b", "c", "d"], matches, recipe(["wins", "headToHead"]));
    expect(order(rows).slice(0, 2)).toEqual(["b", "a"]);
    expect(rows[1].separatedBy).toBe("headToHead");
    expect(rows[1].values).toEqual([2, null]);
  });

  it("settles three level fighters by the matches among the three only", () => {
    // a, b and c each have two wins. Among themselves: a beat b and c, b beat c.
    const matches = [
      result("a", "b", 3, 1),
      result("a", "c", 3, 1),
      result("b", "c", 3, 1),
      result("d", "a", 3, 1),
      result("b", "d", 3, 1),
      result("c", "d", 3, 1),
      result("c", "e", 3, 1),
      result("d", "e", 3, 1),
      result("e", "a", 3, 1),
      result("b", "e", 1, 3),
    ];
    const rows = rankFighters(["a", "b", "c", "d", "e"], matches, recipe(["wins", "headToHead"]));
    expect(rows.filter((row) => row.values[0] === 2).map((row) => row.id)).toEqual(expect.arrayContaining(["a", "b", "c"]));
    const three = order(rows).filter((id) => ["a", "b", "c"].includes(id));
    expect(three).toEqual(["a", "b", "c"]);
  });

  it("leaves a circle of three level when head to head cannot split them", () => {
    // a beat b, b beat c, c beat a, all by the same score.
    const matches = [result("a", "b", 3, 1), result("b", "c", 3, 1), result("c", "a", 3, 1)];
    const rows = rankFighters(["a", "b", "c"], matches, recipe(["wins", "headToHead", "pointsDifference"]));
    expect(rows.map((row) => [row.rank, row.tied, row.separatedBy])).toEqual([
      [1, true, null],
      [1, true, null],
      [1, true, null],
    ]);
    expect(tiedGroups(rows)).toEqual([["a", "b", "c"]]);
  });

  it("carries on down the recipe after head to head", () => {
    // The same circle, but c won by more.
    const matches = [result("a", "b", 3, 1), result("b", "c", 3, 1), result("c", "a", 6, 1)];
    const rows = rankFighters(["a", "b", "c"], matches, recipe(["wins", "headToHead", "pointsDifference"]));
    expect(order(rows)).toEqual(["c", "b", "a"]);
    expect(rows.map((row) => row.separatedBy)).toEqual([null, "pointsDifference", "pointsDifference"]);
  });

  it("does not use head to head between people who have not met", () => {
    // Two pools ranked together: a and c are level and never fought.
    const matches = [result("a", "b", 3, 1), result("c", "d", 3, 1)];
    const rows = rankFighters(["a", "b", "c", "d"], matches, recipe(["wins", "headToHead"]));
    expect(rows.map((row) => [row.id, row.rank, row.tied])).toEqual([
      ["a", 1, true],
      ["c", 1, true],
      ["b", 3, true],
      ["d", 3, true],
    ]);
  });

  it("shows people who are level on everything as sharing a place, and never picks between them", () => {
    const matches = [result("a", "b", 2, 2), result("c", "a", 0, 5), result("c", "b", 0, 5)];
    const rows = rankFighters(["b", "a", "c"], matches, recipe(["wins", "pointsDifference", "headToHead"]));
    expect(rows.map((row) => [row.id, row.rank, row.tied, row.separatedBy])).toEqual([
      ["a", 1, true, null],
      ["b", 1, true, null],
      ["c", 3, false, "wins"],
    ]);
  });

  it("averages by matches fought, so a bigger pool does not win on numbers alone", () => {
    // p won 3 of 4. q won 2 of 2.
    const matches = [result("p", "x1", 3, 0), result("p", "x2", 3, 0), result("p", "x3", 3, 0), result("x4", "p", 3, 0), result("q", "y1", 3, 0), result("q", "y2", 3, 0)];
    expect(order(rankFighters(["p", "q"], matches, recipe(["wins"])))).toEqual(["p", "q"]);
    const averaged = rankFighters(["p", "q"], matches, recipe(["wins"], { average: true }));
    expect(order(averaged)).toEqual(["q", "p"]);
    expect(averaged.map((row) => row.values[0])).toEqual([1, 0.75]);
  });

  it("treats averages that are the same fraction as level", () => {
    // 1 of 3 and 2 of 6 are both a third.
    const matches = [
      result("p", "x", 3, 0),
      result("x", "p", 3, 0),
      result("y", "p", 3, 0),
      ...[1, 2].map(() => result("q", "x", 3, 0)),
      ...[1, 2, 3, 4].map(() => result("y", "q", 3, 0)),
    ];
    const rows = rankFighters(["p", "q"], matches, recipe(["wins"], { average: true }));
    expect(rows.map((row) => row.tied)).toEqual([true, true]);
  });

  it("ranks someone with no matches yet without falling over", () => {
    const rows = rankFighters(["a", "b"], [], recipe(["wins", "pointsDifference"], { average: true }));
    expect(rows.map((row) => [row.rank, row.tied, row.stats.fought])).toEqual([
      [1, true, 0],
      [1, true, 0],
    ]);
  });

  it("lists each person once even if they are handed over twice", () => {
    expect(rankFighters(["a", "a", "b"], [result("a", "b", 3, 1)], recipe(["wins"]))).toHaveLength(2);
  });
});

describe("the last resort", () => {
  // a and b are level on everything.
  const level = [result("a", "b", 2, 2), result("a", "c", 5, 0), result("b", "c", 5, 0)];
  const rules = recipe(["wins", "pointsDifference", "headToHead"]);

  it("settles a tie by a tie-break match, and says so", () => {
    const rows = rankFighters(["a", "b", "c"], [...level, result("b", "a", 3, 1, { tieBreak: true })], rules);
    expect(rows.map((row) => [row.id, row.rank, row.tied, row.separatedBy])).toEqual([
      ["b", 1, false, null],
      ["a", 2, false, "tieBreakMatch"],
      ["c", 3, false, "wins"],
    ]);
    // The tie-break match changed nobody's totals.
    expect(rows[0].stats).toMatchObject({ fought: 2, wins: 1, pointsFor: 7 });
  });

  it("ignores a tie-break match between people who are not level", () => {
    const rows = rankFighters(["a", "b", "c"], [...level, result("c", "a", 9, 0, { tieBreak: true })], rules);
    expect(order(rows)).toEqual(["a", "b", "c"]);
    expect(rows[0].tied).toBe(true);
  });

  it("settles a tie by lots when everyone in it has drawn, and says so", () => {
    const rows = rankFighters(["a", "b", "c"], level, rules, new Map([["a", 880], ["b", 12]]));
    expect(rows.map((row) => [row.id, row.rank, row.tied, row.separatedBy])).toEqual([
      ["b", 1, false, null],
      ["a", 2, false, "lots"],
      ["c", 3, false, "wins"],
    ]);
  });

  it("does not use lots when only some of the people have drawn", () => {
    const rows = rankFighters(["a", "b", "c"], level, rules, new Map([["a", 880]]));
    expect(rows.slice(0, 2).map((row) => row.tied)).toEqual([true, true]);
  });

  it("never lets lots outrank a real result", () => {
    const rows = rankFighters(["a", "b", "c"], level, rules, new Map([["c", 1], ["a", 2], ["b", 3]]));
    expect(order(rows)).toEqual(["a", "b", "c"]);
  });

  it("uses a tie-break match before lots", () => {
    const rows = rankFighters(["a", "b", "c"], [...level, result("a", "b", 3, 1, { tieBreak: true })], rules, new Map([["a", 9], ["b", 1]]));
    expect(order(rows)).toEqual(["a", "b", "c"]);
    expect(rows[1].separatedBy).toBe("tieBreakMatch");
  });

  it("falls back to lots among three when their tie-break matches go round in a circle", () => {
    const three = [result("a", "b", 3, 1), result("b", "c", 3, 1), result("c", "a", 3, 1)];
    const again = three.map((match) => ({ ...match, id: `${match.id}-again`, tieBreak: true }));
    const stillLevel = rankFighters(["a", "b", "c"], [...three, ...again], recipe(["wins", "headToHead"]));
    expect(tiedGroups(stillLevel)).toEqual([["a", "b", "c"]]);
    const drawn = rankFighters(["a", "b", "c"], [...three, ...again], recipe(["wins", "headToHead"]), new Map([["a", 3], ["b", 1], ["c", 2]]));
    expect(order(drawn)).toEqual(["b", "c", "a"]);
  });
});

describe("standings are a total order", () => {
  const ALL: CriterionId[] = ["wins", "winsMinusLosses", "matchPoints", "pointsScored", "pointsAgainst", "pointsDifference", "fewestDoubles", "cleanMinusDirty", "headToHead"];

  // A random pool with random results and a random recipe.
  function randomCase(seed: number) {
    const random = makeRandom(seed);
    const size = 2 + Math.floor(random() * 7);
    const ids = Array.from({ length: size }, (_, index) => `f${index}`);
    const matches: MatchFacts[] = [];
    for (let a = 0; a < size; a++) {
      for (let b = a + 1; b < size; b++) {
        if (random() < 0.15) continue;
        const roll = random();
        const redScore = Math.floor(random() * 4);
        const blueScore = Math.floor(random() * 4);
        matches.push({
          id: `s${seed}-${a}-${b}`,
          red: ids[a],
          blue: ids[b],
          winner: roll < 0.05 ? "doubleLoss" : redScore > blueScore ? "red" : blueScore > redScore ? "blue" : "draw",
          forfeit: random() < 0.05,
          score: { red: redScore, blue: blueScore },
          doubles: Math.floor(random() * 2),
          clean: { red: Math.floor(random() * 3), blue: Math.floor(random() * 3) },
          dirty: Math.floor(random() * 2),
          tieBreak: random() < 0.05,
        });
      }
    }
    const criteria = shuffled(ALL, random).slice(0, 1 + Math.floor(random() * 4));
    const rules = recipe(criteria, { average: random() < 0.3, matchPoints: { win: 3, draw: 1, loss: 0 } });
    const lots = new Map(ids.filter(() => random() < 0.5).map((id) => [id, Math.floor(random() * 1000)]));
    return { ids, matches, rules, lots, random };
  }

  it("lists everyone exactly once, with places that never go backwards", () => {
    for (let seed = 1; seed <= 400; seed++) {
      const { ids, matches, rules, lots } = randomCase(seed);
      const rows = rankFighters(ids, matches, rules, lots);
      expect(order(rows).sort()).toEqual([...ids].sort());
      rows.forEach((row, index) => {
        expect(row.rank).toBeGreaterThanOrEqual(1);
        if (index === 0) {
          expect(row.rank).toBe(1);
          expect(row.separatedBy).toBeNull();
          return;
        }
        const above = rows[index - 1];
        if (row.separatedBy === null) {
          // Level with the person above: the same place, and both marked.
          expect(row.rank).toBe(above.rank);
          expect(row.tied && above.tied).toBe(true);
        } else {
          expect(row.rank).toBe(index + 1);
        }
        expect(row.rank).toBeGreaterThanOrEqual(above.rank);
      });
    }
  });

  it("gives the same table whatever order the people and results are handed over in", () => {
    for (let seed = 1; seed <= 400; seed++) {
      const { ids, matches, rules, lots, random } = randomCase(seed);
      const first = rankFighters(ids, matches, rules, lots);
      const again = rankFighters(shuffled(ids, random), shuffled(matches, random), rules, lots);
      expect(again, `seed ${seed}`).toEqual(first);
    }
  });

  it("never places someone above a person who beats them on the first thing in the recipe", () => {
    for (let seed = 1; seed <= 400; seed++) {
      const { ids, matches, rules, lots } = randomCase(seed);
      if (rules.criteria[0] === "headToHead") continue;
      const rows = rankFighters(ids, matches, rules, lots);
      const lowerIsBetter = rules.criteria[0] === "pointsAgainst" || rules.criteria[0] === "fewestDoubles";
      for (let index = 1; index < rows.length; index++) {
        const above = rows[index - 1].values[0] as number;
        const below = rows[index].values[0] as number;
        if (lowerIsBetter) expect(above).toBeLessThanOrEqual(below + 1e-9);
        else expect(above).toBeGreaterThanOrEqual(below - 1e-9);
      }
    }
  });

  it("separates everyone once everyone has drawn a different lot", () => {
    for (let seed = 1; seed <= 200; seed++) {
      const { ids, matches, rules } = randomCase(seed);
      const lots = new Map(ids.map((id, index) => [id, (index * 7919 + seed) % 10007]));
      const rows = rankFighters(ids, matches, rules, lots);
      expect(rows.every((row) => !row.tied)).toBe(true);
      expect(rows.map((row) => row.rank)).toEqual(ids.map((_, index) => index + 1));
    }
  });
});

describe("words and numbers for a table", () => {
  it("writes whole numbers plainly and averages to two places", () => {
    expect([3, -2, 0.5, 1 / 3, null].map(formatValue)).toEqual(["3", "-2", "0.50", "0.33", ""]);
  });

  it("writes places as 1st, 2nd, 3rd", () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 101, 111].map(ordinal)).toEqual(["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd", "23rd", "101st", "111th"]);
  });

  it("writes the ranking recipe as a sentence", () => {
    expect(describeRanking(recipe(["winsMinusLosses", "cleanMinusDirty"]))).toBe(
      "Ranked by wins minus losses, then clean exchanges minus dirty ones. If still level: drawing lots.",
    );
    expect(describeRanking(recipe(["matchPoints", "headToHead"], { matchPoints: { win: 9, draw: 6, loss: 3 }, average: true, lastResort: "tieBreakMatch" }))).toBe(
      "Ranked by match points (9 for a win, 6 for a draw, 3 for a loss), then head to head. Every total is divided by the number of matches fought. If still level: a tie-break match.",
    );
  });
});
