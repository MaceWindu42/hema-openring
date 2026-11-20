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
  busyRing,
  current,
  publicState,
  result,
  ring,
  waiting,
} from "@/test/public-fixtures";
import {
  ANNOUNCE_EACH_MS,
  CALL_LINGER_MS,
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
    expect(pages.map((page) => (page.kind === "upNext" ? `next ${page.rings.length}` : `rings ${page.rings.length}`))).toEqual(["rings 8", "next 4", "next 4"]);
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
