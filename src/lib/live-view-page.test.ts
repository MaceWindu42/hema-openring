// The live page's tabs: one card per ring for "Now", each ring's list for
// "Next", short result wording, every division with how far it has got,
// and "My fighters" (the next-match line and stars kept on the phone).
import { describe, expect, it } from "vitest";
import { ACHTERBERG, CARVALHO, DARZI, PIKE, SOLBERG, VENN, current, division, person, pool, publicState, result, ring, waiting } from "@/test/public-fixtures";
import {
  MOST_STARS,
  NO_MATCHES_WAITING,
  OLD_FOLLOW_KEY,
  STARS_KEY,
  divisionEntries,
  fighterDivisions,
  fighterMatches,
  finalCalls,
  finishShort,
  fightingNow,
  isWithdrawn,
  liveDayItems,
  loadStars,
  nextFor,
  resultWords,
  resultsFor,
  ringsNext,
  ringsNow,
  saveStars,
  startTab,
  tabFromUrl,
  tabHash,
  todayWindowText,
  todayWindows,
  toggleStar,
  whenText,
  type StoreLike,
} from "./live-view";

const BREKKE = person("p7", "Hanne Brekke");
const FERRO = person("p8", "Tomas Ferro");

// Ring 1 has nothing at all. Ring 2 has a match on, with two waiting.
// Ring 3 is between matches with the next one ready. Ring 4's only match is
// held for a fighter who is on ring 2. Ring 5's match is over but not
// confirmed.
const state = publicState(
  [
    ring(2, {
      current: current("on2", VENN, SOLBERG, { score: { red: 2, blue: 4 } }),
      waiting: [waiting("w2a", ACHTERBERG, CARVALHO), waiting("w2b", PIKE, ACHTERBERG), waiting("w2c", DARZI, PIKE)],
    }),
    ring(1),
    ring(3, { current: current("next3", DARZI, PIKE, { started: false }) }),
    ring(4, { waiting: [waiting("w4", CARVALHO, VENN, "Waiting for Aldous Venn, fighting on ring 2")] }),
    ring(5, {
      current: current("over5", BREKKE, FERRO, {
        score: { red: 9, blue: 1 },
        finishText: "Hanne Brekke (Red) wins by a 7 point lead",
        finish: { winner: "red", reason: "lead" },
      }),
    }),
  ],
  [result("f1", 2, DARZI, SOLBERG, { winner: "blue", score: { red: 4, blue: 12 }, finishedAt: 900 }), result("f2", 1, VENN, PIKE, { finishedAt: 1500 })],
);

