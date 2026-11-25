// What each overview screen shows when the organiser has told it, and the
// scorecards that pop up when a result is confirmed.
import { describe, expect, it } from "vitest";
import { announcementsAt, buildPages, howItEnded, startScorecards, stepScorecards, viewShowsResult, type ScorecardQueue } from "./overview";
import { describeOverviewView, EVERYTHING, readOverviewView, writeOverviewView, type OverviewView } from "./overview-view";
import type { PublicResult, PublicState } from "./public-types";
import { bracketOf, current, division, person, pool, publicState } from "@/test/public-fixtures";

const NOW = 5_000_000;

function ringWith(number: number, divisionId: string, extra: Partial<PublicState["rings"][number]> = {}) {
  return {
    number,
    connected: true,
    current: current(`m${number}`, person(`r${number}`, `Red ${number}`), person(`b${number}`, `Blue ${number}`), { divisionId }),
    waiting: [],
    lastResult: null,
    ...extra,
  };
}

function result(id: string, ringNumber: number, divisionId: string, finishedAt: number): PublicResult {
  return {
    id,
    ringNumber,
    division: divisionId === "d1" ? "Longsword" : "Sabre",
    divisionId,
    stage: "Quarter-final",
    red: person(`${id}r`, "Rowan Pike"),
    blue: person(`${id}b`, "Ines Carvalho"),
    score: { red: 5, blue: 4 },
    winner: "red",
    reason: "suddenDeath",
    text: "Rowan Pike (Red) wins in sudden death",
    finishedAt,
  };
}

// Three rings: rings 1 and 2 run the longsword division (pools A and B,
// then a bracket of 16 over rings 1 to 3), ring 3 runs sabre.
function hall(): PublicState {
  const withBracket = division("d1", { name: "Longsword", bracket: bracketOf(16, {}, true, { rings: [1, 2, 3], closingRing: 1 }) });
  const sabre = division("d2", { name: "Sabre", pools: [pool(3, [person("c1", "C one"), person("c2", "C two")])] });
  return publicState([ringWith(1, "d1"), ringWith(2, "d1"), ringWith(3, "d2")], [], 12, [withBracket, sabre]);
}

const describe2 = (pages: ReturnType<typeof buildPages>) =>
  pages.map((page) => (page.kind === "rings" ? `rings ${page.tiles.map((tile) => tile.number).join(",")}` : page.kind === "bracket" ? `bracket ${page.division} ${page.section}` : page.kind === "pools" ? `pools ${page.division} ${page.pools.map((item) => item.name).join(",")}` : "other"));

describe("a screen's setting", () => {
  it("is everything when there is none, or when it cannot be read", () => {
    expect(readOverviewView(null)).toEqual(EVERYTHING);
    expect(readOverviewView("not json")).toEqual(EVERYTHING);
    expect(readOverviewView(JSON.stringify({ show: "rings", rings: [] }))).toEqual(EVERYTHING);
    const rings: OverviewView = { show: "rings", rings: [2, 3] };
    expect(readOverviewView(writeOverviewView(rings))).toEqual(rings);
    expect(writeOverviewView(EVERYTHING)).toBeNull();
  });

  it("is said in a short sentence for the desk", () => {
    const names = { divisions: [{ id: "d1", name: "Longsword" }, { id: "d2", name: "Sabre" }], sections: [{ divisionId: "d1", key: "ring-2", label: "ring 2" }] };
    expect(describeOverviewView(EVERYTHING, names)).toBe("Everything, in turn");
    expect(describeOverviewView({ show: "rings", rings: [3, 1] }, names)).toBe("Rings 1 and 3 only");
    expect(describeOverviewView({ show: "divisions", divisionIds: ["d1", "d2"] }, names)).toBe("Pools and brackets of Longsword and Sabre");
    expect(describeOverviewView({ show: "section", divisionId: "d1", section: "ring-2" }, names)).toBe("Longsword bracket, ring 2, all the time");
    const double = { ...names, sections: [{ divisionId: "d1", key: "losers-ring-2", label: "losers bracket, ring 2" }] };
    expect(describeOverviewView({ show: "section", divisionId: "d1", section: "losers-ring-2" }, double)).toBe("Longsword losers bracket, ring 2, all the time");
  });
});

