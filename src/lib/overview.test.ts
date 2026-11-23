// What the overview screen shows: how the ring panels are laid out, which
// page is up, and what is announced.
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
  busyRing,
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
import {
  ANNOUNCE_EACH_MS,
  BIG_POOLS_PER_PAGE,
  CALL_LINGER_MS,
  FINAL_LINGER_MS,
  POOLS_PER_PAGE,
  bracketSections,
  divisionShowing,
  OPEN_CALL_MS,
  RESULT_LINGER_MS,
  UP_NEXT_PER_RING,
  UP_NEXT_PER_RING_CROWDED,
  WINNER_ANNOUNCE_MS,
  announcementAt,
  announcementsAt,
  buildPages,
  callShowing,
  chooseLayout,
  clockLabel,
  clockShown,
  finalCallText,
  intoPages,
  pageIndexAt,
  resultLine,
  upNextFor,
  visibleRings,
} from "./overview";

const NOW = 2_000_000;
const rings = (count: number) => Array.from({ length: count }, (_, index) => busyRing(index + 1));

describe("the layout chooser", () => {
  it("puts one to three rings in a single row", () => {
    expect(chooseLayout(1)).toEqual({ columns: 1, rows: 1 });
    expect(chooseLayout(2)).toEqual({ columns: 2, rows: 1 });
    expect(chooseLayout(3)).toEqual({ columns: 3, rows: 1 });
  });

  it("makes four rings two by two", () => {
    expect(chooseLayout(4)).toEqual({ columns: 2, rows: 2 });
  });

  it("makes five or six rings three by two", () => {
    expect(chooseLayout(5)).toEqual({ columns: 3, rows: 2 });
    expect(chooseLayout(6)).toEqual({ columns: 3, rows: 2 });
  });

  it("makes seven to nine rings three by three", () => {
    for (const count of [7, 8, 9]) expect(chooseLayout(count)).toEqual({ columns: 3, rows: 3 });
  });

  it("always has room for every panel on the page", () => {
    for (let count = 1; count <= 9; count++) {
      const layout = chooseLayout(count);
      expect(layout.columns * layout.rows).toBeGreaterThanOrEqual(count);
    }
  });

  it("still gives a grid for nothing at all", () => {
    expect(chooseLayout(0)).toEqual({ columns: 1, rows: 1 });
  });
});

