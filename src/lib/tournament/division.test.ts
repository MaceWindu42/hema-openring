// A whole division worked out from plain facts, with no data file: pools,
// advancement, the bracket and the placings fitting together.
import { describe, expect, it } from "vitest";
import { layoutBracket } from "./bracket";
import { computeDivision, withoutRows, type DivisionEntrant, type DivisionInput, type DivisionMatch } from "./division";
import { FORMATS, advanceModeOf, describeAdvance, formatLabel, formatOf, hasBracket, hasPools, isFormat } from "./formats";
import type { RankingRules } from "./ranking";
import { buildResultsCsv, csvText, resultsFileName, type ResultsFile } from "./results-csv";
import { roundRobin } from "./round-robin";
import { divisionAndStage, isStage, stageLabel } from "./stage";
import type { MatchFacts, StandingRow } from "./standings";
import { bracketNoteSentence, cutSentence, fromText, listNames, placedBy, tieSentence } from "./words";

const RANKING: RankingRules = { criteria: ["wins", "pointsDifference"], matchPoints: { win: 3, draw: 1, loss: 0 }, average: false, lastResort: "lots" };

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
    tieBreak: stage === "tiebreak",
  };
  return { id, stage, poolNumber: null, round: null, slot: null, red, blue, status: "finished", facts, ...extra };
}
const waiting = (stage: DivisionMatch["stage"], red: string, blue: string, extra: Partial<DivisionMatch> = {}): DivisionMatch => ({
  id: `m${++counter}`,
  stage,
  poolNumber: null,
  round: null,
  slot: null,
  red,
  blue,
  status: "waiting",
  facts: null,
  ...extra,
});

// Two pools of three. In each, the first beats the others and the second
// beats the third. Pool 1 wins by 3 to 0, pool 2 by 2 to 0.
const POOLS = [
  ["a1", "a2", "a3"],
  ["b1", "b2", "b3"],
];
const entrants = (extra: Record<string, Partial<DivisionEntrant>> = {}): DivisionEntrant[] =>
  POOLS.flatMap((members, pool) =>
    members.map((id, index) => ({ id, poolNumber: pool + 1, poolPosition: index + 1, lots: null, bracketSeed: null, bracketSlot: null, ...extra[id] })),
  );
function poolMatches(done = true): DivisionMatch[] {
  return POOLS.flatMap((members, pool) =>
    roundRobin(members).map((pairing) => {
      const redWins = members.indexOf(pairing.red) < members.indexOf(pairing.blue);
      const hits = 3 - pool;
      const base = { poolNumber: pool + 1, round: pairing.round };
      return done ? finished("pool", pairing.red, pairing.blue, redWins ? hits : 0, redWins ? 0 : hits, base) : waiting("pool", pairing.red, pairing.blue, base);
    }),
  );
}
const input = (extra: Partial<DivisionInput> = {}): DivisionInput => ({
  format: "poolsThenElimination",
  bronzeMatch: true,
  advanceMode: "overall",
  advanceCount: 4,
  ranking: RANKING,
  entrants: entrants(),
  poolNumbers: [1, 2],
  matches: poolMatches(),
  ...extra,
});

describe("a division before anything is drawn", () => {
  it("has no pools, no plan, no bracket and no placings", () => {
    const computed = computeDivision(input({ entrants: [], poolNumbers: [], matches: [] }));
    expect(computed).toMatchObject({ pools: [], poolsDrawn: false, poolMatchesMade: false, poolsLocked: false, poolsComplete: false, overall: null, plan: null, advanced: false, bracket: null, placings: null });
  });
});

