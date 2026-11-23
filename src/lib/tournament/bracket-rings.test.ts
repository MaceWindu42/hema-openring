import { describe, expect, it } from "vitest";
import { describeRingPlan, readRingPlan, ringForMatch, sectionOfLosersMatch, sectionOfMatch, sectionPerSlot, sectionsOfFirstRound, type BracketRingPlan } from "./bracket-rings";
import { losersMatchCount, losersRoundCount } from "./double-elimination";

const plan = (rings: number[], closingRing = rings[0]): BracketRingPlan => ({ rings, closingRing });
const match = (roundOf: number, index: number, stage: "bracket" | "bronze" = "bracket") => ({ part: "winners" as const, stage, roundOf, index });

// Every match of a bracket of this size, round by round, with its ring.
function ringsOf(p: BracketRingPlan, size: number): Record<number, number[]> {
  const out: Record<number, number[]> = {};
  for (let roundOf = size; roundOf >= 2; roundOf /= 2) {
    out[roundOf] = Array.from({ length: roundOf / 2 }, (_, index) => ringForMatch(p, size, match(roundOf, index)));
  }
  return out;
}

describe("sections of the first round", () => {
  it("cuts 16 over 3 rings into 3, 3 and 2 matches, top to bottom", () => {
    expect(sectionsOfFirstRound(16, 3)).toEqual([0, 0, 0, 1, 1, 1, 2, 2]);
    expect(sectionPerSlot(16, 3)).toEqual([0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 2, 2, 2, 2]);
  });

  it("is contiguous and even for any size and number of rings", () => {
    for (const size of [2, 4, 8, 16, 32, 64]) {
      for (let rings = 1; rings <= 12; rings++) {
        const sections = sectionsOfFirstRound(size, rings);
        expect(sections).toHaveLength(size / 2);
        const counts = new Map<number, number>();
        sections.forEach((section, index) => {
          if (index > 0) expect(section - sections[index - 1]).toBeGreaterThanOrEqual(0);
          if (index > 0) expect(section - sections[index - 1]).toBeLessThanOrEqual(1);
          counts.set(section, (counts.get(section) ?? 0) + 1);
        });
        expect(counts.size).toBe(Math.min(rings, size / 2));
        expect(Math.max(...counts.values()) - Math.min(...counts.values())).toBeLessThanOrEqual(1);
      }
    }
  });

  it("never makes more sections than the first round has matches", () => {
    expect(sectionsOfFirstRound(4, 3)).toEqual([0, 1]);
    expect(sectionsOfFirstRound(2, 5)).toEqual([0]);
  });
});

describe("the ring for each match", () => {
  it("spreads 16 over 3 rings: early rounds by section, joins and the closing rounds on the closing ring", () => {
    expect(ringsOf(plan([1, 2, 3]), 16)).toEqual({
      16: [1, 1, 1, 2, 2, 2, 3, 3],
      // The second quarter-final joins rings 1 and 2.
      8: [1, 1, 2, 3],
      4: [1, 1],
      2: [1],
    });
    expect(ringsOf(plan([1, 2, 3], 4), 16)).toEqual({ 16: [1, 1, 1, 2, 2, 2, 3, 3], 8: [1, 4, 2, 3], 4: [4, 4], 2: [4] });
  });

  it("gives each of 4 rings a quarter, and each of 2 rings a half with its semi-final", () => {
    expect(ringsOf(plan([5, 6, 7, 8], 5), 16)).toEqual({ 16: [5, 5, 6, 6, 7, 7, 8, 8], 8: [5, 6, 7, 8], 4: [5, 5], 2: [5] });
    expect(ringsOf(plan([2, 3], 1), 16)).toEqual({ 16: [2, 2, 2, 2, 3, 3, 3, 3], 8: [2, 2, 3, 3], 4: [2, 3], 2: [1] });
  });

  it("keeps the whole bracket on one ring, with the final and bronze on the closing ring if it differs", () => {
    expect(ringsOf(plan([2]), 8)).toEqual({ 8: [2, 2, 2, 2], 4: [2, 2], 2: [2] });
    expect(ringsOf(plan([2], 1), 8)).toEqual({ 8: [2, 2, 2, 2], 4: [2, 2], 2: [1] });
    expect(ringForMatch(plan([2], 1), 8, match(4, 0, "bronze"))).toBe(1);
  });

  it("puts the bronze match on the closing ring", () => {
    expect(ringForMatch(plan([1, 2, 3], 3), 16, match(4, 0, "bronze"))).toBe(3);
  });

  it("keeps a match on a ring only when both of its feeders came from that ring's section", () => {
    for (const rings of [[1, 2, 3], [1, 2], [1, 2, 3, 4, 5]]) {
      const size = 32;
      for (let roundOf = size / 2; roundOf >= 4; roundOf /= 2) {
        for (let index = 0; index < roundOf / 2; index++) {
          const a = sectionOfMatch(size, rings.length, roundOf * 2, index * 2);
          const b = sectionOfMatch(size, rings.length, roundOf * 2, index * 2 + 1);
          expect(sectionOfMatch(size, rings.length, roundOf, index)).toBe(a !== null && a === b ? a : null);
        }
      }
    }
  });
});