describe("Now: one card per ring", () => {
  const cards = ringsNow(state);

  it("lists every ring exactly once, in ring order", () => {
    expect(cards.map((card) => card.ringNumber)).toEqual([1, 2, 3, 4, 5]);
    const twice = publicState([ring(2), ring(1), ring(2)]);
    expect(ringsNow(twice).map((card) => card.ringNumber)).toEqual([1, 2]);
  });

  it("gives a ring with nothing on and nothing waiting one quiet line", () => {
    expect(cards[0]).toEqual({ kind: "idle", ringNumber: 1, text: NO_MATCHES_WAITING });
    expect(NO_MATCHES_WAITING).toBe("No matches waiting");
  });

  it("says which bracket matches are still to come instead of no matches waiting (M9)", () => {
    const withBracket = publicState([{ ...ring(1), toCome: ["Final", "Bronze match"] }]);
    expect(ringsNow(withBracket)[0]).toEqual({ kind: "idle", ringNumber: 1, text: "Still to come: the final and the bronze match" });
  });

  it("shows a match that is on", () => {
    expect(cards[1]).toMatchObject({ kind: "on", ringNumber: 2 });
  });

  it("names the next pair of a ring between matches, and says why one is held", () => {
    expect(cards[2]).toMatchObject({ kind: "ready", text: "Next: Kaveh Darzi against Rowan Pike", call: null });
    expect(cards[3]).toMatchObject({ kind: "held", text: "Next: Ines Carvalho against Aldous Venn", why: "Waiting for Aldous Venn, fighting on ring 2" });
  });

  it("says a match the rules have ended is waiting for the table, with no clock", () => {
    expect(cards[4]).toMatchObject({ kind: "over", text: "Match over: Hanne Brekke wins by 8. Waiting for the table to confirm." });
  });

  it("words other endings shortly", () => {
    const base = { red: PIKE, blue: DARZI, score: { red: 3, blue: 3 }, finishText: "x" };
    expect(finishShort({ ...base, finish: { winner: "draw", reason: "time" } })).toBe("A draw, 3 to 3");
    expect(finishShort({ ...base, finish: { winner: "blue", reason: "suddenDeath" } })).toBe("Kaveh Darzi wins in sudden death");
    expect(finishShort({ ...base, finish: { winner: "doubleLoss", reason: "doubleLimit" } })).toBe("Both fighters lose");
    // A picture from an older server has only the long words.
    expect(finishShort({ ...base, finishText: "Rowan Pike (Red) wins by a 7 point lead" })).toBe("Rowan Pike (Red) wins by a 7 point lead");
  });

  it("puts out a final call for the person called", () => {
    const called = publicState([ring(1, { current: current("c", PIKE, DARZI, { started: false, call: { side: "blue", name: "Kaveh Darzi", startedAt: 1, endsAt: 2 } }) })]);
    expect(ringsNow(called)[0]).toMatchObject({ kind: "ready", call: "Final call for Kaveh Darzi" });
    expect(finalCalls(called)).toEqual([{ ringNumber: 1, name: "Kaveh Darzi", text: "Final call: Kaveh Darzi to ring 1" }]);
  });

  it("picks out the people fighting now, and not a match that is over", () => {
    expect([...fightingNow(state)].sort()).toEqual([VENN.id, SOLBERG.id].sort());
  });
});

describe("Next: each ring's list", () => {
  it("lists every ring, on deck first, and says how many more there are", () => {
    const lists = ringsNext(state, 2);
    expect(lists.map((item) => item.ringNumber)).toEqual([1, 2, 3, 4, 5]);
    expect(lists[0].items).toEqual([]);
    expect(lists[1].items.map((item) => [item.match.id, item.onDeck])).toEqual([
      ["w2a", true],
      ["w2b", false],
    ]);
    expect(lists[1].more).toBe(1);
    // The match about to start is on deck, not the match on now.
    expect(lists[2].items.map((item) => item.match.id)).toEqual(["next3"]);
    expect(lists[3].items[0].held).toBe("Waiting for Aldous Venn, fighting on ring 2");
    // A held pair is never on deck: the ring passes over it.
    expect(lists[3].items[0].onDeck).toBe(false);
    const held = publicState([ring(1, { waiting: [waiting("h", PIKE, DARZI, "Waiting for Rowan Pike, fighting on ring 2"), waiting("free", VENN, SOLBERG)] })]);
    expect(ringsNext(held)[0].items.map((item) => [item.match.id, item.onDeck])).toEqual([
      ["h", false],
      ["free", true],
    ]);
    expect(ringsNext(state, 0)[1].items).toHaveLength(3);
  });
});

describe("Results: short wording", () => {
  it("says who beat whom, the winner's score first", () => {
    expect(resultWords(result("a", 1, person("x", "Marit Solberg"), person("y", "Freya Lindqvist"), { winner: "blue", score: { red: 4, blue: 12 } }))).toEqual({
      line: "Freya Lindqvist beat Marit Solberg 12 to 4",
      tag: null,
    });
  });

  it("adds a word for sudden death or a forfeit, and leaves a forfeit's score out", () => {
    expect(resultWords(result("a", 1, PIKE, DARZI, { reason: "suddenDeath", score: { red: 5, blue: 4 } }))).toEqual({ line: "Rowan Pike beat Kaveh Darzi 5 to 4", tag: "Sudden death" });
    expect(resultWords(result("a", 1, PIKE, DARZI, { reason: "forfeit", score: { red: 0, blue: 0 } }))).toEqual({ line: "Rowan Pike beat Kaveh Darzi", tag: "Forfeit" });
  });

  it("words a draw and a double loss", () => {
    expect(resultWords(result("a", 1, PIKE, DARZI, { winner: "draw", reason: "time", score: { red: 3, blue: 3 } })).line).toBe("Rowan Pike and Kaveh Darzi drew 3 to 3");
    expect(resultWords(result("a", 1, PIKE, DARZI, { winner: "doubleLoss", reason: "doubleLimit", score: { red: 2, blue: 1 } }))).toEqual({
      line: "Rowan Pike and Kaveh Darzi both lost, 2 to 1",
      tag: "Doubles limit",
    });
  });

  it("lists results newest first, for one division or all", () => {
    expect(resultsFor(state, null).map((item) => item.id)).toEqual(["f2", "f1"]);
    expect(resultsFor(state, "elsewhere")).toEqual([]);
  });
});