describe("a division in its pools", () => {
  it("lists each pool's people in their drawn order and counts its matches", () => {
    const computed = computeDivision(input({ matches: poolMatches(false) }));
    expect(computed.pools.map((pool) => [pool.number, pool.members, pool.matchesMade, pool.matchesDone, pool.matchesWanted])).toEqual([
      [1, ["a1", "a2", "a3"], 3, 0, 3],
      [2, ["b1", "b2", "b3"], 3, 0, 3],
    ]);
    expect(computed).toMatchObject({ poolsDrawn: true, poolMatchesMade: true, poolsLocked: false, poolsComplete: false });
  });

  it("is locked once one pool match has started", () => {
    const matches = poolMatches(false);
    matches[4] = { ...matches[4], status: "on" };
    expect(computeDivision(input({ matches })).poolsLocked).toBe(true);
  });

  it("is not complete while the pool matches have not been put on the rings", () => {
    const computed = computeDivision(input({ matches: [] }));
    expect(computed).toMatchObject({ poolsDrawn: true, poolMatchesMade: false, poolsComplete: false });
    expect(computed.pools[0].rows.map((row) => row.tied)).toEqual([true, true, true]);
    // Before any result the table lists the pool in its drawn order.
    const drawn = computeDivision(input({ matches: [], entrants: entrants({ a1: { poolPosition: 3 }, a3: { poolPosition: 1 } }) }));
    expect(drawn.pools[0].rows.map((row) => row.id)).toEqual(["a3", "a2", "a1"]);
  });

  it("ranks each pool on its own matches and everyone together for the overall standings", () => {
    const computed = computeDivision(input());
    expect(computed.poolsComplete).toBe(true);
    expect(computed.pools[0].rows.map((row) => row.id)).toEqual(["a1", "a2", "a3"]);
    expect(computed.pools[1].rows.map((row) => row.id)).toEqual(["b1", "b2", "b3"]);
    // Both winners have two wins: a1 is +6 on points, b1 +4. Both runners
    // up have one win and are level on points. Of the two with no wins, b3
    // lost by less.
    expect(computed.overall?.map((row) => [row.id, row.rank, row.tied])).toEqual([
      ["a1", 1, false],
      ["b1", 2, false],
      ["a2", 3, true],
      ["b2", 3, true],
      ["b3", 5, false],
      ["a3", 6, false],
    ]);
    expect(computed.plan?.advancers.map((item) => item.id)).toEqual(["a1", "b1", "a2", "b2"]);
    expect(computed.plan?.staying).toEqual(["b3", "a3"]);
    expect(computed.plan?.openTies).toEqual([{ where: "seeding", poolNumber: null, ids: ["a2", "b2"] }]);
  });

  it("is not complete while a tie-break match is waiting, and uses its result once it is confirmed", () => {
    const level = poolMatches().map((match) => (match.facts ? { ...match, facts: { ...match.facts, score: match.facts.winner === "red" ? { red: 3, blue: 0 } : { red: 0, blue: 3 } } } : match));
    const open = computeDivision(input({ matches: [...level, waiting("tiebreak", "a1", "b1")] }));
    expect(open).toMatchObject({ poolsComplete: false, tieBreaksOpen: 1 });
    expect(open.plan?.openTies.map((tie) => tie.ids)).toContainEqual(["a1", "b1"]);
    const settled = computeDivision(input({ matches: [...level, finished("tiebreak", "b1", "a1", 2, 1)] }));
    expect(settled).toMatchObject({ poolsComplete: true, tieBreaksOpen: 0 });
    expect(settled.overall?.slice(0, 2).map((row) => [row.id, row.separatedBy])).toEqual([
      ["b1", null],
      ["a1", "tieBreakMatch"],
    ]);
    // A tie-break between people from different pools is not in either pool's own table.
    expect(settled.pools[0].rows[0].stats.fought).toBe(2);
  });

  it("uses lots the organiser drew", () => {
    const level = poolMatches().map((match) => (match.facts ? { ...match, facts: { ...match.facts, score: match.facts.winner === "red" ? { red: 3, blue: 0 } : { red: 0, blue: 3 } } } : match));
    const computed = computeDivision(input({ matches: level, entrants: entrants({ a1: { lots: 90 }, b1: { lots: 12 } }) }));
    expect(computed.overall?.slice(0, 2).map((row) => [row.id, row.separatedBy])).toEqual([
      ["b1", null],
      ["a1", "lots"],
    ]);
  });
});

