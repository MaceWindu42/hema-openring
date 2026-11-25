// "Find a fighter" on the public live page: one person's matches across
// every ring, and where each stands in its ring's list.
import { describe, expect, it } from "vitest";
import {
  ACHTERBERG,
  CARVALHO,
  DARZI,
  PIKE,
  SOLBERG,
  VENN,
  bracketMatch,
  bracketOf,
  doubleBracketOf,
  current,
  division,
  person,
  pool,
  publicState,
  result,
  ring,
  tableRow,
  waiting,
} from "@/test/public-fixtures";
import { bracketMatches, fighterDivisions, fighterMatches, listFighters, placeText, plainText, searchFighters } from "./live-view";

// Solberg is fighting on ring 1, waits twice on ring 2, and has a finished
// match. Carvalho only waits. Darzi has only a finished match.
const state = publicState(
  [
    ring(1, {
      current: current("on1", VENN, SOLBERG, { score: { red: 2, blue: 4 } }),
      waiting: [waiting("w1a", ACHTERBERG, CARVALHO), waiting("w1b", PIKE, ACHTERBERG)],
    }),
    ring(2, {
      current: current("next2", PIKE, CARVALHO, { started: false }),
      waiting: [
        waiting("w2a", SOLBERG, ACHTERBERG, "Waiting for Marit Solberg, fighting on ring 1"),
        waiting("w2b", VENN, PIKE),
        waiting("w2c", CARVALHO, SOLBERG),
      ],
    }),
    ring(3),
  ],
  [
    result("f2", 2, DARZI, SOLBERG, { winner: "blue", score: { red: 1, blue: 6 }, finishedAt: 900 }),
    result("f1", 1, VENN, DARZI, { winner: "draw", score: { red: 3, blue: 3 }, finishedAt: 500 }),
  ],
);

describe("who can be found", () => {
  it("lists everyone with a match once each, in name order", () => {
    expect(listFighters(state).map((fighter) => fighter.name)).toEqual([
      "Aldous Venn",
      "Ines Carvalho",
      "Kaveh Darzi",
      "Marit Solberg",
      "Rowan Pike",
      "Tobias Achterberg",
    ]);
  });

  it("finds people by part of a name, whatever the capitals", () => {
    expect(searchFighters(state, "sol").map((fighter) => fighter.name)).toEqual(["Marit Solberg"]);
    expect(searchFighters(state, "MARIT").map((fighter) => fighter.name)).toEqual(["Marit Solberg"]);
    expect(searchFighters(state, "  aldous   venn ").map((fighter) => fighter.name)).toEqual(["Aldous Venn"]);
  });

  it("finds people by club", () => {
    expect(searchFighters(state, "harbour").map((fighter) => fighter.name).sort()).toEqual(["Kaveh Darzi", "Marit Solberg"]);
  });

  it("puts names that start with what was typed first", () => {
    // "a" is in nearly every name. The ones that start with it lead.
    const names = searchFighters(state, "a").map((fighter) => fighter.name);
    expect(names.slice(0, 2).sort()).toEqual(["Aldous Venn", "Tobias Achterberg"]);
  });

  it("ignores accents", () => {
    const accented = publicState([ring(1, { waiting: [waiting("w", person("z1", "Zoë Brontë"), VENN)] })]);
    expect(searchFighters(accented, "zoe bronte").map((fighter) => fighter.name)).toEqual(["Zoë Brontë"]);
    expect(plainText("  Zoë   BRONTË ")).toBe("zoe bronte");
  });

  it("finds nobody for an empty box or a name that is not there", () => {
    expect(searchFighters(state, "   ")).toEqual([]);
    expect(searchFighters(state, "nobody")).toEqual([]);
  });

  it("returns at most as many as asked for", () => {
    expect(searchFighters(state, "a", 2)).toHaveLength(2);
  });
});