describe("Brackets: every division", () => {
  it("lists divisions not started yet, with a plain status", () => {
    const withAll = {
      ...publicState([], [], 12, [division("pools", { name: "Open longsword", pools: [pool(1, [PIKE, DARZI, VENN], { done: 1 })] })]),
      allDivisions: [
        { id: "elim", name: "Sabre", format: "Elimination only" },
        { id: "pools", name: "Open longsword", format: "Pools, then elimination" },
        { id: "fresh", name: "Rapier", format: "Pools only" },
      ],
    };
    expect(divisionEntries(withAll).map((entry) => [entry.name, entry.status])).toEqual([
      ["Sabre", "Bracket not drawn yet"],
      ["Open longsword", "Pools under way"],
      ["Rapier", "Pools not drawn yet"],
    ]);
  });

  it("still lists drawn divisions from an older server with no full list", () => {
    const older = publicState([], [], 12, [division("d", { name: "Open longsword", pools: [pool(1, [PIKE, DARZI], { done: 1, total: 1 })] })]);
    expect(divisionEntries(older).map((entry) => entry.status)).toEqual(["Pools finished, bracket not drawn yet"]);
  });
});

describe("My fighters: when and where they fight next", () => {
  it("says a person is on now", () => {
    expect(nextFor(state, SOLBERG.id)).toEqual({ text: "On now on ring 2", tone: "on", ringNumber: 2 });
  });

  it("counts the matches before theirs, the one on now included", () => {
    // Achterberg is first in line on ring 2, behind the match on now.
    expect(nextFor(state, ACHTERBERG.id)).toEqual({ text: "Ring 2, 1 match before theirs", tone: "soon", ringNumber: 2 });
    expect(nextFor(state, PIKE.id).text).toBe("Next on ring 3");
    const later = publicState([ring(3, { current: current("c", VENN, SOLBERG), waiting: [waiting("a", PIKE, DARZI), waiting("b", ACHTERBERG, CARVALHO)] })]);
    expect(nextFor(later, CARVALHO.id)).toEqual({ text: "Ring 3, 2 matches before theirs", tone: "later", ringNumber: 3 });
  });

  it("gives no place in a pool before any match in it is fought", () => {
    const fresh = publicState([ring(1)], [], 12, [division("d", { pools: [pool(1, [PIKE, DARZI, VENN])] })]);
    expect(fighterDivisions(fresh, DARZI.id)[0].pool?.standing).toBe("In Pool A, with 2 others");
  });

  it("says plainly when nothing is waiting", () => {
    expect(nextFor(publicState([ring(1)]), PIKE.id).text).toBe("No match waiting just now");
  });

  it("says only 'Withdrawn' for a person who withdrew from everything", () => {
    const out = publicState([ring(1)], [], 12, [
      division("d", { pools: [pool(1, [PIKE, DARZI, VENN])], withdrawn: [PIKE] }),
      division("e", { withdrawn: [DARZI] }),
    ]);
    expect(nextFor(out, PIKE.id)).toEqual({ text: "Withdrawn", tone: "withdrawn", ringNumber: null });
    expect(isWithdrawn(out, DARZI.id)).toBe(false);
    expect(isWithdrawn(out, VENN.id)).toBe(false);
  });
});