describe("a division with pools only", () => {
  it("has no plan to advance anyone, and its placings are the overall standings once the pools are complete", () => {
    const part = computeDivision(input({ format: "poolsOnly", matches: poolMatches(false) }));
    expect(part).toMatchObject({ plan: null, placings: null });
    const done = computeDivision(input({ format: "poolsOnly" }));
    expect(done.plan).toBeNull();
    expect(done.placings?.map((item) => [item.place, item.shared, item.id])).toEqual([
      [1, false, "a1"],
      [2, false, "b1"],
      [3, true, "a2"],
      [3, true, "b2"],
      [5, false, "b3"],
      [6, false, "a3"],
    ]);
    // The two who share third can be separated by lots if the organiser wants.
    expect(done.levelGroups).toEqual([["a2", "b2"]]);
  });
});

describe("a division in its bracket", () => {
  const seeds = ["a1", "b1", "a2", "b2"];
  const layout = layoutBracket(seeds.map((id, index) => ({ id, seed: index + 1, poolNumber: id.startsWith("a") ? 1 : 2 })));
  const seeded = () =>
    entrants(Object.fromEntries(seeds.map((id, index) => [id, { bracketSeed: index + 1, bracketSlot: layout.slots.indexOf(id) }])) as Record<string, Partial<DivisionEntrant>>);
  const semis = [finished("bracket", "a1", "b2", 3, 1, { round: 4, slot: 0 }), finished("bracket", "b1", "a2", 0, 2, { round: 4, slot: 1 })];

  it("shows the bracket from the saved places, not from the pool tables", () => {
    const computed = computeDivision(input({ entrants: seeded() }));
    expect(computed.advanced).toBe(true);
    expect(computed.bracket?.size).toBe(4);
    expect(computed.bracket?.rounds[0].map((cell) => [cell.a, cell.b])).toEqual([
      ["a1", "b2"],
      ["b1", "a2"],
    ]);
    expect(computed.placings).toBeNull();
  });

  it("moves winners on and names the two people who fight for bronze", () => {
    const computed = computeDivision(input({ entrants: seeded(), matches: [...poolMatches(), ...semis] }));
    expect(computed.bracket?.rounds[1][0]).toMatchObject({ a: "a1", b: "a2" });
    expect(computed.bracket?.bronze).toMatchObject({ a: "b2", b: "b1" });
    expect(computed.stalled).toEqual([]);
  });

  it("reports a bracket match that was confirmed with no winner", () => {
    const drawn = finished("bracket", "a1", "b2", 2, 2, { round: 4, slot: 0 });
    const computed = computeDivision(input({ entrants: seeded(), matches: [...poolMatches(), drawn, semis[1]] }));
    expect(computed.stalled).toEqual([{ round: 4, slot: 0, stage: "bracket", part: null }]);
    expect(computed.bracket?.rounds[1][0]).toMatchObject({ a: null, b: "a2" });
  });

  it("gives the placings once the final and the bronze match are confirmed, with the rest in pool order", () => {
    const matches = [...poolMatches(), ...semis, finished("bronze", "b2", "b1", 1, 4, { round: 4, slot: 0 }), finished("bracket", "a1", "a2", 2, 5, { round: 2, slot: 0 })];
    const computed = computeDivision(input({ entrants: seeded(), matches }));
    expect(computed.placings).toEqual([
      { id: "a2", place: 1, shared: false },
      { id: "a1", place: 2, shared: false },
      { id: "b1", place: 3, shared: false },
      { id: "b2", place: 4, shared: false },
      { id: "b3", place: 5, shared: false },
      { id: "a3", place: 6, shared: false },
    ]);
  });

  it("has two thirds with no bronze match", () => {
    const matches = [...poolMatches(), ...semis, finished("bracket", "a1", "a2", 5, 2, { round: 2, slot: 0 })];
    const computed = computeDivision(input({ entrants: seeded(), matches, bronzeMatch: false }));
    expect(computed.bracket?.bronze).toBeNull();
    expect(computed.placings?.slice(0, 4).map((item) => [item.place, item.shared, item.id])).toEqual([
      [1, false, "a1"],
      [2, false, "a2"],
      [3, true, "b1"],
      [3, true, "b2"],
    ]);
  });

  it("works with no pools at all", () => {
    const direct: DivisionEntrant[] = ["s1", "s2", "s3"].map((id, index) => ({
      id,
      poolNumber: null,
      poolPosition: null,
      lots: null,
      bracketSeed: index + 1,
      bracketSlot: layoutBracket(["s1", "s2", "s3"].map((item, at) => ({ id: item, seed: at + 1, poolNumber: null }))).slots.indexOf(id),
    }));
    const matches = [finished("bracket", "s2", "s3", 4, 0, { round: 4, slot: 1 }), finished("bracket", "s1", "s2", 1, 3, { round: 2, slot: 0 })];
    const computed = computeDivision(input({ format: "eliminationOnly", entrants: direct, poolNumbers: [], matches }));
    expect(computed).toMatchObject({ poolsDrawn: false, overall: null, plan: null, advanced: true });
    expect(computed.placings).toEqual([
      { id: "s2", place: 1, shared: false },
      { id: "s1", place: 2, shared: false },
      { id: "s3", place: 3, shared: false },
    ]);
  });
});