describe("one fighter's matches", () => {
  const solberg = fighterMatches(state, SOLBERG.id);

  it("gathers the person's matches across rings: on now, waiting and finished", () => {
    expect(solberg.fighter).toEqual(SOLBERG);
    expect(solberg.onNow.map((item) => [item.ringNumber, item.match.id, item.colour])).toEqual([[1, "on1", "blue"]]);
    expect(solberg.waiting.map((item) => item.match.id)).toEqual(["w2a", "w2c"]);
    expect(solberg.finished.map((item) => item.match.id)).toEqual(["f2"]);
  });

  it("says how many matches are before each waiting one, never a time", () => {
    // Ring 2 has one match about to start, then w2a, w2b, w2c.
    expect(solberg.waiting.map((item) => item.ahead)).toEqual([1, 3]);
    expect(solberg.waiting.map((item) => item.place)).toEqual([
      "1 match before this one on ring 2",
      "3 matches before this one on ring 2",
    ]);
    for (const item of solberg.waiting) expect(item.place).not.toMatch(/\d:\d\d|minute|o'clock|about/i);
  });

  it("counts the match that is on now as one of the matches ahead", () => {
    const carvalho = fighterMatches(state, CARVALHO.id);
    // On ring 1 a match is under way and hers is first in the list after it.
    expect(carvalho.waiting.find((item) => item.match.id === "w1a")).toMatchObject({ ahead: 1, place: "1 match before this one on ring 1" });
  });

  it("says a match about to start is next on its ring", () => {
    const carvalho = fighterMatches(state, CARVALHO.id);
    expect(carvalho.waiting[0]).toMatchObject({ ringNumber: 2, ahead: 0, place: "Next on ring 2" });
    expect(carvalho.onNow).toEqual([]);
  });

  it("lists waiting matches soonest first, across rings", () => {
    const carvalho = fighterMatches(state, CARVALHO.id);
    expect(carvalho.waiting.map((item) => [item.ringNumber, item.ahead])).toEqual([
      [2, 0],
      [1, 1],
      [2, 3],
    ]);
  });

  it("passes on why a match is being held back", () => {
    expect(solberg.waiting[0].waitingFor).toBe("Waiting for Marit Solberg, fighting on ring 1");
    expect(solberg.waiting[1].waitingFor).toBeNull();
  });

  it("says how each finished match went from that person's side", () => {
    expect(solberg.finished[0]).toMatchObject({ colour: "blue", outcome: "won" });
    const darzi = fighterMatches(state, DARZI.id);
    expect(darzi.finished.map((item) => item.outcome)).toEqual(["lost", "draw"]);
    expect(darzi.onNow).toEqual([]);
    expect(darzi.waiting).toEqual([]);
  });

  it("flags a final call for the person being called, and not for their opponent", () => {
    const call = { side: "red" as const, name: "Rowan Pike", startedAt: 0, endsAt: 60_000 };
    const calling = publicState([ring(2, { current: current("n", PIKE, CARVALHO, { started: false, call }) })]);
    expect(fighterMatches(calling, PIKE.id).waiting[0].finalCall).toBe(true);
    expect(fighterMatches(calling, CARVALHO.id).waiting[0].finalCall).toBe(false);
  });

  it("gives empty lists for someone with no matches", () => {
    expect(fighterMatches(state, "nobody")).toEqual({ fighter: null, onNow: [], waiting: [], finished: [] });
  });

  it("words the place in the list", () => {
    expect(placeText(0, 4)).toBe("Next on ring 4");
    expect(placeText(1, 4)).toBe("1 match before this one on ring 4");
    expect(placeText(3, 1)).toBe("3 matches before this one on ring 1");
  });
});

describe("a person's pool standing and path through the bracket", () => {
  const seeded = (fighter: typeof VENN | null, seed: number | null) => ({ fighter, seed, from: null });

  // Venn won pool A. Solberg and Darzi are level in second. Carvalho is in pool B.
  const pools = [
    pool(1, [VENN, SOLBERG, DARZI], {
      done: 3,
      rows: [tableRow(VENN, 1, { wins: 2, fought: 2 }), tableRow(SOLBERG, 2, { tied: true, fought: 2 }), tableRow(DARZI, 2, { tied: true, fought: 2 })],
    }),
    pool(2, [CARVALHO, PIKE, ACHTERBERG]),
  ];
  // A bracket of four: Venn beat Pike 7 to 3. Carvalho against Solberg is on.
  // Venn waits in the final.
  const bracket = bracketOf(4, {
    "4:0": { ...bracketMatch(4, 0, VENN, PIKE, { status: "finished", score: { red: 7, blue: 3 }, winner: "red", ringNumber: null }), red: seeded(VENN, 1), blue: seeded(PIKE, 4) },
    "4:1": { ...bracketMatch(4, 1, CARVALHO, SOLBERG, { status: "on", ringNumber: 2 }), red: seeded(CARVALHO, 2), blue: seeded(SOLBERG, 3) },
    "2:0": { ...bracketMatch(2, 0, VENN, null), red: seeded(VENN, 1) },
    bronze: { ...bracketMatch(4, 0, PIKE, null), blue: { fighter: null, seed: null, from: "Loser of semi-final 2" } },
  });
  const state = publicState([ring(1)], [], 12, [division("d1", { name: "Open longsword", pools, bracket })]);

  it("gives their place in their pool, with the row of the table", () => {
    const venn = fighterDivisions(state, VENN.id);
    expect(venn).toHaveLength(1);
    expect(venn[0]).toMatchObject({ id: "d1", name: "Open longsword", seed: 1, placing: null, final: false });
    expect(venn[0].pool?.standing).toBe("1st of 3 in Pool A");
    expect(venn[0].pool?.row).toMatchObject({ wins: 2, fought: 2 });
    expect(venn[0].pool?.pool.name).toBe("Pool A");
  });

  it("says when they share a place", () => {
    expect(fighterDivisions(state, SOLBERG.id)[0].pool?.standing).toBe("2nd equal of 3 in Pool A");
  });

  it("gives each bracket match in order, in plain words", () => {
    expect(fighterDivisions(state, VENN.id)[0].path.map((step) => step.line)).toEqual([
      "Semi-final: beat Rowan Pike 7 to 3",
      "Final: waits for the winner of semi-final 2",
    ]);
    expect(fighterDivisions(state, PIKE.id)[0].path.map((step) => [step.line, step.outcome])).toEqual([
      ["Semi-final: lost to Aldous Venn 3 to 7", "lost"],
      ["Bronze match: waits for the loser of semi-final 2", null],
    ]);
    expect(fighterDivisions(state, CARVALHO.id)[0].path.map((step) => step.line)).toEqual(["Semi-final: on now against Marit Solberg on ring 2"]);
  });

  it("covers a bye, a match that is waiting on a ring, and one confirmed with no winner", () => {
    const five = bracketOf(8, {
      "8:0": { ...bracketMatch(8, 0, VENN, null), status: "bye", blue: { fighter: null, seed: null, from: "Bye" } },
      "8:1": bracketMatch(8, 1, DARZI, PIKE, { status: "ready", ringNumber: 3 }),
      "8:2": bracketMatch(8, 2, SOLBERG, CARVALHO, { status: "finished", score: { red: 4, blue: 4 }, winner: null }),
      "4:0": bracketMatch(4, 0, VENN, null),
    });
    const other = publicState([ring(1)], [], 12, [division("d1", { bracket: five })]);
    expect(fighterDivisions(other, VENN.id)[0].path.map((step) => step.line)).toEqual([
      "Quarter-final: a bye, straight to the next round",
      "Semi-final: waits for the winner of quarter-final 2",
    ]);
    expect(fighterDivisions(other, VENN.id)[0].pool).toBeNull();
    expect(fighterDivisions(other, DARZI.id)[0].path[0].line).toBe("Quarter-final: against Rowan Pike, waiting on ring 3");
    expect(fighterDivisions(other, SOLBERG.id)[0].path[0]).toMatchObject({ line: "Quarter-final: against Ines Carvalho, no winner yet", outcome: null });
  });

  it("gives their placing once the division has placings", () => {
    const placings = [
      { place: 1, shared: false, fighter: VENN },
      { place: 2, shared: false, fighter: CARVALHO },
    ];
    const done = publicState([ring(1)], [], 12, [division("d1", { pools, bracket, placings, final: true, finalAt: 5 })]);
    expect(fighterDivisions(done, CARVALHO.id)[0]).toMatchObject({ placing: { place: 2, shared: false }, final: true });
    expect(fighterDivisions(done, DARZI.id)[0].placing).toBeNull();
  });

  it("covers every division a person is in, and none they are not in", () => {
    const two = publicState([ring(1)], [], 12, [
      division("d1", { name: "Longsword", pools }),
      division("d2", { name: "Sabre", pools: [pool(1, [VENN, PIKE])] }),
      division("d3", { name: "Rapier", pools: [pool(1, [CARVALHO, PIKE])] }),
    ]);
    expect(fighterDivisions(two, VENN.id).map((item) => [item.name, item.pool?.standing])).toEqual([
      ["Longsword", "1st of 3 in Pool A"],
      // No match fought in that pool yet, so no place.
      ["Sabre", "In Pool A, with 1 other"],
    ]);
    expect(fighterDivisions(two, "nobody")).toEqual([]);
  });

  it("lets a person be found from a pool or a bracket before they have any match listed", () => {
    const lonely = person("p9", "Yuki Tanabe", "Greywater Fencing Society");
    const drawn = publicState([ring(1)], [], 12, [division("d1", { pools: [pool(1, [lonely, VENN])] })]);
    expect(searchFighters(drawn, "yuki").map((fighter) => fighter.id)).toEqual(["p9"]);
    const inBracket = publicState([ring(1)], [], 12, [division("d1", { bracket: bracketOf(4, { "4:0": bracketMatch(4, 0, lonely, VENN) }) })]);
    expect(listFighters(inBracket).map((fighter) => fighter.name)).toContain("Yuki Tanabe");
  });

  it("follows a person through both brackets of a double elimination bracket to the grand final", () => {
    const double = doubleBracketOf(4);
    double.rounds[0].matches[0] = { ...bracketMatch(4, 0, VENN, PIKE, { status: "finished", score: { red: 2, blue: 5 }, winner: "blue" }) };
    double.rounds[0].matches[1] = { ...bracketMatch(4, 1, SOLBERG, CARVALHO, { status: "finished", score: { red: 6, blue: 1 }, winner: "red" }) };
    double.rounds[1].matches[0] = { ...bracketMatch(2, 0, PIKE, SOLBERG, { status: "finished", score: { red: 4, blue: 3 }, winner: "red" }) };
    double.losers[0].matches[0] = { ...bracketMatch(1, 0, VENN, CARVALHO, { status: "finished", score: { red: 5, blue: 0 }, winner: "red" }), part: "losers" };
    double.losers[1].matches[0] = { ...bracketMatch(2, 0, VENN, SOLBERG, { status: "on", ringNumber: 2 }), part: "losers" };
    double.grandFinal = { ...bracketMatch(1, 0, PIKE, null), part: "grandFinal", blue: { fighter: null, seed: null, from: "Winner of the losers final" } };
    const state = publicState([ring(1)], [], 12, [division("d1", { bracket: double })]);
    expect(fighterDivisions(state, VENN.id)[0].path.map((step) => [step.part, step.line])).toEqual([
      ["winners", "Winners semi-final: lost to Rowan Pike 2 to 5"],
      ["losers", "Losers round 1: beat Ines Carvalho 5 to 0"],
      ["losers", "Losers final: on now against Marit Solberg on ring 2"],
    ]);
    expect(fighterDivisions(state, PIKE.id)[0].path.map((step) => step.line)).toEqual([
      "Winners semi-final: beat Aldous Venn 5 to 2",
      "Winners final: beat Marit Solberg 4 to 3",
      "Grand final: waits for the winner of the losers final",
    ]);
    expect(bracketMatches(double).map((match) => match.part)).toEqual(["winners", "winners", "winners", "losers", "losers", "grandFinal", "reset"]);
    expect(listFighters(state).map((fighter) => fighter.id).sort()).toEqual([CARVALHO.id, PIKE.id, SOLBERG.id, VENN.id].sort());
  });

  it("lists every match of a bracket, the bronze match last", () => {
    expect(bracketMatches(bracketOf(8)).map((match) => match.round)).toEqual([8, 8, 8, 8, 4, 4, 2, 4]);
    expect(bracketMatches(bracketOf(2))).toHaveLength(1);
    expect(bracketMatches(null)).toEqual([]);
  });
});