describe("tabs and the address", () => {
  it("reads the tab from the hash or from ?tab=, the query first", () => {
    expect(tabFromUrl({ search: "", hash: "#next" })).toBe("next");
    expect(tabFromUrl({ search: "?tab=results", hash: "" })).toBe("results");
    expect(tabFromUrl({ search: "?tab=brackets", hash: "#next" })).toBe("brackets");
    expect(tabFromUrl({ search: "", hash: "#my-fighters" })).toBe("mine");
    expect(tabFromUrl({ search: "?tab=My%20Fighters", hash: "" })).toBe("mine");
    expect(tabFromUrl({ search: "", hash: "#nonsense" })).toBeNull();
  });

  it("opens on the address's tab, else the one last used, else Now", () => {
    expect(startTab({ search: "", hash: "#next" }, "results")).toBe("next");
    expect(startTab({ search: "", hash: "" }, "results")).toBe("results");
    expect(startTab({ search: "", hash: "" }, null)).toBe("now");
    expect(startTab({ search: "", hash: "" }, "garbage")).toBe("now");
  });

  it("writes a short hash for each tab that reads back the same", () => {
    for (const tab of ["now", "next", "results", "brackets", "mine"] as const) expect(tabFromUrl({ search: "", hash: tabHash(tab) })).toBe(tab);
    expect(tabHash("mine")).toBe("#my-fighters");
  });
});

// A stand-in for the phone's storage, kept between "reloads".
function memoryStore(): StoreLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, String(value)),
    removeItem: (key) => void data.delete(key),
  };
}

describe("stars kept on the phone", () => {
  it("survive a reload", () => {
    const store = memoryStore();
    let stars = toggleStar([], PIKE).stars;
    stars = toggleStar(stars, SOLBERG).stars;
    expect(saveStars(store, stars)).toBe(true);
    // A reload: nothing in memory, only what the phone kept.
    expect(loadStars(store)).toEqual([PIKE, SOLBERG]);
    stars = toggleStar(loadStars(store), PIKE).stars;
    saveStars(store, stars);
    expect(loadStars(store)).toEqual([SOLBERG]);
  });

  it("stop at the most a phone can star", () => {
    let stars = [person("a", "A"), person("b", "B"), person("c", "C"), person("d", "D"), person("e", "E")];
    expect(stars).toHaveLength(MOST_STARS);
    const more = toggleStar(stars, PIKE);
    expect(more.full).toBe(true);
    expect(more.stars).toHaveLength(MOST_STARS);
    stars = toggleStar(stars, stars[0]).stars;
    expect(toggleStar(stars, PIKE).full).toBe(false);
  });

  it("bring over the one person the page used to follow", () => {
    const store = memoryStore();
    store.setItem(OLD_FOLLOW_KEY, PIKE.id);
    expect(loadStars(store)).toEqual([{ id: PIKE.id, name: "", club: "" }]);
    saveStars(store, [PIKE]);
    expect(store.data.has(OLD_FOLLOW_KEY)).toBe(false);
  });

  it("come back empty from garbled storage, or storage that refuses", () => {
    const store = memoryStore();
    store.setItem(STARS_KEY, "{not json");
    expect(loadStars(store)).toEqual([]);
    store.setItem(STARS_KEY, JSON.stringify([{ id: 4 }, null, { id: "p5", name: "Rowan Pike" }, { id: "p5", name: "again" }]));
    expect(loadStars(store)).toEqual([{ id: "p5", name: "Rowan Pike", club: "" }]);
    const refusing: StoreLike = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("denied");
      },
      removeItem: () => {},
    };
    expect(loadStars(refusing)).toEqual([]);
    expect(saveStars(refusing, [PIKE])).toBe(false);
    expect(loadStars(null)).toEqual([]);
  });
});


describe("the live page's day picker", () => {
  const days = [
    { id: "day-1", name: "Day 1", date: "2026-11-25" },
    { id: "day-2", name: "Day 2", date: "2026-11-26" },
  ];
  it("shows each day once, the running day marked as today", () => {
    expect(liveDayItems({ days, currentDayId: "day-1" })).toEqual([
      { id: "today", label: "Day 1 (today)" },
      { id: "day-2", label: "Day 2" },
    ]);
    expect(liveDayItems({ days, currentDayId: "day-2" })).toEqual([
      { id: "day-1", label: "Day 1" },
      { id: "today", label: "Day 2 (today)" },
    ]);
  });

  it("shows nothing on a one-day event", () => {
    expect(liveDayItems({ days: [days[0]], currentDayId: "day-1" })).toEqual([]);
  });
});

