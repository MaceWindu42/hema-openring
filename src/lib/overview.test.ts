// What the overview screen shows: the ring tiles and how they are laid out,
// which page is up, and what is announced.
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
import { pickOnDeck } from "./queue";
import {
  ANNOUNCE_EACH_MS,
  CALL_LINGER_MS,
  FINAL_LINGER_MS,
  JUST_FINISHED_MS,
  OPEN_CALL_MS,
  PAGE_AREA,
  RESULT_LINGER_MS,
  TILE_LINES,
  TILE_SIZE,
  WINNER_ANNOUNCE_MS,
  announcementAt,
  announcementsAt,
  bracketSections,
  buildPages,
  callShowing,
  clockLabel,
  clockShown,
  divisionShowing,
  dueNext,
  finalCallText,
  heldShort,
  intoPages,
  pageIndexAt,
  packPools,
  poolCard,
  poolCardHeight,
  poolLayout,
  poolsPart,
  resultLine,
  ringsBetween,
  shortName,
  ringList,
  ringTile,
  stripHeight,
  tileLayout,
  tilesPerPage,
  treeWindows,
  type OverviewPage,
} from "./overview";

const NOW = 2_000_000;
const rings = (count: number) => Array.from({ length: count }, (_, index) => busyRing(index + 1));
const ringsPages = (pages: OverviewPage[]) => pages.flatMap((page) => (page.kind === "rings" ? [page] : []));

describe("laying out the ring tiles", () => {
  it("puts one to three rings side by side, larger than the smallest readable tile", () => {
    expect(tileLayout(1)).toMatchObject({ columns: 1, rows: 1 });
    expect(tileLayout(2)).toMatchObject({ columns: 2, rows: 1 });
    expect(tileLayout(3)).toMatchObject({ columns: 3, rows: 1 });
    for (const count of [1, 2, 3]) expect(tileLayout(count).scale).toBeGreaterThan(1.3);
  });

  it("uses the extra room of a few rings for more lines of who is next", () => {
    expect(tileLayout(3).lines).toBe(TILE_LINES);
    expect(tileLayout(12).lines).toBe(2);
  });

  it("shows the clubs and whole names on roomy tiles, and short names without clubs on the smallest", () => {
    expect(tileLayout(3)).toMatchObject({ clubs: true, wrap: true });
    expect(tileLayout(12)).toMatchObject({ clubs: false, wrap: false });
    expect(shortName("Kasimir Embergate")).toBe("K. Embergate");
    expect(shortName("Ana de la Cruz")).toBe("A. de la Cruz");
    expect(shortName("Solo")).toBe("Solo");
  });

  it("fits twelve rings on one page, four by three, every tile readable", () => {
    expect(tileLayout(12)).toMatchObject({ columns: 4, rows: 3 });
    expect(tileLayout(12).scale).toBeGreaterThanOrEqual(1);
    expect(tilesPerPage()).toBe(12);
  });

  it("has room for every tile, and a readable size, from 1 to 20 rings once paged", () => {
    for (let count = 1; count <= 20; count++) {
      const pages = intoPages(Array.from({ length: count }, (_, index) => index), tilesPerPage());
      expect(pages.flat()).toHaveLength(count);
      for (const page of pages) {
        const layout = tileLayout(page.length);
        expect(layout.columns * layout.rows).toBeGreaterThanOrEqual(page.length);
        expect(layout.scale).toBeGreaterThanOrEqual(1);
        // Never a row or a column with nothing in it.
        expect(layout.columns * (layout.rows - 1)).toBeLessThan(page.length);
      }
    }
  });

  it("uses one page up to twelve rings, and two only beyond that", () => {
    const pageCount = (count: number) => ringsPages(buildPages(publicState(rings(count)), NOW)).length;
    expect([1, 3, 8, 12, 13, 20].map(pageCount)).toEqual([1, 1, 1, 1, 2, 2]);
    const twenty = ringsPages(buildPages(publicState(rings(20)), NOW));
    expect(twenty.map((page) => page.tiles.length)).toEqual([10, 10]);
    expect(twenty.flatMap((page) => page.tiles.map((tile) => tile.number))).toEqual(Array.from({ length: 20 }, (_, index) => index + 1));
  });

  it("gives a chosen-rings screen only those tiles, larger", () => {
    const state = publicState(rings(12));
    const [page] = ringsPages(buildPages(state, NOW, { show: "rings", rings: [2, 5] }));
    expect(page.tiles.map((tile) => tile.number)).toEqual([2, 5]);
    expect(page.layout.scale).toBeGreaterThan(ringsPages(buildPages(state, NOW))[0].layout.scale);
  });

  it("still gives a grid for nothing at all", () => {
    expect(tileLayout(0)).toMatchObject({ columns: 1, rows: 1 });
  });

  it("is worked out for a 1080p screen, and the smallest tile is a sensible size", () => {
    expect(PAGE_AREA.width).toBeLessThanOrEqual(1920);
    expect(TILE_SIZE.width * 4).toBeLessThanOrEqual(PAGE_AREA.width);
  });
});