describe("paging through more than nine rings", () => {
  it("keeps up to nine on one page", () => {
    expect(intoPages([1, 2, 3, 4, 5, 6, 7, 8, 9], 9)).toEqual([[1, 2, 3, 4, 5, 6, 7, 8, 9]]);
  });

  it("splits ten into two even pages, not nine and one", () => {
    expect(intoPages([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 9).map((page) => page.length)).toEqual([5, 5]);
  });

  it("splits twelve into two pages of six", () => {
    const pages = intoPages([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], 9);
    expect(pages.map((page) => page.length)).toEqual([6, 6]);
    expect(pages.flat()).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  });

  it("makes no pages from nothing", () => {
    expect(intoPages([], 9)).toEqual([]);
  });

  it("gives each group of rings its own page with its own grid", () => {
    const pages = buildPages(publicState(rings(12)), NOW);
    expect(pages.map((page) => page.kind)).toEqual(["rings", "rings"]);
    for (const page of pages) {
      if (page.kind !== "rings") continue;
      expect(page.rings).toHaveLength(6);
      expect(page.layout).toEqual({ columns: 3, rows: 2 });
    }
  });
});

describe("which rings are shown", () => {
  it("shows a ring with a match on, and a ring with matches waiting", () => {
    const state = publicState([busyRing(1), ring(2, { waiting: [waiting("w", VENN, SOLBERG)] }), ring(3)]);
    expect(visibleRings(state, NOW).map((item) => item.number)).toEqual([1, 2]);
  });

  it("keeps a ring that has just finished its last match for a while, then lets it go", () => {
    const finishedAt = NOW - 10_000;
    const state = publicState([ring(1, { lastResult: result("r", 1, VENN, SOLBERG, { finishedAt }) })]);
    expect(visibleRings(state, NOW)).toHaveLength(1);
    expect(visibleRings(state, finishedAt + RESULT_LINGER_MS + 1)).toHaveLength(0);
  });
});

describe("the page rotation", () => {
  const threeRings = publicState([
    busyRing(1),
    ring(2, { current: current("n2", VENN, SOLBERG, { started: false }), waiting: [waiting("w2", ACHTERBERG, CARVALHO)] }),
    busyRing(3),
  ]);

  it("is the live grid, then what is up next", () => {
    const pages = buildPages(threeRings, NOW);
    expect(pages.map((page) => page.kind)).toEqual(["rings", "upNext"]);
    expect(pages[0]).toMatchObject({ kind: "rings", layout: { columns: 3, rows: 1 } });
  });

  it("has only the live grid when nothing is waiting anywhere", () => {
    expect(buildPages(publicState(rings(3)), NOW).map((page) => page.kind)).toEqual(["rings"]);
  });

  it("has no pages at all when no ring has anything on or waiting", () => {
    expect(buildPages(publicState([ring(1), ring(2)]), NOW)).toEqual([]);
  });

  it("lists a ring's next matches in order, starting with the one about to begin", () => {
    const next = upNextFor(threeRings.rings[1]);
    expect(next.matches.map((match) => match.id)).toEqual(["n2", "w2"]);
    expect(next.more).toBe(0);
  });

  it("does not list a match that is already under way as up next", () => {
    const busy = ring(1, { current: current("on", VENN, SOLBERG), waiting: [waiting("w", PIKE, DARZI)] });
    expect(upNextFor(busy).matches.map((match) => match.id)).toEqual(["w"]);
  });

  it("cuts a long list short and says how many more there are", () => {
    const many = ring(1, { waiting: Array.from({ length: 9 }, (_, index) => waiting(`w${index}`, VENN, SOLBERG)) });
    const next = upNextFor(many);
    expect(next.matches).toHaveLength(UP_NEXT_PER_RING);
    expect(next.more).toBe(9 - UP_NEXT_PER_RING);
  });

  it("lists one match fewer for each ring when more than three rings share the page", () => {
    const long = (number: number) => ring(number, { waiting: Array.from({ length: 6 }, (_, index) => waiting(`w${number}-${index}`, VENN, SOLBERG)) });
    const three = buildPages(publicState([long(1), long(2), long(3)]), NOW).find((page) => page.kind === "upNext");
    const five = buildPages(publicState([long(1), long(2), long(3), long(4), long(5)]), NOW).find((page) => page.kind === "upNext");
    expect(three?.kind === "upNext" && three.rings.map((item) => [item.matches.length, item.more])).toEqual(Array(3).fill([UP_NEXT_PER_RING, 2]));
    expect(five?.kind === "upNext" && five.rings.map((item) => [item.matches.length, item.more])).toEqual(Array(5).fill([UP_NEXT_PER_RING_CROWDED, 3]));
  });

  it("splits what is up next over more pages when more than six rings have matches waiting", () => {
    const some = (number: number) => ring(number, { waiting: [waiting(`w${number}`, VENN, SOLBERG)] });
    const pages = buildPages(publicState([1, 2, 3, 4, 5, 6, 7, 8].map(some)), NOW);
    expect(pages.map((page) => (page.kind === "upNext" ? `next ${page.rings.length}` : page.kind === "rings" ? `rings ${page.rings.length}` : page.kind))).toEqual(["rings 8", "next 4", "next 4"]);
  });

  it("stays on each page for the time set on the desk, then moves on and comes round again", () => {
    // Two pages, twelve seconds each.
    const at = (seconds: number) => pageIndexAt(2, seconds * 1000, 12);
    expect(at(0)).toBe(0);
    expect(at(11.9)).toBe(0);
    expect(at(12)).toBe(1);
    expect(at(23.9)).toBe(1);
    expect(at(24)).toBe(0);
  });

  it("follows a different page time", () => {
    expect(pageIndexAt(2, 29_000, 30)).toBe(0);
    expect(pageIndexAt(2, 30_000, 30)).toBe(1);
  });

  it("goes through every page in order when there are more than two", () => {
    const seen = [0, 1, 2, 3, 4, 5, 6, 7].map((step) => pageIndexAt(4, step * 12_000, 12));
    expect(seen).toEqual([0, 1, 2, 3, 0, 1, 2, 3]);
  });

  it("does not move when there is one page or none", () => {
    expect(pageIndexAt(1, 999_999, 12)).toBe(0);
    expect(pageIndexAt(0, 999_999, 12)).toBe(0);
  });

  it("puts every screen on the same page at the same moment", () => {
    // It goes by the server's clock alone, so two screens agree, and a
    // screen that is reloaded comes back where the others are.
    const moment = 1_795_000_123_456;
    expect(pageIndexAt(3, moment, 15)).toBe(pageIndexAt(3, moment, 15));
    expect(pageIndexAt(3, moment, 15)).toBe(Math.floor(moment / 15_000) % 3);
  });
});

describe("announcements", () => {
  const call = { side: "blue" as const, name: "Marit Solberg", startedAt: NOW - 20_000, endsAt: NOW + 40_000 };
  const calling = ring(2, { current: current("n", VENN, SOLBERG, { started: false, call }) });
  const justWon = ring(1, { lastResult: result("r", 1, PIKE, DARZI, { finishedAt: NOW - 3_000 }) });

  it("announces a final call with the fighter and the ring", () => {
    const list = announcementsAt(publicState([calling]), NOW);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ kind: "finalCall", ringNumber: 2, name: "Marit Solberg", endsAt: NOW + 40_000 });
    expect(finalCallText("Marit Solberg", 2)).toBe("Final call: Marit Solberg to ring 2");
  });

  it("keeps a call up until it is settled, but not for ever", () => {
    expect(callShowing(call, call.endsAt + 1_000)).toBe(true);
    expect(callShowing(call, call.endsAt + CALL_LINGER_MS + 1)).toBe(false);
    const open = { startedAt: NOW, endsAt: null };
    expect(callShowing(open, NOW + OPEN_CALL_MS - 1)).toBe(true);
    expect(callShowing(open, NOW + OPEN_CALL_MS + 1)).toBe(false);
  });

  it("stops announcing a call once it is cancelled or the match is decided", () => {
    const cancelled = ring(2, { current: current("n", VENN, SOLBERG, { started: false, call: null }) });
    expect(announcementsAt(publicState([cancelled]), NOW)).toEqual([]);
  });

  it("announces the winner of a match that has just finished, for a few seconds", () => {
    const state = publicState([justWon]);
    expect(announcementsAt(state, NOW)).toMatchObject([{ kind: "winner", ringNumber: 1 }]);
    expect(announcementsAt(state, NOW - 3_000 + WINNER_ANNOUNCE_MS + 1)).toEqual([]);
  });

  it("drops the winner early when the ring's next match has started", () => {
    const movedOn = ring(1, { ...justWon, current: current("next", VENN, SOLBERG) });
    expect(announcementsAt(publicState([movedOn]), NOW)).toEqual([]);
  });

  it("puts final calls before winners, and takes turns when there are several", () => {
    const list = announcementsAt(publicState([justWon, calling]), NOW);
    expect(list.map((item) => item.kind)).toEqual(["finalCall", "winner"]);
    const first = announcementAt(list, 0);
    const second = announcementAt(list, ANNOUNCE_EACH_MS);
    expect(first?.kind).toBe("finalCall");
    expect(second?.kind).toBe("winner");
    expect(announcementAt(list, 2 * ANNOUNCE_EACH_MS)?.kind).toBe("finalCall");
  });

  it("shows nothing when there is nothing to announce", () => {
    expect(announcementAt([], NOW)).toBeNull();
  });

  it("words a result plainly", () => {
    expect(resultLine(result("r", 1, PIKE, DARZI))).toBe("Rowan Pike wins 7 to 3");
    expect(resultLine(result("r", 1, PIKE, DARZI, { winner: "blue", score: { red: 2, blue: 5 } }))).toBe("Kaveh Darzi wins 5 to 2");
    expect(resultLine(result("r", 1, PIKE, DARZI, { winner: "draw", score: { red: 4, blue: 4 } }))).toBe("Draw, 4 to 4");
    expect(resultLine(result("r", 1, PIKE, DARZI, { winner: "blue", reason: "forfeit", score: { red: 0, blue: 0 } }))).toBe("Kaveh Darzi won by forfeit");
    expect(resultLine(result("r", 1, PIKE, DARZI, { winner: "doubleLoss" }))).toBe("Both fighters lose");
  });
});

