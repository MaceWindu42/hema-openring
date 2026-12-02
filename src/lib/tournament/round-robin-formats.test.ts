// The two formats with no bracket after the pools, worked out from plain
// facts: a round robin (the whole division in one pool) and pools, then a
// final pool (the best from the pools fight one more pool, whose table
// decides the top placings).
import { describe, expect, it } from "vitest";
import { computeDivision, type DivisionEntrant, type DivisionInput, type DivisionMatch } from "./division";
import { FORMATS, advancesFromPools, describeAdvance, formatLabel, formatOf, hasBracket, hasFinalPool, hasPools, hasSecondStage, isRoundRobin, labelHasBracket, labelHasFinalPool, labelHasPools } from "./formats";
import { ROUND_ROBIN, drawPools, matchesInPool, roundRobinWords } from "./pools";
import type { RankingRules } from "./ranking";
import { buildResultsCsv, type ResultsFile } from "./results-csv";
import { poolMatchCount, roundRobin } from "./round-robin";
import { FINAL_POOL_NAME, isStage, needsWinner, stageLabel } from "./stage";
import type { MatchFacts } from "./standings";

const RANKING: RankingRules = { criteria: ["wins", "pointsDifference"], matchPoints: { win: 3, draw: 1, loss: 0 }, average: false, lastResort: "tieBreakMatch" };

let counter = 0;
function finished(stage: DivisionMatch["stage"], red: string, blue: string, redScore: number, blueScore: number, extra: Partial<DivisionMatch> = {}): DivisionMatch {
  const id = `m${++counter}`;
  const facts: MatchFacts = {
    id,
    red,
    blue,
    winner: redScore > blueScore ? "red" : blueScore > redScore ? "blue" : "draw",
    forfeit: false,
    score: { red: redScore, blue: blueScore },
    doubles: 0,
    clean: { red: redScore, blue: blueScore },
    dirty: 0,
    tieBreak: stage === "tiebreak" || stage === "finalTiebreak",
  };
  return { id, stage, poolNumber: null, round: null, slot: null, red, blue, status: "finished", facts, ...extra };
}
const waiting = (stage: DivisionMatch["stage"], red: string, blue: string): DivisionMatch => ({
  id: `m${++counter}`,
  stage,
  poolNumber: null,
  round: null,
  slot: null,
  red,
  blue,
  status: "waiting",
  facts: null,
});

const people = (count: number, prefix = "p") => Array.from({ length: count }, (_, index) => `${prefix}${String(index + 1).padStart(2, "0")}`);
const entrant = (id: string, poolNumber: number | null, poolPosition: number | null, extra: Partial<DivisionEntrant> = {}): DivisionEntrant => ({
  id,
  poolNumber,
  poolPosition,
  lots: null,
  bracketSeed: null,
  bracketSlot: null,
  ...extra,
});

// Every match of a pool, the person drawn earlier winning by "hits" to 0.
// "upset" turns chosen matches round: "x>y" means x beats y.
function playedPool(members: readonly string[], poolNumber: number | null, stage: "pool" | "finalPool", hits = 3, upsets: string[] = []): DivisionMatch[] {
  return roundRobin(members).map((pairing) => {
    let redWins = members.indexOf(pairing.red) < members.indexOf(pairing.blue);
    if (upsets.includes(`${pairing.red}>${pairing.blue}`)) redWins = true;
    if (upsets.includes(`${pairing.blue}>${pairing.red}`)) redWins = false;
    return finished(stage, pairing.red, pairing.blue, redWins ? hits : 0, redWins ? 0 : hits, { poolNumber, round: pairing.round });
  });
}