describe("rough times", () => {
  // Ring 3: Venn and Solberg on now, then Pike and Darzi (on deck, so no
  // time), then two more with times.
  const timed = publicState([
    ring(3, {
      current: current("c", VENN, SOLBERG),
      waiting: [waiting("a", PIKE, DARZI), { ...waiting("b", ACHTERBERG, CARVALHO), stage: "Pool A", about: "11:40" }, { ...waiting("d", CARVALHO, PIKE), stage: "Pool A", about: "11:55" }],
    }),
  ]);

  it("adds the rough time to where a person fights next, never for the match on deck", () => {
    expect(nextFor(timed, CARVALHO.id)).toEqual({ text: "Ring 3, 2 matches before theirs, about 11:40", tone: "later", ringNumber: 3, about: "11:40" });
    expect(nextFor(timed, DARZI.id).text).toBe("Ring 3, 1 match before theirs");
    // The Next tab puts "On deck" on Pike and Darzi's match, which has no time.
    const list = ringsNext(timed, 0)[0].items;
    expect(list.find((item) => item.onDeck)?.match.id).toBe("a");
  });

  it("gathers a person's matches still to come today by division and pool", () => {
    const windows = todayWindows(fighterMatches(timed, CARVALHO.id));
    expect(windows.map(todayWindowText)).toEqual(["Open longsword, Pool A: 2 matches on ring 3, about 11:40 to 11:55"]);
    const pike = todayWindows(fighterMatches(timed, PIKE.id)).map(todayWindowText);
    // His first is on deck: no time for it.
    expect(pike).toEqual(["Open longsword, Matches: 1 match on ring 3", "Open longsword, Pool A: 1 match on ring 3, about 11:55"]);
  });

  // The second waiting match's time has come round already: "soon", not
  // a blank between the match on deck and a timed one.
  const soonish = publicState([
    ring(3, {
      current: current("c", VENN, SOLBERG),
      waiting: [waiting("a", PIKE, DARZI), { ...waiting("b", ACHTERBERG, CARVALHO), stage: "Pool A", soon: true }, { ...waiting("d", CARVALHO, PIKE), stage: "Pool A", about: "11:55" }],
    }),
  ]);

  it("says soon for a match whose rough time has come round, and nothing for the match on deck", () => {
    const list = ringsNext(soonish, 0)[0].items;
    expect(list.map((item) => (item.onDeck ? "on deck" : whenText(item.match)))).toEqual(["on deck", "soon", "about 11:55"]);
    expect(nextFor(soonish, ACHTERBERG.id).text).toBe("Ring 3, 2 matches before theirs, soon");
    expect(todayWindows(fighterMatches(soonish, CARVALHO.id)).map(todayWindowText)).toEqual(["Open longsword, Pool A: 2 matches on ring 3, the first soon, the last about 11:55"]);
    expect(todayWindows(fighterMatches(soonish, ACHTERBERG.id)).map(todayWindowText)).toEqual(["Open longsword, Pool A: 1 match on ring 3, soon"]);
    // A time wins over "soon" if a picture ever had both.
    expect(whenText({ ...waiting("x", PIKE, DARZI), about: "12:00", soon: true })).toBe("about 12:00");
  });

  it("words a window whose first match has no time", () => {
    expect(todayWindowText({ division: "Rapier", label: "Pool B", rings: [1, 2], count: 3, first: null, last: "12:10" })).toBe("Rapier, Pool B: 3 matches on rings 1 and 2, the first soon, the last about 12:10");
    expect(todayWindowText({ division: "Rapier", label: "Bracket", rings: [1], count: 2, first: "12:00", last: "12:00" })).toBe("Rapier, Bracket: 2 matches on ring 1, from about 12:00");
  });
});