describe("the clock on a panel", () => {
  const stopped = current("m", VENN, SOLBERG, { clock: { running: false, elapsedMs: 30_000, anchorAt: null } });
  const running = current("m", VENN, SOLBERG, { clock: { running: true, elapsedMs: 30_000, anchorAt: NOW - 5_000 } });

  it("shows the time left when the match has a limit", () => {
    expect(clockShown(stopped, NOW)).toEqual({ ms: 90_000, timeUp: false });
    expect(clockShown(running, NOW)).toEqual({ ms: 85_000, timeUp: false });
  });

  it("stops at nothing left", () => {
    expect(clockShown(running, NOW + 500_000)).toEqual({ ms: 0, timeUp: true });
  });

  it("shows the time gone when there is no limit", () => {
    expect(clockShown({ ...running, timeLimitMs: null }, NOW)).toEqual({ ms: 35_000, timeUp: false });
  });

  it("says whether the clock is running, stopped, or the match is paused for a medical hold", () => {
    expect(clockLabel(running, false)).toBe("Clock running");
    expect(clockLabel(stopped, false)).toBe("Clock stopped");
    expect(clockLabel({ ...stopped, onHold: true }, false)).toBe("Medical hold");
    expect(clockLabel(stopped, true)).toBe("Time is up");
    expect(clockLabel({ ...stopped, finishText: "Aldous Venn (Red) wins by a 7 point lead" }, false)).toBe("Result to be confirmed");
  });
});