describe("the formats", () => {
  it("lists a round robin and pools, then a final pool, with labels and what each has", () => {
    expect(FORMATS.map((item) => item.id)).toEqual(["poolsOnly", "poolsThenElimination", "eliminationOnly", "roundRobin", "poolsThenFinalPool"]);
    expect(formatLabel("roundRobin")).toBe("Round robin");
    expect(formatLabel("poolsThenFinalPool")).toBe("Pools, then a final pool");
    expect(formatLabel("poolsThenFinalPool", "double")).toBe("Pools, then a final pool");
    expect([hasPools("roundRobin"), hasBracket("roundRobin"), hasFinalPool("roundRobin"), advancesFromPools("roundRobin"), isRoundRobin("roundRobin")]).toEqual([true, false, false, false, true]);
    expect([hasPools("poolsThenFinalPool"), hasBracket("poolsThenFinalPool"), hasFinalPool("poolsThenFinalPool"), advancesFromPools("poolsThenFinalPool"), hasSecondStage("poolsThenFinalPool")]).toEqual([
      true,
      false,
      true,
      true,
      true,
    ]);
    expect(hasBracket("poolsThenElimination") && hasBracket("eliminationOnly") && !hasBracket("poolsOnly")).toBe(true);
    expect(describeAdvance("overall", 6, "poolsThenFinalPool")).toBe("The best 6 overall go on to the final pool");
    expect(describeAdvance("perPool", 2)).toBe("The best 2 from each pool go on to the bracket");
  });

  it("reads a format it does not know as the usual one, as an older version reads these", () => {
    expect(formatOf("swiss")).toBe("poolsThenElimination");
    expect(formatOf("roundRobin")).toBe("roundRobin");
  });

  it("reads what a division has from its label alone", () => {
    expect([labelHasPools("Round robin"), labelHasBracket("Round robin"), labelHasFinalPool("Round robin")]).toEqual([true, false, false]);
    expect([labelHasPools("Pools, then a final pool"), labelHasBracket("Pools, then a final pool"), labelHasFinalPool("Pools, then a final pool")]).toEqual([true, false, true]);
    expect([labelHasPools("Pools, then double elimination"), labelHasBracket("Pools, then double elimination")]).toEqual([true, true]);
    expect([labelHasPools("Elimination only"), labelHasBracket("Elimination only"), labelHasBracket("Pools only")]).toEqual([false, true, false]);
  });

  it("names the final pool's matches", () => {
    expect(isStage("finalPool") && isStage("finalTiebreak")).toBe(true);
    expect(stageLabel({ stage: "finalPool", round: 2, poolNumber: null })).toBe(FINAL_POOL_NAME);
    expect(stageLabel({ stage: "finalTiebreak", round: null, poolNumber: null })).toBe("Final pool tie-break");
    // A tie-break in the final pool goes to sudden death like any other;
    // a final pool match may end level, like a pool match.
    expect(needsWinner("finalTiebreak")).toBe(true);
    expect(needsWinner("finalPool")).toBe(false);
  });
});

describe("how many matches a round robin means", () => {
  it("is people x (people - 1) / 2", () => {
    expect([6, 8, 12, 16].map(matchesInPool)).toEqual([15, 28, 66, 120]);
  });

  it("says it plainly, warns above 10 people and refuses above the most", () => {
    expect(roundRobinWords(6)).toEqual({ text: "6 people fight 15 matches, everyone against everyone, all on one ring.", warn: false, tooMany: false });
    expect(roundRobinWords(10).warn).toBe(false);
    const twelve = roundRobinWords(12);
    expect(twelve.warn).toBe(true);
    expect(twelve.tooMany).toBe(false);
    expect(twelve.text).toBe(
      "12 people fight 66 matches, everyone against everyone, all on one ring. That is a long day: about 4 hours and 24 minutes at 4 minutes a match, before any rest between fights. Pools, then a final pool, is quicker.",
    );
    expect(roundRobinWords(16, { minutes: 3 }).text).toContain("about 6 hours at 3 minutes a match");
    const seventeen = roundRobinWords(ROUND_ROBIN.max + 1);
    expect(seventeen.tooMany).toBe(true);
    expect(seventeen.text).toContain("takes at most 16 people (120 matches)");
    expect(roundRobinWords(1).text).toBe("A round robin needs at least 2 people.");
  });

  it("draws one pool of everyone, and every pairing once, for 3, 12 and the most people", () => {
    for (const count of [3, 12, ROUND_ROBIN.max]) {
      const ids = people(count);
      const pools = drawPools(
        ids.map((id, index) => ({ id, club: index % 2 === 0 ? "North Hall" : "", seed: null })),
        1,
        4242,
      );
      expect(pools).toHaveLength(1);
      expect([...pools[0]].sort()).toEqual(ids);
      const pairings = roundRobin(pools[0]);
      expect(pairings).toHaveLength(poolMatchCount(count));
      expect(pairings).toHaveLength((count * (count - 1)) / 2);
      const seen = new Set(pairings.map((pairing) => [pairing.red, pairing.blue].sort().join("|")));
      expect(seen.size).toBe(pairings.length);
    }
  });
});

