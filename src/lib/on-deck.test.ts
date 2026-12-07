import { describe, expect, it } from "vitest";
import { NO_MORE_MATCHES, callUpLines, idleRingWords, nextInCorner, nextUpShort, pairText, pairWhere, scoreboardOnDeck } from "./on-deck";

const pair = (red: string, blue: string, stage: string | null = null, division = "Open longsword") => ({ division, stage, red: { name: red }, blue: { name: blue } });
const PIKE = pair("Rowan Pike", "Kaveh Darzi", "Pool B");
const STORM = pair("Linnea Storm", "Oscar Whitlow", "Pool B");
const busy = { side: "red" as const, name: "Ines Carvalho", ringNumber: 2 };

describe("naming a pair", () => {
  it("gives both names and the pool or bracket round", () => {
    expect(pairText(PIKE, "Open longsword")).toBe("Rowan Pike against Kaveh Darzi (Pool B)");
    expect(pairText(pair("A", "B", "Quarter-final"), "Open longsword")).toBe("A against B (Quarter-final)");
  });

  it("gives just the names for a match added by hand in the division being fought", () => {
    expect(pairText(pair("A", "B"), "Open longsword")).toBe("A against B");
  });

  it("adds the division when it is not the one being fought now", () => {
    expect(pairText(PIKE, "Sabre")).toBe("Rowan Pike against Kaveh Darzi (Open longsword, Pool B)");
    expect(pairText(pair("A", "B"), null)).toBe("A against B (Open longsword)");
  });
});

describe("the strip on the scoreboard while a match is on", () => {
  it("names the pair on deck", () => {
    expect(scoreboardOnDeck({ onDeck: PIKE, queued: 3 }, "Open longsword")).toBe("On deck: Rowan Pike against Kaveh Darzi (Pool B)");
  });

  it("says so when the matches still listed are all waiting for a busy fighter", () => {
    expect(scoreboardOnDeck({ onDeck: null, queued: 2 }, "Open longsword")).toBe("On deck: the next match here is waiting for a fighter who is on another ring");
  });

  it("says there are no more matches when nothing is queued", () => {
    expect(scoreboardOnDeck({ onDeck: null, queued: 0 }, "Open longsword")).toBe("No more matches on this ring");
    expect(NO_MORE_MATCHES).toBe("No more matches on this ring");
  });
});

describe("the two lines on the scorekeeper's screen", () => {
  it("name who is on deck and who is after that", () => {
    expect(callUpLines({ onDeck: PIKE, afterThat: STORM, upcoming: [{}, {}] }, "Open longsword")).toEqual([
      "On deck: Rowan Pike against Kaveh Darzi (Pool B)",
      "After that: Linnea Storm against Oscar Whitlow (Pool B)",
    ]);
  });

  it("say there are no more matches when nothing is queued", () => {
    expect(callUpLines({ onDeck: null, afterThat: null, upcoming: [] }, "Open longsword")).toEqual(["No more matches on this ring"]);
  });

  it("say so when only one match is left after the current one", () => {
    expect(callUpLines({ onDeck: PIKE, afterThat: null, upcoming: [{}] }, "Open longsword")).toEqual([
      "On deck: Rowan Pike against Kaveh Darzi (Pool B)",
      "After that: no more matches on this ring",
    ]);
  });

  it("keep the plain explanation when a pair is being passed over", () => {
    expect(callUpLines({ onDeck: PIKE, afterThat: null, upcoming: [{ busy }, {}] }, "Open longsword")).toEqual([
      "On deck: Rowan Pike against Kaveh Darzi (Pool B)",
      "After that: nobody yet. Waiting for Ines Carvalho, fighting on ring 2. That match keeps its place.",
    ]);
    expect(callUpLines({ onDeck: null, afterThat: null, upcoming: [{ busy }] }, "Open longsword")).toEqual([
      "On deck: nobody yet. Waiting for Ines Carvalho, fighting on ring 2. That match keeps its place.",
    ]);
  });

  it("do not mention a pair that is being passed over when two others can follow", () => {
    expect(callUpLines({ onDeck: PIKE, afterThat: STORM, upcoming: [{ busy }, {}, {}] }, "Open longsword")).toHaveLength(2);
  });
});