describe("formats", () => {
  it("are the five offered, in plain words", () => {
    expect(FORMATS.map((format) => format.label)).toEqual(["Pools only", "Pools, then elimination", "Elimination only", "Round robin", "Pools, then a final pool"]);
    expect(isFormat("poolsOnly")).toBe(true);
    expect(isFormat("doubleElimination")).toBe(false);
    expect([hasPools("poolsOnly"), hasBracket("poolsOnly")]).toEqual([true, false]);
    expect([hasPools("eliminationOnly"), hasBracket("eliminationOnly")]).toEqual([false, true]);
    expect([hasPools("poolsThenElimination"), hasBracket("poolsThenElimination")]).toEqual([true, true]);
  });

  it("treat a format this version does not know as the usual one", () => {
    expect(formatOf("swiss")).toBe("poolsThenElimination");
    expect(formatLabel("swiss")).toBe("Pools, then elimination");
    expect(advanceModeOf("something")).toBe("overall");
    expect(describeAdvance("perPool", 2)).toBe("The best 2 from each pool go on to the bracket");
  });
});

describe("where a match belongs, in words", () => {
  it("names pools, tie-breaks, bracket rounds and the bronze match", () => {
    expect(stageLabel({ stage: "pool", round: 2, poolNumber: 2 })).toBe("Pool B");
    expect(stageLabel({ stage: "tiebreak", round: null, poolNumber: 1 })).toBe("Pool A tie-break");
    expect(stageLabel({ stage: "tiebreak", round: null, poolNumber: null })).toBe("Tie-break match");
    expect([2, 4, 8, 16].map((round) => stageLabel({ stage: "bracket", round, poolNumber: null }))).toEqual(["Final", "Semi-final", "Quarter-final", "Round of 16"]);
    expect(stageLabel({ stage: "bronze", round: 4, poolNumber: null })).toBe("Bronze match");
    expect(stageLabel({ stage: null, round: null, poolNumber: null })).toBeNull();
    expect(isStage("pool")).toBe(true);
    expect(isStage(null)).toBe(false);
    expect(divisionAndStage("Open longsword", "Pool B")).toBe("Open longsword, Pool B");
    expect(divisionAndStage("Open longsword", null)).toBe("Open longsword");
  });
});

