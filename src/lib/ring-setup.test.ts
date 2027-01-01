import { describe, expect, it } from "vitest";
import { KITS, buildSteps, cardLines, cardTrouble, kitFor, missingWords, partWords, partsFor, readAnswers, ringState, screenAddress, startStepId, type RingsNow } from "./ring-setup";

// Rings given as [screens, connected screens].
const now = (rings: [number, number][], ringClashes: number[] = []): RingsNow => ({
  rings: rings.map(([screens, connectedScreens], index) => ({ number: index + 1, status: { screens, connectedScreens } })),
  ringClashes,
});

describe("the answers about each ring's kit", () => {
  it("are one for all, with the rings that differ", () => {
    const answers = readAnswers('{"all":"laptop","different":{"2":"tablet","x":"station","3":"toaster"}}');
    expect(answers).toEqual({ all: "laptop", different: { 2: "tablet" } });
    expect([kitFor(answers!, 1), kitFor(answers!, 2)]).toEqual(["laptop", "tablet"]);
  });

  it("are nothing when not saved or not understood", () => {
    expect(readAnswers(null)).toBeNull();
    expect(readAnswers("{")).toBeNull();
    expect(readAnswers('{"all":"toaster"}')).toBeNull();
  });
});

describe("the steps", () => {
  it("ask first, then take each ring in turn, then list them", () => {
    const ids = buildSteps(2, { all: "station", different: { 2: "tablet" } }).map((step) => step.id);
    expect(ids.slice(0, 4)).toEqual(["count", "kit", "network", "ring-1-plug"]);
    expect(ids).toContain("ring-1-tv");
    // A tablet has no TV to set up.
    expect(ids).not.toContain("ring-2-tv");
    expect(ids.at(-1)).toBe("finish");
  });

  it("have words, something to see and two causes of trouble for every kit", () => {
    for (const kit of KITS) {
      for (const part of partsFor(kit.id)) {
        const words = partWords(kit.id, part, 3, "http://192.168.1.10:3400");
        expect(words.lines.length).toBeGreaterThan(0);
        expect(words.see).not.toBe("");
        expect(words.trouble.length).toBeGreaterThanOrEqual(2);
      }
    }
  });
});

describe("which rings are ready", () => {
  it("is worked out from the screens that have joined", () => {
    const data = now([[1, 1], [1, 0], [0, 0], [2, 2]], [4]);
    expect([1, 2, 3, 4].map((ring) => ringState(data, ring))).toEqual(["joined", "away", "none", "clash"]);
    expect(missingWords("joined")).toBeNull();
    expect(missingWords("none")).toBe("No screen has joined yet");
  });

  it("opens at the first ring that is not ready", () => {
    expect(startStepId(now([[0, 0], [0, 0]]), false)).toBe("count");
    expect(startStepId(now([[0, 0], [0, 0]]), true)).toBe("ring-1-plug");
    expect(startStepId(now([[1, 1], [0, 0]]), false)).toBe("ring-2-plug");
    expect(startStepId(now([[1, 1], [1, 1]]), true)).toBe("finish");
  });
});

describe("the address to type on another device", () => {
  it("is the server's number when known, and never localhost", () => {
    expect(screenAddress("http://localhost:3400", "http://192.168.1.10:3400")).toEqual({ base: "http://192.168.1.10:3400", numbered: true });
    expect(screenAddress("http://localhost:3400", null).base).toBe("http://openring.local:3400");
    expect(screenAddress("http://127.0.0.1:3400", null).base).toBe("http://openring.local:3400");
    expect(screenAddress("", null).base).toBe("http://openring.local:3400");
    expect(screenAddress("http://openring.internal:3400", null).base).toBe("http://openring.internal:3400");
  });
});

describe("a ring's printed card", () => {
  it("leaves the event code off unless asked, and never puts it in an address", () => {
    const without = cardLines("laptop", 1, "http://192.168.1.10:3400", null).join(" ");
    expect(without).toContain("ask the organiser");
    expect(without).not.toContain("RING42");
    const withCode = cardLines("laptop", 1, "http://192.168.1.10:3400", "RING42");
    expect(withCode.join(" ")).toContain("Type the event code RING42");
    for (const line of withCode.filter((line) => line.includes("http"))) expect(line).not.toContain("RING42");
    expect(cardTrouble("station").length).toBeGreaterThan(1);
  });
});