const roundRobinInput = (count: number, matches: DivisionMatch[], extra: Partial<DivisionInput> = {}): DivisionInput => ({
  format: "roundRobin",
  bronzeMatch: true,
  advanceMode: "overall",
  advanceCount: 8,
  ranking: RANKING,
  entrants: people(count).map((id, index) => entrant(id, 1, index + 1)),
  poolNumbers: [1],
  matches,
  ...extra,
});

describe("a round robin", () => {
  it("places everyone by the one table once every match has a result, with no bracket and nobody advancing", () => {
    const ids = people(12);
    const half = playedPool(ids, 1, "pool").map((match, index) => (index < 30 ? match : { ...match, status: "waiting" as const, facts: null }));
    const before = computeDivision(roundRobinInput(12, half));
    expect(before.pools).toHaveLength(1);
    expect(before.pools[0].matchesWanted).toBe(66);
    expect(before.poolsComplete).toBe(false);
    expect(before.placings).toBeNull();
    expect(before.plan).toBeNull();

    const done = computeDivision(roundRobinInput(12, playedPool(ids, 1, "pool")));
    expect(done.poolsComplete).toBe(true);
    expect(done.plan).toBeNull();
    expect(done.advanced).toBe(false);
    expect(done.bracket).toBeNull();
    expect(done.finalPool).toBeNull();
    expect(done.placings?.map((item) => item.id)).toEqual(ids);
    expect(done.placings?.map((item) => item.place)).toEqual(ids.map((_, index) => index + 1));
  });

  it("lets people level on everything share a place, and offers their tie to settle", () => {
    // Three people: each beats one, 3 to 0. Level on everything.
    const matches = [finished("pool", "p01", "p02", 3, 0, { poolNumber: 1 }), finished("pool", "p02", "p03", 3, 0, { poolNumber: 1 }), finished("pool", "p03", "p01", 3, 0, { poolNumber: 1 })];
    const computed = computeDivision(roundRobinInput(3, matches));
    expect(computed.levelGroups).toEqual([["p01", "p02", "p03"]]);
    expect(computed.placings?.map((item) => [item.place, item.shared])).toEqual([
      [1, true],
      [1, true],
      [1, true],
    ]);
    // A tie-break match settles who is first, as in any pool.
    const settled = computeDivision(
      roundRobinInput(3, [...matches, finished("tiebreak", "p02", "p01", 1, 0, { poolNumber: 1 }), finished("tiebreak", "p02", "p03", 1, 0, { poolNumber: 1 }), finished("tiebreak", "p01", "p03", 1, 0, { poolNumber: 1 })]),
    );
    expect(settled.placings?.map((item) => [item.id, item.place, item.shared])).toEqual([
      ["p02", 1, false],
      ["p01", 2, false],
      ["p03", 3, false],
    ]);
  });
});

// Two pools of five. In each, the person drawn earlier beats the person
// drawn later; pool A wins by 3, pool B by 2. Overall, a1, b1, a2 and b2
// come first; a3 and b3 are level (two wins, nothing between points for
// and against); below them the smaller losses of pool B count.
const A = people(5, "a");
const B = people(5, "b");
const poolEntrants = (extra: Record<string, Partial<DivisionEntrant>> = {}) => [
  ...A.map((id, index) => entrant(id, 1, index + 1, extra[id])),
  ...B.map((id, index) => entrant(id, 2, index + 1, extra[id])),
];
const finalInput = (extra: Partial<DivisionInput> = {}): DivisionInput => ({
  format: "poolsThenFinalPool",
  bronzeMatch: true,
  advanceMode: "overall",
  advanceCount: 4,
  ranking: RANKING,
  entrants: poolEntrants(),
  poolNumbers: [1, 2],
  matches: [...playedPool(A, 1, "pool", 3), ...playedPool(B, 2, "pool", 2)],
  ...extra,
});
// The entrants once the organiser has confirmed who goes on: a seed each,
// no bracket place.
const seeded = (finalists: string[], extra: Record<string, Partial<DivisionEntrant>> = {}) =>
  poolEntrants(Object.fromEntries([...finalists.map((id, index) => [id, { bracketSeed: index + 1, ...extra[id] }]), ...Object.entries(extra).filter(([id]) => !finalists.includes(id))]));