describe("sentences for the organiser", () => {
  const nameOf = (id: string) => ({ a: "Ann", b: "Ben", c: "Cat" })[id] ?? id;
  const row = (id: string, values: (number | null)[]) => ({
    id,
    rank: 1,
    tied: false,
    stats: { fought: 0, wins: 0, losses: 0, draws: 0, pointsFor: 0, pointsAgainst: 0, doubles: 0, clean: 0, dirty: 0 },
    values,
    separatedBy: null,
  });

  it("list names the way people say them", () => {
    expect([[], ["Ann"], ["Ann", "Ben"], ["Ann", "Ben", "Cat"]].map(listNames)).toEqual(["", "Ann", "Ann and Ben", "Ann, Ben and Cat"]);
  });

  it("say how the cut was made, with the numbers", () => {
    const rows = [row("a", [2, 5]), row("b", [2, 1])];
    expect(cutSentence({ poolNumber: 2, lastIn: "a", firstOut: "b", separatedBy: "pointsDifference" }, rows, RANKING, nameOf)).toBe(
      "Pool B: Ann goes through ahead of Ben on points difference (5 against 1). They were level on wins.",
    );
    expect(cutSentence({ poolNumber: null, lastIn: "a", firstOut: "b", separatedBy: "wins" }, [row("a", [3, 0]), row("b", [2, 9])], RANKING, nameOf)).toBe(
      "Overall: Ann goes through ahead of Ben on wins (3 against 2).",
    );
    expect(cutSentence({ poolNumber: 1, lastIn: "a", firstOut: "b", separatedBy: "lots" }, rows, RANKING, nameOf)).toBe(
      "Pool A: Ann goes through ahead of Ben by drawing lots. They were level on everything else.",
    );
    expect(cutSentence({ poolNumber: 1, lastIn: "a", firstOut: "b", separatedBy: "tieBreakMatch" }, rows, RANKING, nameOf)).toMatch(/after a tie-break match/);
    expect(cutSentence({ poolNumber: 1, lastIn: "a", firstOut: "b", separatedBy: "headToHead" }, rows, RANKING, nameOf)).toMatch(/on head to head/);
  });

  it("say which ties are open and why they matter", () => {
    expect(tieSentence({ where: "cut", poolNumber: 1, ids: ["a", "b"] }, nameOf)).toBe("Pool A: Ann and Ben are level on everything, and not all of them can go through.");
    expect(tieSentence({ where: "seeding", poolNumber: null, ids: ["a", "b", "c"] }, nameOf)).toBe(
      "Overall: Ann, Ben and Cat are level on everything. They all go through, but their order in the bracket is not settled.",
    );
  });

  it("say what was moved in the bracket, and what could not be", () => {
    expect(bracketNoteSentence({ kind: "swapped", a: "a", b: "b", poolNumber: 3 }, nameOf)).toBe(
      "Ann and Ben swapped places in the first round, so that two people from Pool C do not meet straight away.",
    );
    expect(bracketNoteSentence({ kind: "samePool", a: "a", b: "c", poolNumber: 1 }, nameOf)).toBe(
      "Ann and Cat are both from Pool A and meet in the first round. No swap could avoid it without changing who gets a bye.",
    );
  });

  it("say where an unknown fighter will come from", () => {
    expect(fromText(8, 1)).toBe("Winner of quarter-final 2");
    expect(fromText(4, 0, "Loser")).toBe("Loser of semi-final 1");
    expect(fromText(16, 4)).toBe("Winner of match 5");
  });

  it("mark a place that came from the last resort, and no other", () => {
    expect([placedBy("lots"), placedBy("tieBreakMatch"), placedBy("wins"), placedBy(null)]).toEqual(["Placed by drawing lots", "Placed by a tie-break match", null, null]);
  });
});