describe("the pages for a screen", () => {
  it("are everything, as before, with no setting", () => {
    // The rings come round again after every two other pages.
    expect(describe2(buildPages(hall(), NOW))).toEqual([
      "rings 1,2,3",
      "pools Sabre Pool C",
      "bracket Longsword ring-1",
      "rings 1,2,3",
      "bracket Longsword ring-2",
      "bracket Longsword ring-3",
      "rings 1,2,3",
      "bracket Longsword closing",
    ]);
  });

  it("are only the chosen rings, their pools and their parts of a bracket", () => {
    expect(describe2(buildPages(hall(), NOW, { show: "rings", rings: [3] }))).toEqual(["rings 3", "pools Sabre Pool C", "bracket Longsword ring-3"]);
    expect(describe2(buildPages(hall(), NOW, { show: "rings", rings: [1] }))).toEqual(["rings 1", "bracket Longsword ring-1", "bracket Longsword closing"]);
  });

  it("are only the chosen divisions' pools and brackets", () => {
    expect(describe2(buildPages(hall(), NOW, { show: "divisions", divisionIds: ["d2"] }))).toEqual(["pools Sabre Pool C"]);
  });

  it("are one bracket section all the time, or the division's pages until that section exists", () => {
    expect(describe2(buildPages(hall(), NOW, { show: "section", divisionId: "d1", section: "ring-2" }))).toEqual(["bracket Longsword ring-2"]);
    expect(describe2(buildPages(hall(), NOW, { show: "section", divisionId: "d2", section: "closing" }))).toEqual(["pools Sabre Pool C"]);
    expect(buildPages(hall(), NOW, { show: "section", divisionId: "gone", section: "closing" })).toEqual([]);
  });

  it("announce only what the screen is about", () => {
    const state = hall();
    state.rings[2].lastResult = result("x", 3, "d2", NOW - 1_000);
    state.rings[2].current = null;
    expect(announcementsAt(state, NOW)).toHaveLength(1);
    expect(announcementsAt(state, NOW, { show: "rings", rings: [1, 2] })).toEqual([]);
    expect(announcementsAt(state, NOW, { show: "divisions", divisionIds: ["d2"] })).toHaveLength(1);
  });
});

describe("scorecards", () => {
  const withResults = (results: PublicResult[], seconds = 8) => ({ ...publicState([], results), scorecardSeconds: seconds });

  it("never pop up for results that were there when the screen started", () => {
    const old = withResults([result("old", 1, "d1", NOW - 5_000)]);
    const queue = stepScorecards(startScorecards(old), old, EVERYTHING, NOW, false);
    expect(queue.showing).toBeNull();
  });

  it("pop up for a new result for its card time, then the next one in the order they were confirmed", () => {
    let queue: ScorecardQueue = startScorecards(withResults([]));
    const two = withResults([result("b", 2, "d1", NOW - 500), result("a", 1, "d1", NOW - 1_000)]);
    queue = stepScorecards(queue, two, EVERYTHING, NOW, false);
    expect(queue.showing).toMatchObject({ result: { id: "a" }, until: NOW + 8_000 });
    queue = stepScorecards(queue, two, EVERYTHING, NOW + 4_000, false);
    expect(queue.showing?.result.id).toBe("a");
    queue = stepScorecards(queue, two, EVERYTHING, NOW + 8_000, false);
    expect(queue.showing?.result.id).toBe("b");
    queue = stepScorecards(queue, two, EVERYTHING, NOW + 16_000, false);
    expect(queue.showing).toBeNull();
    // Each result pops up once.
    queue = stepScorecards(queue, two, EVERYTHING, NOW + 30_000, false);
    expect(queue.showing).toBeNull();
  });

  it("never cover a match under way for longer than the card time: the screen stays clear between cards", () => {
    let queue: ScorecardQueue = startScorecards(withResults([]));
    const two = withResults([result("b", 2, "d1", NOW - 500), result("a", 1, "d1", NOW - 1_000)]);
    queue = stepScorecards(queue, two, EVERYTHING, NOW, true);
    queue = stepScorecards(queue, two, EVERYTHING, NOW + 8_000, true);
    expect(queue.showing).toBeNull();
    queue = stepScorecards(queue, two, EVERYTHING, NOW + 12_000, true);
    expect(queue.showing).toBeNull();
    queue = stepScorecards(queue, two, EVERYTHING, NOW + 16_000, true);
    expect(queue.showing?.result.id).toBe("b");
  });

  it("only pop up on screens about that ring or that division, and never when switched off", () => {
    const fresh = withResults([result("a", 3, "d2", NOW - 500)]);
    const start = startScorecards(withResults([]));
    expect(stepScorecards(start, fresh, { show: "rings", rings: [1, 2] }, NOW, false).showing).toBeNull();
    expect(stepScorecards(start, fresh, { show: "rings", rings: [3] }, NOW, false).showing?.result.id).toBe("a");
    expect(stepScorecards(start, fresh, { show: "section", divisionId: "d2", section: "closing" }, NOW, false).showing?.result.id).toBe("a");
    expect(stepScorecards(start, withResults([result("a", 3, "d2", NOW - 500)], 0), EVERYTHING, NOW, false).showing).toBeNull();
    expect(viewShowsResult({ show: "divisions", divisionIds: ["d1"] }, { ringNumber: 3, divisionId: "d2" })).toBe(false);
  });

  it("drop a card that waited too long, and ignore a result confirmed long ago", () => {
    let queue: ScorecardQueue = startScorecards(withResults([]));
    queue = stepScorecards(queue, withResults([result("late", 1, "d1", NOW - 120_000)]), EVERYTHING, NOW, false);
    expect(queue.showing).toBeNull();
    expect(queue.waiting).toEqual([]);
  });

  it("say how a match ended in a word or two", () => {
    expect(howItEnded("suddenDeath")).toBe("Sudden death");
    expect(howItEnded("forfeit")).toBe("Forfeit");
    expect(howItEnded("time")).toBe("Time");
  });
});