describe("pool tables and brackets in the rotation", () => {
  const HERE = 5_000_000;
  const people = (count: number, prefix = "p") => Array.from({ length: count }, (_, index) => person(`${prefix}${index}`, `Fighter ${prefix}${index}`));
  const kinds = (pages: ReturnType<typeof buildPages>) => pages.map((page) => page.kind);
  const withDivisions = (...divisions: Parameters<typeof publicState>[3] & object) => publicState([busyRing(1)], [], 12, divisions);

  it("shows nothing for a division that has no pools and no bracket", () => {
    expect(divisionShowing(division("d1"), HERE)).toBeNull();
    expect(kinds(buildPages(withDivisions(division("d1")), HERE))).toEqual(["rings"]);
  });

  it("adds a division's pool tables after the rings and what is up next", () => {
    const state = publicState([busyRing(1), ring(2, { waiting: [waiting("w", VENN, SOLBERG)] })], [], 12, [
      division("d1", { name: "Open longsword", pools: [pool(1, people(4, "a")), pool(2, people(4, "b"))] }),
    ]);
    const pages = buildPages(state, HERE);
    expect(kinds(pages)).toEqual(["rings", "upNext", "pools"]);
    const page = pages[2];
    expect(page.kind === "pools" && [page.division, page.part, page.pools.map((item) => item.name), page.columns.map((column) => column.label)]).toEqual([
      "Open longsword",
      null,
      ["Pool A", "Pool B"],
      ["W-L", "Clean-dirty"],
    ]);
  });

  it("puts at most four pool tables on a page, split evenly, and says which pools a page has", () => {
    const six = division("d1", { pools: [1, 2, 3, 4, 5, 6].map((number) => pool(number, people(4, `q${number}`))) });
    const pages = buildPages(withDivisions(six), HERE).filter((page) => page.kind === "pools");
    expect(pages.map((page) => page.kind === "pools" && [page.pools.length, page.part])).toEqual([
      [3, "Pool A to Pool C"],
      [3, "Pool D to Pool F"],
    ]);
    expect(POOLS_PER_PAGE).toBe(4);
    const four = division("d2", { pools: [1, 2, 3, 4].map((number) => pool(number, people(5, `r${number}`))) });
    expect(buildPages(withDivisions(four), HERE).filter((page) => page.kind === "pools")).toHaveLength(1);
  });

  it("puts fewer big pools on a page, so the rows stay readable", () => {
    const big = division("d1", { pools: [1, 2, 3, 4].map((number) => pool(number, people(8, `q${number}`))) });
    const pages = buildPages(withDivisions(big), HERE).filter((page) => page.kind === "pools");
    expect(pages.map((page) => page.kind === "pools" && page.pools.length)).toEqual([BIG_POOLS_PER_PAGE, BIG_POOLS_PER_PAGE]);
  });

  it("shows the bracket in place of the pool tables once the bracket is made", () => {
    const state = withDivisions(division("d1", { pools: [pool(1, people(4))], bracket: bracketOf(4) }));
    expect(divisionShowing(state.divisions[0], HERE)).toBe("bracket");
    const pages = buildPages(state, HERE);
    expect(kinds(pages)).toEqual(["rings", "bracket"]);
    const page = pages[1];
    expect(page.kind === "bracket" && [page.division, page.part, page.rounds.map((round) => round.name), page.bronze !== null, page.podium, page.final]).toEqual([
      "Open longsword",
      null,
      ["Semi-finals", "Final"],
      true,
      null,
      false,
    ]);
  });

  const shape = (sections: ReturnType<typeof bracketSections>) =>
    sections.map((section) => [section.key, section.label, section.ringNumber, section.rounds.map((round) => `${round.name}: ${round.matches.map((match) => match.slot).join(",")}`), section.bronze !== null]);

  it("fits a bracket of 8 on one page", () => {
    const sections = bracketSections(bracketOf(8));
    expect(shape(sections)).toEqual([["whole", null, 1, ["Quarter-finals: 0,1,2,3", "Semi-finals: 0,1", "Final: 0"], true]]);
  });

  it("shows a bracket of 16 on one ring as two halves and the closing rounds", () => {
    expect(shape(bracketSections(bracketOf(16)))).toEqual([
      ["half-1", "top half", 1, ["Round of 16: 0,1,2,3", "Quarter-finals: 0,1", "Semi-finals: 0"], false],
      ["half-2", "bottom half", 1, ["Round of 16: 4,5,6,7", "Quarter-finals: 2,3", "Semi-finals: 1"], false],
      ["closing", "closing rounds", 1, ["Semi-finals: 0,1", "Final: 0"], true],
    ]);
  });

  it("shows a bracket of 16 over three rings as each ring's part and the closing rounds", () => {
    const sections = bracketSections(bracketOf(16, {}, true, { rings: [1, 2, 3], closingRing: 1 }));
    expect(shape(sections)).toEqual([
      ["ring-1", "ring 1", 1, ["Round of 16: 0,1,2", "Quarter-finals: 0"], false],
      ["ring-2", "ring 2", 2, ["Round of 16: 3,4,5", "Quarter-finals: 2"], false],
      ["ring-3", "ring 3", 3, ["Round of 16: 6,7", "Quarter-finals: 3"], false],
      ["closing", "closing rounds", 1, ["Quarter-finals: 0,1,2,3", "Semi-finals: 0,1", "Final: 0"], true],
    ]);
  });

  it("cuts a ring's part again when it has more than four first-round matches", () => {
    const sections = bracketSections(bracketOf(32, {}, true, { rings: [2, 3], closingRing: 3 }));
    expect(sections.map((section) => [section.key, section.label, section.ringNumber])).toEqual([
      ["ring-2-1", "ring 2, 1 of 2", 2],
      ["ring-2-2", "ring 2, 2 of 2", 2],
      ["ring-3-1", "ring 3, 1 of 2", 3],
      ["ring-3-2", "ring 3, 2 of 2", 3],
      ["closing", "closing rounds", 3],
    ]);
  });

  it("splits a bracket of 64 into quarters... of quarters, with every match on some page and none crowded", () => {
    for (const plan of [{ rings: [1], closingRing: 1 }, { rings: [1, 2, 3], closingRing: 2 }, { rings: [1, 2, 3, 4, 5], closingRing: 1 }]) {
      for (const size of [16, 32, 64]) {
        const sections = bracketSections(bracketOf(size, {}, true, plan));
        const shown = new Set(sections.flatMap((section) => section.rounds.flatMap((round) => round.matches.map((match) => `${match.round}:${match.slot}`))));
        expect(shown.size, `${size} over ${plan.rings.join(",")}`).toBe(size - 1);
        for (const section of sections) for (const round of section.rounds) expect(round.matches.length).toBeLessThanOrEqual(4);
        expect(new Set(sections.map((section) => section.key)).size).toBe(sections.length);
        expect(sections.filter((section) => section.bronze !== null).map((section) => section.key)).toEqual(["closing"]);
      }
    }
    expect(bracketSections(bracketOf(64)).map((section) => section.label)).toEqual([
      "part 1 of 8", "part 2 of 8", "part 3 of 8", "part 4 of 8", "part 5 of 8", "part 6 of 8", "part 7 of 8", "part 8 of 8", "closing rounds",
    ]);
  });

  it("puts a big bracket's sections on pages of their own", () => {
    const pages = buildPages(withDivisions(division("d1", { bracket: bracketOf(32) })), HERE);
    expect(kinds(pages)).toEqual(["rings", "bracket", "bracket", "bracket", "bracket", "bracket"]);
    expect(new Set(pages.map((page) => page.key)).size).toBe(6);
  });

  it("carries the first three places once they are known, and whether they are final", () => {
    const placings = [1, 2, 3, 3, 5].map((place, index) => ({ place, shared: place === 3, fighter: person(`w${index}`, `Placed ${index}`) }));
    const done = division("d1", { bracket: bracketOf(4, {}, false), placings });
    const page = buildPages(withDivisions(done), HERE).find((item) => item.kind === "bracket");
    expect(page?.kind === "bracket" && [page.podium?.map((item) => item.place), page.final]).toEqual([[1, 2, 3, 3], false]);
  });

  it("keeps a final division up for ten minutes, then drops it", () => {
    const final = division("d1", { bracket: bracketOf(4), final: true, finalAt: HERE });
    expect(divisionShowing(final, HERE + FINAL_LINGER_MS - 1)).toBe("bracket");
    expect(divisionShowing(final, HERE + FINAL_LINGER_MS)).toBeNull();
    expect(kinds(buildPages(withDivisions(final), HERE + FINAL_LINGER_MS))).toEqual(["rings"]);
    const poolsOnly = division("d2", { pools: [pool(1, people(4))], final: true, finalAt: HERE });
    expect(divisionShowing(poolsOnly, HERE + 1)).toBe("pools");
    expect(divisionShowing(poolsOnly, HERE + FINAL_LINGER_MS)).toBeNull();
  });

  it("takes each running division in turn, pools first, then brackets", () => {
    const state = withDivisions(
      division("d1", { name: "Longsword", bracket: bracketOf(8) }),
      division("d2", { name: "Sabre", pools: [pool(1, people(4))] }),
      division("d3", { name: "Rapier" }),
    );
    const pages = buildPages(state, HERE);
    expect(pages.map((page) => (page.kind === "pools" || page.kind === "bracket" ? `${page.kind} ${page.division}` : page.kind))).toEqual(["rings", "pools Sabre", "bracket Longsword"]);
    // Every screen in the hall turns to the same page at the same moment.
    expect(pageIndexAt(pages.length, 24_000, 12)).toBe(2);
  });

  it("shows pool tables and brackets even when no ring has a match", () => {
    const state = publicState([ring(1)], [], 12, [division("d1", { pools: [pool(1, people(3))] })]);
    expect(kinds(buildPages(state, HERE))).toEqual(["pools"]);
  });

  it("keeps the tables as they were sent: rows, places and who is level", () => {
    const rows = [tableRow(VENN, 1, { wins: 2, values: ["2", "5"] }), tableRow(SOLBERG, 2, { tied: true }), tableRow(DARZI, 2, { tied: true, placedBy: null })];
    const state = withDivisions(division("d1", { pools: [pool(1, [VENN, SOLBERG, DARZI], { rows, done: 2 })] }));
    const page = buildPages(state, HERE).find((item) => item.kind === "pools");
    expect(page?.kind === "pools" && page.pools[0].rows).toEqual(rows);
  });

  it("shows a double elimination bracket of 8 as the winners bracket, the losers bracket and the grand final", () => {
    expect(shape(bracketSections(doubleBracketOf(8)))).toEqual([
      ["winners-whole", "winners bracket", 1, ["Winners quarter-finals: 0,1,2,3", "Winners semi-finals: 0,1", "Winners final: 0"], false],
      ["losers-whole", "losers bracket", 1, ["Losers round 1: 0,1", "Losers round 2: 0,1", "Losers round 3: 0", "Losers final: 0"], false],
      ["grand-final", "grand final", 1, ["Grand final: 0", "Grand final, second match: 0"], false],
    ]);
  });

  it("cuts a big double elimination bracket over two rings into each ring's part of both brackets", () => {
    const sections = bracketSections(doubleBracketOf(32, { rings: [1, 2], closingRing: 3 }));
    expect(sections.map((section) => [section.key, section.label, section.ringNumber])).toEqual([
      ["winners-ring-1-1", "winners bracket, ring 1, 1 of 2", 1],
      ["winners-ring-1-2", "winners bracket, ring 1, 2 of 2", 1],
      ["winners-ring-2-1", "winners bracket, ring 2, 1 of 2", 2],
      ["winners-ring-2-2", "winners bracket, ring 2, 2 of 2", 2],
      ["winners-closing", "winners bracket, closing rounds", 3],
      ["losers-ring-1", "losers bracket, ring 1", 1],
      ["losers-ring-2", "losers bracket, ring 2", 2],
      ["losers-closing", "losers bracket, closing rounds", 3],
      ["grand-final", "grand final", 3],
    ]);
    // Every match is on a page, and no page has more than four in a round.
    const losers = sections.filter((section) => section.key.startsWith("losers-"));
    const shown = new Set(losers.flatMap((section) => section.rounds.flatMap((round) => round.matches.map((match) => `${match.round}:${match.slot}`))));
    expect(shown.size).toBe(8 + 8 + 4 + 4 + 2 + 2 + 1 + 1);
    for (const section of sections) for (const round of section.rounds) expect(round.matches.length).toBeLessThanOrEqual(4);
  });

  it("lets a screen be fixed on the losers bracket or the grand final", () => {
    const state = withDivisions(division("d1", { bracket: doubleBracketOf(8) }));
    const losers = buildPages(state, HERE, { show: "section", divisionId: "d1", section: "losers-whole" });
    expect(losers.map((page) => page.kind === "bracket" && page.part)).toEqual(["losers bracket"]);
    const final = buildPages(state, HERE, { show: "section", divisionId: "d1", section: "grand-final" });
    expect(final.map((page) => page.kind === "bracket" && page.rounds.map((round) => round.name))).toEqual([["Grand final", "Grand final, second match"]]);
  });

  it("leaves the grand final's second match off once it is not needed", () => {
    const bracket = { ...doubleBracketOf(4), reset: null };
    expect(bracketSections(bracket).find((section) => section.key === "grand-final")?.rounds.map((round) => round.name)).toEqual(["Grand final"]);
  });

  it("keeps a finished bracket match's score and winner", () => {
    const semi = bracketMatch(4, 0, VENN, SOLBERG, { status: "finished", score: { red: 7, blue: 3 }, winner: "red" });
    const parts = bracketSections(bracketOf(4, { "4:0": semi }));
    expect(parts[0].rounds[0].matches[0]).toEqual(semi);
  });
});