describe("splitting into pages", () => {
  it("splits evenly, not a full page and a scrap", () => {
    expect(intoPages([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 9).map((page) => page.length)).toEqual([5, 5]);
    expect(intoPages([], 9)).toEqual([]);
  });
});

describe("the who goes where strip", () => {
  it("lists the pair due next on every ring: the pair about to start, or the pair on deck", () => {
    const between = ring(1, { current: current("n1", VENN, SOLBERG, { started: false }), waiting: [waiting("w1", PIKE, DARZI)] });
    const busy = ring(2, { current: current("on2", ACHTERBERG, CARVALHO), waiting: [waiting("w2", PIKE, VENN, "Waiting for Rowan Pike, fighting on ring 1"), waiting("w3", DARZI, SOLBERG)] });
    expect(dueNext(between)).toEqual({ ringNumber: 1, red: VENN, blue: SOLBERG });
    // The held pair is passed over, as on the ring's own screens.
    expect(dueNext(busy)).toEqual({ ringNumber: 2, red: DARZI, blue: SOLBERG });
    expect(dueNext(busyRing(3))).toBeNull();
    expect(dueNext(ring(4))).toBeNull();
  });

  it("shows on the page when it fits beside readable tiles", () => {
    const some = (number: number) => ring(number, { current: current(`c${number}`, VENN, SOLBERG), waiting: [waiting(`w${number}`, PIKE, DARZI)] });
    const three = ringsPages(buildPages(publicState([1, 2, 3].map(some)), NOW))[0];
    expect(three.strip?.map((item) => item.ringNumber)).toEqual([1, 2, 3]);
    expect(three.layout.scale).toBeGreaterThanOrEqual(1);
    const eight = ringsPages(buildPages(publicState([1, 2, 3, 4, 5, 6, 7, 8].map(some)), NOW))[0];
    expect(eight.strip).toHaveLength(8);
    expect(eight.layout).toMatchObject({ columns: 4, rows: 2 });
  });

  it("gives way to the tiles when there is no room for both", () => {
    const some = (number: number) => ring(number, { current: current(`c${number}`, VENN, SOLBERG), waiting: [waiting(`w${number}`, PIKE, DARZI)] });
    const twelve = ringsPages(buildPages(publicState(Array.from({ length: 12 }, (_, index) => some(index + 1))), NOW))[0];
    expect(twelve.strip).toBeNull();
    expect(twelve.layout.scale).toBeGreaterThanOrEqual(1);
  });

  it("is left off when nobody is due anywhere", () => {
    expect(ringsPages(buildPages(publicState(rings(3)), NOW))[0].strip).toBeNull();
  });

  it("takes a heading and a line for every four pairs", () => {
    expect(stripHeight(0)).toBe(0);
    expect(stripHeight(4)).toBeLessThan(stripHeight(5));
    expect(stripHeight(5)).toBe(stripHeight(8));
  });
});

describe("a ring's tile", () => {
  it("shows a match under way as the main thing, with the next two pairs underneath", () => {
    const busy = ring(1, { current: current("on", VENN, SOLBERG), waiting: [waiting("w1", PIKE, DARZI), waiting("w2", ACHTERBERG, CARVALHO)] });
    const tile = ringTile(busy, NOW);
    expect(tile?.main).toMatchObject({ kind: "live", match: { id: "on" } });
    expect(tile?.lines.map((line) => [line.label, line.match.id])).toEqual([
      ["Next", "w1"],
      ["Then", "w2"],
    ]);
    expect(tile?.held).toBeNull();
  });

  it("uses the same queue rules as the rings: a held pair is not next, and the tile says why it waits", () => {
    const why = "Waiting for Rowan Pike, fighting on ring 2";
    const busy = ring(1, { current: current("on", VENN, SOLBERG), waiting: [waiting("w1", PIKE, DARZI, why), waiting("w2", ACHTERBERG, CARVALHO)] });
    const tile = ringTile(busy, NOW);
    expect(tile?.lines.map((line) => line.match.id)).toEqual(["w2"]);
    expect(tile?.held).toBe(why);
    // The same pairs pickOnDeck offers, given the same holds.
    const entries = busy.waiting.map((match) => ({ id: match.id, started: false, busy: match.waitingFor ? { side: "red" as const, name: "Rowan Pike", ringNumber: 2 } : null }));
    expect(pickOnDeck(entries, "on").map((match) => match.id)).toEqual(tile?.lines.map((line) => line.match.id));
  });

  it("shows the result just confirmed for a short while, with the next pair underneath", () => {
    const finishedAt = NOW - 5_000;
    const between = ring(1, {
      current: current("n", PIKE, DARZI, { started: false }),
      waiting: [waiting("w", ACHTERBERG, CARVALHO)],
      lastResult: result("r", 1, VENN, SOLBERG, { finishedAt }),
    });
    const early = ringTile(between, NOW);
    expect(early?.main).toMatchObject({ kind: "finished", result: { id: "r" } });
    expect(early?.lines.map((line) => [line.label, line.match.id])).toEqual([
      ["Next", "n"],
      ["Then", "w"],
    ]);
    // Then the next pair is the main thing, and the line underneath is the pair after.
    const later = ringTile(between, finishedAt + JUST_FINISHED_MS);
    expect(later?.main).toMatchObject({ kind: "next", match: { id: "n" } });
    expect(later?.lines.map((line) => [line.label, line.match.id])).toEqual([["Then", "w"]]);
  });

  it("goes straight to the pair being called when there is a final call", () => {
    const call = { side: "blue" as const, name: "Kaveh Darzi", startedAt: NOW - 1_000, endsAt: NOW + 59_000 };
    const between = ring(1, { current: current("n", PIKE, DARZI, { started: false, call }), lastResult: result("r", 1, VENN, SOLBERG, { finishedAt: NOW - 2_000 }) });
    expect(ringTile(between, NOW)?.main).toMatchObject({ kind: "next", match: { id: "n" } });
  });

  it("says why nothing can start when every waiting pair is held", () => {
    const why = "Waiting for Marit Solberg, resting between fights";
    const held = ring(1, { waiting: [waiting("w", VENN, SOLBERG, why)] });
    const tile = ringTile(held, NOW);
    expect(tile?.main).toMatchObject({ kind: "held", match: { waitingFor: why } });
    expect(tile?.held).toBeNull();
    expect(tile?.lines).toEqual([]);
  });

  it("keeps a ring's last result for a few minutes when nothing more is waiting, then the ring is idle", () => {
    const finishedAt = NOW - 10_000;
    const done = ring(1, { lastResult: result("r", 1, VENN, SOLBERG, { finishedAt }) });
    expect(ringTile(done, finishedAt + JUST_FINISHED_MS + 1)?.main.kind).toBe("finished");
    expect(ringTile(done, finishedAt + RESULT_LINGER_MS + 1)).toBeNull();
    expect(ringTile(ring(2), NOW)).toBeNull();
  });

  it("lists at most a few pairs underneath", () => {
    const many = ring(1, { current: current("on", VENN, SOLBERG), waiting: Array.from({ length: 9 }, (_, index) => waiting(`w${index}`, PIKE, DARZI)) });
    expect(ringTile(many, NOW)?.lines.map((line) => line.label)).toEqual(["Next", "Then", "Later", "Later"].slice(0, TILE_LINES));
  });

  it("puts idle rings on one quiet line instead of a tile each", () => {
    const state = publicState([busyRing(1), ring(2), busyRing(3), ring(4), ring(5), ring(6)]);
    const [page] = ringsPages(buildPages(state, NOW));
    expect(page.tiles.map((tile) => tile.number)).toEqual([1, 3]);
    expect(page.idle).toEqual([2, 4, 5, 6]);
    expect(ringList(page.idle)).toBe("Rings 2 and 4 to 6");
  });

  it("says why a pair waits in a few words, the ring first", () => {
    expect(heldShort("Waiting for Wren Cindershaw, fighting on ring 7")).toBe("Wren Cindershaw is on ring 7");
    expect(heldShort("Waiting for Marit Solberg, resting between fights")).toBe("Marit Solberg is resting");
    expect(heldShort("Waiting for Rowan Pike")).toBe("Waiting for Rowan Pike");
    expect(heldShort("Waiting for Marit Solberg, who needs the gear check at the ring")).toBe("Marit Solberg: gear check");
  });

  it("names rings plainly", () => {
    expect(ringList([4])).toBe("Ring 4");
    expect(ringList([7, 4])).toBe("Rings 4 and 7");
    expect(ringList([4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20])).toBe("Rings 4 to 20");
    expect(ringList([1, 3, 5, 6, 7, 8, 9])).toBe("Rings 1, 3 and 5 to 9");
    expect(ringList([1, 2])).toBe("Rings 1 and 2");
  });
});

describe("the page rotation", () => {
  it("is one page of ring tiles, with no separate up next page", () => {
    const state = publicState([busyRing(1), ring(2, { current: current("n2", VENN, SOLBERG, { started: false }), waiting: [waiting("w2", ACHTERBERG, CARVALHO)] }), busyRing(3)]);
    const pages = buildPages(state, NOW);
    expect(pages.map((page) => page.kind)).toEqual(["rings"]);
    expect(pages[0]).toMatchObject({ kind: "rings", layout: { columns: 3, rows: 1 } });
  });

  it("has no pages at all when no ring has anything on or waiting", () => {
    expect(buildPages(publicState([ring(1), ring(2)]), NOW)).toEqual([]);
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
    expect(clockLabel({ ...stopped, onHold: true, holdSince: 1_000 }, false, 135_000)).toBe("On hold for 2:14");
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

  it("adds a division's pools after the rings", () => {
    const state = publicState([busyRing(1), ring(2, { waiting: [waiting("w", VENN, SOLBERG)] })], [], 12, [
      division("d1", { name: "Open longsword", pools: [pool(1, people(4, "a")), pool(2, people(4, "b"))] }),
    ]);
    const pages = buildPages(state, HERE);
    expect(kinds(pages)).toEqual(["rings", "pools"]);
    const page = pages[1];
    expect(page.kind === "pools" && [page.division, page.part, page.pools.map((item) => item.name), page.columns.map((column) => column.label), page.stacks.length, page.clubs]).toEqual([
      "Open longsword",
      null,
      ["Pool A", "Pool B"],
      ["Win diff", "Clean diff"],
      2,
      true,
    ]);
  });

  it("fills a page with as many pools as fit by height, in two columns, with no card half empty", () => {
    // Four pools of five or six: two columns of two, on one page, without
    // the clubs, rather than two pages with them.
    const four = division("d1", { pools: [5, 6, 5, 5].map((size, index) => pool(index + 1, people(size, `q${index}`))) });
    const one = buildPages(withDivisions(four), HERE).filter((page) => page.kind === "pools");
    expect(one.map((page) => page.kind === "pools" && [page.stacks.map((stack) => stack.map((item) => item.name)), page.part, page.clubs])).toEqual([
      [[["Pool A", "Pool B"], ["Pool C", "Pool D"]], null, false],
    ]);
    // Two pools fit with their clubs, side by side.
    expect(poolLayout([5, 5])).toEqual({ pages: [[[0], [1]]], clubs: true });
    // Nine pools of five: four to a page, shared out evenly over three pages.
    const nine = division("d2", { pools: [1, 2, 3, 4, 5, 6, 7, 8, 9].map((number) => pool(number, people(5, `r${number}`))) });
    const three = buildPages(withDivisions(nine), HERE).filter((page) => page.kind === "pools");
    expect(three.map((page) => page.kind === "pools" && [page.pools.length, page.part])).toEqual([
      [3, "A to C"],
      [3, "D to F"],
      [3, "G to I"],
    ]);
  });

  it("names the pools on a page shortly", () => {
    expect(poolsPart("Pool A", "Pool D")).toBe("A to D");
    expect(poolsPart("North", "South")).toBe("North to South");
  });

  it("gives a very big pool a page of its own, its text shrunk to fit", () => {
    expect(poolCardHeight(30, false)).toBeGreaterThan(910);
    expect(packPools([poolCardHeight(30, false), poolCardHeight(4, false)])).toEqual([[[0]], [[1]]]);
    const big = division("d1", { pools: [pool(1, people(30, "z")), pool(2, people(4, "y"))] });
    const pages = buildPages(withDivisions(big), HERE).filter((page) => page.kind === "pools");
    expect(pages.map((page) => page.kind === "pools" && [page.pools.length, page.squeeze])).toEqual([
      [1, true],
      [1, false],
    ]);
  });

  it("marks who in a pool is fighting now", () => {
    const members = people(4, "f");
    const live = ring(2, { current: current("pm", members[0], members[2], { divisionId: "d1", stage: "Pool A" }) });
    const other = ring(3, { current: current("om", members[1], members[3], { divisionId: "d1", stage: "Pool B" }) });
    const card = poolCard(pool(1, members), division("d1"), [live, other]);
    expect(card.fighting).toEqual([members[0].id, members[2].id]);
    // Not yet started: not fighting.
    const waitingRing = ring(2, { current: current("pm", members[0], members[2], { divisionId: "d1", stage: "Pool A", started: false }) });
    expect(poolCard(pool(1, members), division("d1"), [waitingRing]).fighting).toEqual([]);
  });

  it("says a pool is finished, and who goes on when the division takes the same number from each pool", () => {
    const members = people(5, "g");
    const rows = members.map((fighter, index) => tableRow(fighter, index + 1, { fought: 4 }));
    const finished = pool(1, members, { rows, done: 10, total: 10 });
    expect(poolCard(finished, division("d1", { advancePerPool: 2 }), [])).toMatchObject({ finished: true, advancing: [members[0].id, members[1].id], levelAtCut: false });
    // Taking the best overall: nothing is said per pool.
    expect(poolCard(finished, division("d1", { advancePerPool: null }), [])).toMatchObject({ finished: true, advancing: null });
    // Not finished yet: nobody goes on yet.
    expect(poolCard({ ...finished, done: 9 }, division("d1", { advancePerPool: 2 }), [])).toMatchObject({ finished: false, advancing: null });
  });

  it("says when two people are level across the cut, and names only those clear of it", () => {
    const members = people(4, "h");
    const rows = [tableRow(members[0], 1), tableRow(members[1], 2, { tied: true }), tableRow(members[2], 2, { tied: true }), tableRow(members[3], 4)];
    const card = poolCard(pool(1, members, { rows, done: 6, total: 6 }), division("d1", { advancePerPool: 2 }), []);
    expect(card).toMatchObject({ levelAtCut: true, advancing: [members[0].id] });
  });

  it("marks a withdrawn person in their pool, and the next person goes on in their place", () => {
    const members = people(5, "w");
    const rows = members.map((fighter, index) => tableRow(fighter, index + 1, { fought: 4 }));
    const withdrawn = [members[1], people(1, "elsewhere")[0]];
    const card = poolCard(pool(1, members, { rows, done: 10, total: 10 }), division("d1", { advancePerPool: 2, withdrawn }), []);
    expect(card.withdrawn).toEqual([members[1].id]);
    expect(card.advancing).toEqual([members[0].id, members[2].id]);
    // A picture from an older version has no list: nobody is marked.
    expect(poolCard(pool(1, members), division("d1", { withdrawn: undefined }), []).withdrawn).toEqual([]);
    // The page carries the mark through.
    const pages = buildPages(withDivisions(division("d1", { pools: [pool(1, members, { rows, done: 6, total: 10 })], withdrawn })), HERE);
    const page = pages.find((item) => item.kind === "pools");
    expect(page?.kind === "pools" && page.pools[0].withdrawn).toEqual([members[1].id]);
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
    // The rings come round again after every two other pages.
    expect(kinds(pages)).toEqual(["rings", "bracket", "bracket", "rings", "bracket", "bracket", "rings", "bracket"]);
    expect(new Set(pages.map((page) => page.key)).size).toBe(8);
  });

  it("brings the rings round again after every two other pages, and not when there are only two", () => {
    const page = (kind: "rings" | "pools", key: string) => ({ kind, key }) as unknown as OverviewPage;
    const keys = (pages: OverviewPage[]) => pages.map((item) => item.key);
    expect(keys(ringsBetween([page("rings", "r"), page("pools", "a"), page("pools", "b")]))).toEqual(["r", "a", "b"]);
    expect(keys(ringsBetween([page("rings", "r"), page("pools", "a"), page("pools", "b"), page("pools", "c")]))).toEqual(["r", "a", "b", "r-again-2", "c"]);
    expect(keys(ringsBetween([page("pools", "a"), page("pools", "b"), page("pools", "c")]))).toEqual(["a", "b", "c"]);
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

  it("shows a bracket a few rounds at a time when it has too many rounds for one page", () => {
    expect(treeWindows(bracketOf(16).rounds)).toEqual([null]);
    const losers = doubleBracketOf(16).losers;
    expect(treeWindows(losers)).toEqual([
      { from: 0, to: 2, label: "Losers round 1 to losers round 3" },
      { from: 3, to: 5, label: "Losers round 4 to losers final" },
    ]);
    const state = withDivisions(division("d1", { bracket: doubleBracketOf(16) }));
    const pages = buildPages(state, HERE).filter((page) => page.kind === "bracket" && page.section === "losers-whole");
    expect(pages.map((page) => page.kind === "bracket" && [page.key, page.window?.from])).toEqual([
      ["bracket-d1-losers-whole", 0],
      ["bracket-d1-losers-whole-2", 3],
    ]);
    // A screen fixed on that part of the bracket shows both pages in turn.
    expect(buildPages(state, HERE, { show: "section", divisionId: "d1", section: "losers-whole" })).toHaveLength(2);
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