describe("the ring for each match of a double elimination bracket", () => {
  const losers = (round: number, index: number) => ({ part: "losers" as const, stage: "bracket" as const, roundOf: round, index });
  // Every losers match of a bracket of this size, round by round, with its ring.
  function losersRingsOf(p: BracketRingPlan, size: number): Record<number, number[]> {
    const out: Record<number, number[]> = {};
    for (let round = 1; round <= losersRoundCount(size); round++) {
      out[round] = Array.from({ length: losersMatchCount(size, round) }, (_, index) => ringForMatch(p, size, losers(round, index)));
    }
    return out;
  }

  it("splits the early losers rounds of 16 over 2 rings by section, and sends the late rounds to the closing ring", () => {
    expect(losersRingsOf(plan([1, 2], 3), 16)).toEqual({ 1: [1, 1, 2, 2], 2: [1, 1, 2, 2], 3: [1, 2], 4: [1, 2], 5: [3], 6: [3] });
  });

  it("keeps losers round 1 on the ring of the first-round matches it takes its people from", () => {
    for (const rings of [[1, 2], [1, 2, 3], [1, 2, 3, 4]]) {
      const p = plan(rings, 9);
      for (let index = 0; index < 8; index++) {
        const first = [ringForMatch(p, 32, match(32, index * 2)), ringForMatch(p, 32, match(32, index * 2 + 1))];
        const own = ringForMatch(p, 32, losers(1, index));
        if (first[0] === first[1]) expect(own).toBe(first[0]);
      }
    }
  });

  it("puts the losers final, the grand final and its second match on the closing ring", () => {
    const p = plan([1, 2, 3], 4);
    expect(ringForMatch(p, 8, losers(4, 0))).toBe(4);
    expect(ringForMatch(p, 8, { part: "grandFinal", stage: "bracket", roundOf: 1, index: 0 })).toBe(4);
    expect(ringForMatch(p, 8, { part: "reset", stage: "bracket", roundOf: 1, index: 0 })).toBe(4);
    expect(ringForMatch(p, 8, match(2, 0))).toBe(4);
  });

  it("keeps the whole of it on one ring when only one ring is chosen", () => {
    expect(losersRingsOf(plan([2]), 8)).toEqual({ 1: [2, 2], 2: [2, 2], 3: [2], 4: [2] });
    expect(losersRingsOf(plan([2], 1), 8)).toEqual({ 1: [2, 2], 2: [2, 2], 3: [1], 4: [1] });
  });

  it("puts a losers match that joins two sections on the closing ring", () => {
    expect(sectionOfLosersMatch(16, 2, 3, 0)).toBe(0);
    expect(sectionOfLosersMatch(16, 3, 3, 1)).toBeNull();
  });

  it("says it in a sentence", () => {
    expect(describeRingPlan(plan([1, 2], 3), { double: true })).toBe(
      "Rings 1 and 2 share the early rounds of both brackets, top to bottom. The matches that join their parts, the late losers rounds and the grand final are on ring 3.",
    );
    expect(describeRingPlan(plan([2], 1), { double: true })).toBe("The early rounds are on ring 2. The winners final, the late losers rounds and the grand final are on ring 1.");
    expect(describeRingPlan(plan([2]), { double: true })).toBe("The whole bracket is on ring 2.");
  });
});

describe("the stored plan", () => {
  it("reads a data file from before this existed as the whole bracket on its one ring", () => {
    expect(readRingPlan("", 3, 4)).toEqual({ rings: [3], closingRing: 3 });
    expect(readRingPlan("", null, 4)).toEqual({ rings: [1], closingRing: 1 });
  });

  it("reads several rings, defaults the closing ring to the first, and drops rings the event no longer has", () => {
    expect(readRingPlan("1,2,3", null, 4)).toEqual({ rings: [1, 2, 3], closingRing: 1 });
    expect(readRingPlan("2,5,3", 5, 3)).toEqual({ rings: [2, 3], closingRing: 2 });
  });

  it("says it in a sentence", () => {
    expect(describeRingPlan(plan([1, 2, 3]))).toBe("Rings 1, 2 and 3 share the early rounds, top to bottom. The matches that join their parts, the final and the bronze match are on ring 1.");
    expect(describeRingPlan(plan([3]))).toBe("The whole bracket is on ring 3.");
  });
});
