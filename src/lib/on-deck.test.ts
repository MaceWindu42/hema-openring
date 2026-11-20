import { describe, expect, it } from "vitest";
import { NO_MORE_MATCHES, callUpLines, pairText, scoreboardOnDeck } from "./on-deck";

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
