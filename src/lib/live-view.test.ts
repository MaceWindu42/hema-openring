// "Find a fighter" on the public live page: one person's matches across
// every ring, and where each stands in its ring's list.
import { describe, expect, it } from "vitest";
import { ACHTERBERG, CARVALHO, DARZI, PIKE, SOLBERG, VENN, current, person, publicState, result, ring, waiting } from "@/test/public-fixtures";
import { fighterMatches, listFighters, placeText, plainText, searchFighters } from "./live-view";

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