describe("the results file", () => {
  const file: ResultsFile = {
    tournament: "Spring, Open",
    division: 'Open "A"',
    format: "Pools only",
    ruleSet: "Rules (version 1)",
    ranking: "Ranked by wins.",
    final: true,
    placings: [
      { place: 1, shared: false, name: "Ann", club: "=SUM(A1)" },
      { place: 2, shared: true, name: "Ben", club: "" },
    ],
    columns: ["Diff"],
    pools: [{ name: "Pool A", rows: [{ rank: 1, tied: false, name: "Ann", club: "", fought: 1, wins: 1, losses: 0, draws: 0, pointsFor: 3, pointsAgainst: 0, doubles: 0, clean: 3, dirty: 0, values: ["-3"], placedBy: null }] }],
    notes: ["A note, with a comma"],
    matches: [],
  };

  it("quotes cells that need it and never lets a name run as a formula", () => {
    const text = buildResultsCsv(file);
    const lines = text.split("\r\n");
    expect(lines[0]).toBe('Event,"Spring, Open"');
    expect(lines[1]).toBe('Division,"Open ""A"""');
    expect(lines[5]).toBe("Placings,Final");
    expect(lines[6]).toBe('Note,"A note, with a comma"');
    expect(text).toContain("1st,,Ann,'=SUM(A1)");
    expect(text).toContain("2nd,yes,Ben,");
    // A number that happens to be below zero is left as a number.
    expect(text).toContain(",3,0,-3,");
    expect(text.endsWith("\r\n")).toBe(true);
    expect(csvText("+44")).toBe("'+44");
    expect(csvText("Ann")).toBe("Ann");
  });

  it("makes a safe file name from the division's name", () => {
    expect(resultsFileName("Open Longsword (Tier A)")).toBe("open-longsword-tier-a-results.csv");
    expect(resultsFileName("Épée / Sabre")).toBe("epee-sabre-results.csv");
    expect(resultsFileName("???")).toBe("division-results.csv");
  });
});

describe("people who withdrew", () => {
  it("never advance: the next person in the standings moves up", () => {
    const before = computeDivision(input({ entrants: entrants(), matches: poolMatches() }));
    const top = before.plan?.advancers[0].id as string;
    const after = computeDivision(input({ entrants: entrants({ [top]: { withdrawn: { setAside: false } } }), matches: poolMatches() }));
    expect(after.plan?.advancers.map((item) => item.id)).toEqual([...(before.plan?.advancers.slice(1).map((item) => item.id) ?? []), before.plan?.staying[0]]);
    // Their results stay in the tables.
    expect(after.overall?.map((row) => row.id)).toEqual(before.overall?.map((row) => row.id));
    expect(after.withdrawn).toEqual([top]);
  });

  it("with results set aside, are in no table and their matches count for nobody", () => {
    const shown = computeDivision(input({ entrants: entrants({ a1: { withdrawn: { setAside: true } } }), matches: poolMatches() }));
    const poolA = shown.pools[0];
    expect(poolA.members).toEqual(["a2", "a3"]);
    expect(poolA.setAside).toEqual(["a1"]);
    expect(poolA.matchesWanted).toBe(1);
    expect(poolA.matchesMade).toBe(1);
    // a2 lost to a1: that loss is gone.
    expect(poolA.rows.find((row) => row.id === "a2")?.stats).toMatchObject({ fought: 1, wins: 1, losses: 0 });
    expect(shown.overall?.map((row) => row.id)).not.toContain("a1");
    expect(shown.poolsComplete).toBe(true);
  });

  it("keep the place their results earn, marked withdrawn, in a division with pools only", () => {
    const shown = computeDivision(input({ format: "poolsOnly", entrants: entrants({ b1: { withdrawn: { setAside: false } } }), matches: poolMatches() }));
    const placing = shown.placings?.find((item) => item.id === "b1");
    expect(placing).toMatchObject({ withdrawn: true });
    expect(shown.placings?.filter((item) => item.withdrawn)).toHaveLength(1);
  });

  it("are taken out of a table without losing who is level with whom", () => {
    const row = (id: string, separatedBy: StandingRow["separatedBy"]) => ({ id, separatedBy }) as StandingRow;
    const by = { criterion: "wins", index: 0 } as unknown as StandingRow["separatedBy"];
    // a > b = c > d: take b out, and c is still below a for b's reason.
    const kept = withoutRows([row("a", null), row("b", by), row("c", null), row("d", by)], new Set(["b"]));
    expect(kept.map((item) => [item.id, item.separatedBy])).toEqual([["a", null], ["c", by], ["d", by]]);
    // a = b > c: take a out, and b becomes the top with nothing above it.
    expect(withoutRows([row("a", null), row("b", null), row("c", by)], new Set(["a"])).map((item) => [item.id, item.separatedBy])).toEqual([["b", null], ["c", by]]);
  });
});