describe("a ring whose list is empty while bracket matches are still to come", () => {
  const toCome = ["Final", "Bronze match"];

  it("names them on the scoreboard instead of saying there are no more matches", () => {
    expect(scoreboardOnDeck({ onDeck: null, queued: 0, toCome }, "Open longsword")).toBe("Still to come: the final and the bronze match");
    expect(scoreboardOnDeck({ onDeck: null, queued: 0, toCome: [] }, "Open longsword")).toBe(NO_MORE_MATCHES);
  });

  it("names them on the scorekeeper's screen", () => {
    expect(callUpLines({ onDeck: null, afterThat: null, upcoming: [], toCome }, "Open longsword")).toEqual([
      "On deck: to be decided. Still to come here: the final and the bronze match.",
    ]);
    expect(callUpLines({ onDeck: STORM, afterThat: null, upcoming: [{}], toCome }, "Open longsword")).toEqual([
      "On deck: Linnea Storm against Oscar Whitlow (Pool B)",
      "After that: the final and the bronze match, once the fighters are known",
    ]);
  });

  it("words an empty ring's screen", () => {
    expect(idleRingWords(toCome)).toEqual({ title: "More matches to come", detail: "Still to come here: the final and the bronze match. Each appears once its fighters are known." });
    expect(idleRingWords([])).toEqual({ title: NO_MORE_MATCHES, detail: null });
  });
});

describe("where a pair fights", () => {
  it("gives the pool or round, with the division only when it is not the one being fought", () => {
    expect(pairWhere(PIKE, "Open longsword")).toBe("Pool B");
    expect(pairWhere(PIKE, "Sabre")).toBe("Open longsword, Pool B");
    expect(pairWhere(pair("A", "B"), "Open longsword")).toBeNull();
  });
});

describe("who is next in each corner", () => {
  const clubbed = {
    division: "Open longsword",
    stage: "Pool B",
    red: { name: "Rowan Pike", club: "Ironwood Fencing Guild" },
    blue: { name: "Kaveh Darzi", club: "  " },
  };

  it("gives the name and club of the fighter in that corner of the pair on deck", () => {
    expect(nextInCorner(clubbed, "red")).toEqual({ name: "Rowan Pike", club: "Ironwood Fencing Guild" });
  });

  it("gives no club for a fighter with none, and nothing with no pair on deck", () => {
    expect(nextInCorner(clubbed, "blue")).toEqual({ name: "Kaveh Darzi", club: "" });
    expect(nextInCorner(PIKE, "blue")).toEqual({ name: "Kaveh Darzi", club: "" });
    expect(nextInCorner(null, "red")).toBeNull();
  });
});

describe("the corner cards' words on the scorekeeper's screen when nobody is on deck", () => {
  const rest = { side: "blue" as const, name: "Wren Hollis", until: 0 };

  it("say nothing when a pair is on deck: the cards name them", () => {
    expect(nextUpShort({ onDeck: PIKE, afterThat: null, upcoming: [{}] })).toBeNull();
  });

  it("say why nobody is on deck, in the overview's short words", () => {
    expect(nextUpShort({ onDeck: null, afterThat: null, upcoming: [{ busy }] })).toEqual(["Next: nobody yet", "Ines Carvalho is on ring 2"]);
    expect(nextUpShort({ onDeck: null, afterThat: null, upcoming: [{}], resting: [{ rest }] })).toEqual(["Next: nobody yet", "Wren Hollis is resting"]);
    expect(nextUpShort({ onDeck: null, afterThat: null, upcoming: [{}] })).toEqual(["Next: nobody yet", "The others cannot start yet"]);
  });

  it("name the bracket matches still to come, or say there are no more matches", () => {
    expect(nextUpShort({ onDeck: null, afterThat: null, upcoming: [], toCome: ["Final"] })).toEqual(["Next: to be decided", "Still to come: the final"]);
    expect(nextUpShort({ onDeck: null, afterThat: null, upcoming: [] })).toEqual(["Next: nobody", "No more matches here"]);
  });

  it("give the same reason as the full lines behind the last entry button", () => {
    const view = { onDeck: null, afterThat: null, upcoming: [{}], resting: [{ rest }] };
    expect(callUpLines(view, "Open longsword")[0]).toContain("Waiting for Wren Hollis, resting between fights");
  });
});