describe("pools, then a final pool", () => {
  it("chooses who goes on by the usual rules, and has no placings before the final pool", () => {
    const computed = computeDivision(finalInput());
    expect(computed.plan?.advancers.map((item) => item.id)).toEqual(["a01", "b01", "a02", "b02"]);
    expect(computed.plan?.staying).toEqual(["a03", "b03", "b04", "a04", "b05", "a05"]);
    expect(computed.levelGroups).toEqual([]);
    expect(computed.advanced).toBe(false);
    expect(computed.finalPool).toBeNull();
    expect(computed.placings).toBeNull();
  });

  it("asks only for a tie across the cut to be settled, never for one among those going through", () => {
    // Pool B wins by 3 as well: a1 and b1, a2 and b2 and so on are level on
    // everything, and never met.
    const level = { matches: [...playedPool(A, 1, "pool", 3), ...playedPool(B, 2, "pool", 3)] };
    const four = computeDivision(finalInput(level));
    // Level pairs inside the four going through: no matter in a final pool.
    expect(four.plan?.openTies).toEqual([]);
    const three = computeDivision(finalInput({ ...level, advanceCount: 3 }));
    expect(three.plan?.openTies).toEqual([{ where: "cut", poolNumber: null, ids: ["a02", "b02"] }]);
    // With a bracket the same level pairs are a seeding tie to settle.
    const bracket = computeDivision(finalInput({ ...level, format: "poolsThenElimination" }));
    expect(bracket.plan?.openTies.map((tie) => tie.where)).toEqual(["seeding", "seeding"]);
  });

  it("goes by lots or a tie-break match at the cut, as for a bracket", () => {
    const level = { matches: [...playedPool(A, 1, "pool", 3), ...playedPool(B, 2, "pool", 3)], advanceCount: 3 };
    const byLots = computeDivision(finalInput({ ...level, entrants: poolEntrants({ a02: { lots: 7 }, b02: { lots: 3 } }) }));
    expect(byLots.plan?.openTies).toEqual([]);
    expect(byLots.plan?.advancers.map((item) => item.id)).toEqual(["a01", "b01", "b02"]);
  });

  it("draws the final pool from the seeds and places its table first, then everyone else by the pool standings", () => {
    const finalists = ["a01", "b01", "a02", "b02"];
    const drawn = computeDivision(finalInput({ entrants: seeded(finalists) }));
    expect(drawn.advanced).toBe(true);
    expect(drawn.bracket).toBeNull();
    expect(drawn.finalPool?.members).toEqual(finalists);
    expect(drawn.finalPool?.matchesWanted).toBe(6);
    expect(drawn.finalPool?.complete).toBe(false);
    expect(drawn.placings).toBeNull();

    // In the final pool b02 beats everyone, a01 beats the other two, and
    // b01 beats a02.
    const final = playedPool(["b02", "a01", "b01", "a02"], null, "finalPool");
    const done = computeDivision(finalInput({ entrants: seeded(finalists), matches: [...finalInput().matches, ...final] }));
    expect(done.finalPool?.complete).toBe(true);
    expect(done.finalPool?.rows.map((row) => row.id)).toEqual(["b02", "a01", "b01", "a02"]);
    // The pool tables are untouched by the final pool's results.
    expect(done.pools[1].rows.map((row) => row.id)).toEqual(B);
    expect(done.placings?.map((item) => [item.id, item.place])).toEqual([
      ["b02", 1],
      ["a01", 2],
      ["b01", 3],
      ["a02", 4],
      ["a03", 5],
      ["b03", 5],
      ["b04", 7],
      ["a04", 8],
      ["b05", 9],
      ["a05", 10],
    ]);
  });

  it("shares a place on a tie for 1st until a final pool tie-break settles it; lots from the pools never carry over", () => {
    const finalists = ["a01", "b01", "a02"];
    // A circle: a01 beats b01, b01 beats a02, a02 beats a01, all 3 to 0.
    const circle = [finished("finalPool", "a01", "b01", 3, 0), finished("finalPool", "b01", "a02", 3, 0), finished("finalPool", "a02", "a01", 3, 0)];
    // a01 and b01 drew lots in the pools: they must not settle the final.
    const entrants = seeded(finalists, { a01: { lots: 1 }, b01: { lots: 2 }, a02: { lots: 3 } });
    const level = computeDivision(finalInput({ advanceCount: 3, entrants, matches: [...finalInput().matches, ...circle] }));
    expect(level.finalPool?.complete).toBe(true);
    expect(level.finalPool?.levelGroups).toEqual([["a01", "a02", "b01"]]);
    expect(level.placings?.slice(0, 4).map((item) => [item.place, item.shared])).toEqual([
      [1, true],
      [1, true],
      [1, true],
      [4, false],
    ]);

    // Tie-break matches are added: until they are fought nothing is placed.
    const open = computeDivision(
      finalInput({ advanceCount: 3, entrants, matches: [...finalInput().matches, ...circle, waiting("finalTiebreak", "a01", "b01"), waiting("finalTiebreak", "a01", "a02"), waiting("finalTiebreak", "b01", "a02")] }),
    );
    expect(open.finalPool?.tieBreaksOpen).toBe(3);
    expect(open.finalPool?.complete).toBe(false);
    expect(open.placings).toBeNull();
    // Pool tie-breaks are a separate count.
    expect(open.tieBreaksOpen).toBe(0);

    const settled = computeDivision(
      finalInput({
        advanceCount: 3,
        entrants,
        matches: [...finalInput().matches, ...circle, finished("finalTiebreak", "a02", "a01", 1, 0), finished("finalTiebreak", "a02", "b01", 1, 0), finished("finalTiebreak", "b01", "a01", 1, 0)],
      }),
    );
    expect(settled.placings?.slice(0, 3).map((item) => [item.id, item.place, item.shared])).toEqual([
      ["a02", 1, false],
      ["b01", 2, false],
      ["a01", 3, false],
    ]);
  });

  it("keeps a finalist who withdrew in the place their results earn, marked withdrawn", () => {
    const finalists = ["a01", "b01", "a02", "b02"];
    // b01 withdrew: the matches they had not fought were forfeits, recorded
    // as wins for the opponent.
    const forfeit = (red: string, blue: string, winner: "red" | "blue"): DivisionMatch => {
      const match = finished("finalPool", red, blue, 0, 0);
      return { ...match, facts: { ...(match.facts as MatchFacts), winner, forfeit: true } };
    };
    const final = [finished("finalPool", "a01", "b01", 3, 0), forfeit("b01", "a02", "blue"), forfeit("b02", "b01", "red"), finished("finalPool", "a01", "a02", 3, 0), finished("finalPool", "a01", "b02", 3, 0), finished("finalPool", "a02", "b02", 3, 0)];
    const computed = computeDivision(finalInput({ entrants: seeded(finalists, { b01: { withdrawn: { setAside: false } } }), matches: [...finalInput().matches, ...final] }));
    expect(computed.placings?.slice(0, 4).map((item) => [item.id, item.place, item.withdrawn === true])).toEqual([
      ["a01", 1, false],
      ["a02", 2, false],
      ["b02", 3, false],
      ["b01", 4, true],
    ]);
  });

  it("writes the final pool's table into the results file after the pools", () => {
    const file: ResultsFile = {
      tournament: "Made-up open",
      division: "Open longsword",
      day: "Saturday 21 November 2026",
      corners: { red: "Red", blue: "Blue" },
      format: formatLabel("poolsThenFinalPool"),
      ruleSet: "Made-up rules (version 1)",
      ranking: "Wins, then points difference.",
      final: false,
      placings: [{ place: 1, shared: false, name: "Ada Quill", club: "", withdrawn: false }],
      unplaced: [],
      columns: ["Wins"],
      pools: [
        { name: "Pool A", rows: [] },
        { name: FINAL_POOL_NAME, rows: [{ rank: 1, tied: false, name: "Ada Quill", club: "", fought: 3, wins: 3, losses: 0, draws: 0, pointsFor: 9, pointsAgainst: 0, doubles: 0, clean: 9, dirty: 0, values: ["3"], placedBy: null }] },
      ],
      notes: [],
      matches: [],
    };
    const text = buildResultsCsv(file);
    expect(text).toContain("Pools, then a final pool");
    expect(text.indexOf("Final pool")).toBeGreaterThan(text.indexOf("Pool A"));
  });
});
