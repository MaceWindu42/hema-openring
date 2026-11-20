// A hit can be recorded at three levels: points only, the scoring category,
// or the target that was hit. These tests prove that the same real hit gives
// the same score at every level, that only what was entered is stored, and
// that the wording follows what was recorded.
import { describe, expect, it } from "vitest";
import { DEFAULT_RULESET as RULES } from "./bundled";
import { describeScored } from "./describe";
import {
  awardablePoints,
  checkEntryAgainstRules,
  computeMatchState,
  pointChoices,
  resolveRecorded,
  type HitEntry,
  type LogEntry,
  type Recorded,
  type Side,
} from "./score";
import { CAP_AND_DEDUCT, SUDDEN_DEATH } from "./test-rulesets";

let counter = 0;
const id = () => `l${++counter}`;
const hit = (side: Side, recorded: Recorded, extra: Partial<HitEntry> = {}): LogEntry => ({
  id: id(),
  kind: "hit",
  side,
  clockMs: 5_000,
  ...recorded,
  ...extra,
});
const words = (entries: LogEntry[], rules = RULES) => {
  const state = computeMatchState(rules, entries);
  return describeScored(rules, state.log[state.log.length - 1]);
};

// The same real hits, recorded three ways.
const cleanHitToTheHead = {
  points: { points: 3 },
  priority: { categoryId: "high" },
  detail: { targetId: "head" },
} satisfies Record<string, Recorded>;

const cleanHitToTheLeg = {
  points: { points: 1 },
  priority: { categoryId: "low" },
  detail: { targetId: "legs" },
} satisfies Record<string, Recorded>;

describe("the same hit at each level", () => {
  it.each(["points", "priority", "detail"] as const)("scores a clean hit to the head as 3 when recorded as %s", (level) => {
    expect(computeMatchState(RULES, [hit("red", cleanHitToTheHead[level])]).score).toEqual({ red: 3, blue: 0 });
  });

  it.each(["points", "priority", "detail"] as const)("scores a clean hit to the leg as 1 when recorded as %s", (level) => {
    expect(computeMatchState(RULES, [hit("blue", cleanHitToTheLeg[level])]).score).toEqual({ red: 0, blue: 1 });
  });

  it("gives the same score for a whole match recorded at each level", () => {
    const match = (level: "points" | "priority" | "detail") =>
      computeMatchState(RULES, [
        hit("red", cleanHitToTheHead[level]),
        hit("blue", cleanHitToTheLeg[level]),
        hit("blue", cleanHitToTheHead[level]),
        hit("red", cleanHitToTheLeg[level]),
        hit("red", cleanHitToTheHead[level]),
      ]);
    const [points, priority, detail] = [match("points"), match("priority"), match("detail")];
    expect(points.score).toEqual({ red: 7, blue: 4 });
    expect(priority.score).toEqual(points.score);
    expect(detail.score).toEqual(points.score);
    expect(priority.finish).toEqual(detail.finish);
    expect(points.finish).toEqual(detail.finish);
  });

  it("gives the same score when levels are mixed within one match", () => {
    const state = computeMatchState(RULES, [hit("red", { points: 3 }), hit("red", { categoryId: "high" }), hit("red", { targetId: "hands" })]);
    expect(state.score).toEqual({ red: 7, blue: 0 });
    expect(state.finish).toEqual({ reason: "lead", winner: "red" });
  });

  it("scores a clean disarm the same as a category or as a target", () => {
    expect(computeMatchState(RULES, [hit("red", { categoryId: "disarm" })]).score).toEqual({ red: 3, blue: 0 });
    expect(computeMatchState(RULES, [hit("red", { targetId: "disarm" })]).score).toEqual({ red: 3, blue: 0 });
  });

  it("works the same way under other rule sets", () => {
    for (const recorded of [{ points: 3 }, { categoryId: "upper" }, { targetId: "upper" }]) {
      expect(computeMatchState(CAP_AND_DEDUCT, [hit("red", recorded)]).score).toEqual({ red: 3, blue: 0 });
    }
    for (const recorded of [{ points: 1 }, { categoryId: "shallow" }, { targetId: "shallow" }]) {
      expect(computeMatchState(SUDDEN_DEATH, [hit("blue", recorded)]).score).toEqual({ red: 0, blue: 1 });
    }
  });
});

describe("afterblows and doubles at each level", () => {
  it("gives the same award for a high hit answered by a low afterblow", () => {
    const byTarget = hit("red", { targetId: "head" }, { afterblow: { targetId: "legs" } });
    const byCategory = hit("red", { categoryId: "high" }, { afterblow: { categoryId: "low" } });
    // With points only, the scorekeeper says whose hit the referee ranked higher.
    const byPoints = hit("red", { points: 3 }, { afterblow: { higher: "red" } });
    for (const entry of [byTarget, byCategory, byPoints]) {
      expect(computeMatchState(RULES, [entry]).score).toEqual({ red: 1, blue: 0 });
    }
  });

  it("gives the same award when the afterblow was the higher hit, and when they were equal", () => {
    const afterblowHigher = [
      hit("red", { targetId: "legs" }, { afterblow: { targetId: "head" } }),
      hit("red", { categoryId: "low" }, { afterblow: { categoryId: "high" } }),
      hit("red", { points: 1 }, { afterblow: { higher: "blue" } }),
    ];
    for (const entry of afterblowHigher) expect(computeMatchState(RULES, [entry]).score).toEqual({ red: 0, blue: 1 });
    const equal = [
      hit("red", { targetId: "head" }, { afterblow: { targetId: "neck" } }),
      hit("red", { categoryId: "high" }, { afterblow: { categoryId: "high" } }),
      hit("red", { points: 3 }, { afterblow: { higher: "equal" } }),
    ];
    for (const entry of equal) expect(computeMatchState(RULES, [entry]).score).toEqual({ red: 0, blue: 0 });
  });

  it("gives the same award for a double at each level, and counts it each time", () => {
    const doubles: LogEntry[] = [
      { id: id(), kind: "double", red: { targetId: "legs" }, blue: { targetId: "head" }, clockMs: 0 },
      { id: id(), kind: "double", red: { categoryId: "low" }, blue: { categoryId: "high" }, clockMs: 0 },
      { id: id(), kind: "double", higher: "blue", clockMs: 0 },
    ];
    for (const entry of doubles) {
      const state = computeMatchState(RULES, [entry]);
      expect(state.score).toEqual({ red: 0, blue: 1 });
      expect(state.doubles).toBe(1);
    }
  });

  it("takes the same amount off for an afterblow at each level when the rule set deducts", () => {
    for (const recorded of [{ points: 3 }, { categoryId: "upper" }, { targetId: "upper" }]) {
      expect(computeMatchState(CAP_AND_DEDUCT, [hit("red", recorded, { afterblow: {} })]).score).toEqual({ red: 2, blue: 0 });
    }
  });

  it("scores both hits at each level when the rule set scores both", () => {
    const entries = [
      hit("red", { targetId: "deep" }, { afterblow: { targetId: "shallow" } }),
      hit("red", { categoryId: "deep" }, { afterblow: { categoryId: "shallow" } }),
      hit("red", { points: 3 }, { afterblow: { points: 1 } }),
    ];
    for (const entry of entries) expect(computeMatchState(SUDDEN_DEATH, [entry]).score).toEqual({ red: 3, blue: 1 });
  });
});

describe("only what was entered is kept", () => {
  it("leaves the entry exactly as recorded, adding no detail", () => {
    const entries = [hit("red", { points: 3 }), hit("red", { categoryId: "high" }), hit("red", { targetId: "head" })];
    const before = JSON.parse(JSON.stringify(entries));
    const state = computeMatchState(RULES, entries);
    expect(entries).toEqual(before);
    expect(state.log.map((item) => item.entry)).toEqual(before);
    expect(Object.keys(state.log[0].entry).sort()).toEqual(["clockMs", "id", "kind", "points", "side"]);
    expect(Object.keys(state.log[1].entry).sort()).toEqual(["categoryId", "clockMs", "id", "kind", "side"]);
  });

  it("says how much was recorded when asked", () => {
    expect(resolveRecorded(RULES, { points: 3 })).toMatchObject({ level: "points", points: 3, priority: null, categoryId: null });
    expect(resolveRecorded(RULES, { categoryId: "high" })).toMatchObject({ level: "priority", points: 3, priority: 2 });
    expect(resolveRecorded(RULES, { targetId: "head" })).toMatchObject({ level: "detail", points: 3, priority: 2, categoryId: "high" });
    expect(resolveRecorded(RULES, {})).toBeNull();
    expect(resolveRecorded(RULES, { targetId: "elbow" })).toBeNull();
  });
});

describe("wording follows what was recorded", () => {
  it("words a hit recorded as points, as a category and as a target", () => {
    expect(words([hit("red", { points: 3 })])).toBe("Red: 3 points");
    expect(words([hit("red", { categoryId: "high" })])).toBe("Red: high priority, 3 points");
    expect(words([hit("red", { targetId: "head" })])).toBe("Red: hit to the head, 3 points");
    expect(words([hit("blue", { points: 1 })])).toBe("Blue: 1 point");
    expect(words([hit("blue", { categoryId: "low" })])).toBe("Blue: low priority, 1 point");
    expect(words([hit("blue", { categoryId: "disarm" })])).toBe("Blue: clean disarm, 3 points");
  });

  it("words afterblows and doubles from what was recorded", () => {
    expect(words([hit("red", { categoryId: "high" }, { afterblow: { categoryId: "low" } })])).toBe(
      "Red: high priority. Afterblow by Blue: low priority. 1 point to Red",
    );
    expect(words([hit("red", { points: 3 }, { afterblow: { higher: "red" } })])).toBe("Red hit. Afterblow by Blue. 1 point to Red");
    expect(words([{ id: id(), kind: "double", red: { categoryId: "low" }, blue: { categoryId: "high" }, clockMs: 0 }])).toBe(
      "Double: Red low priority, Blue high priority. 1 point to Blue",
    );
    expect(words([{ id: id(), kind: "double", higher: "equal", clockMs: 0 }])).toBe("Double hit. No points");
    expect(words([hit("red", { points: 3 }, { afterblow: {} })], CAP_AND_DEDUCT)).toBe("Red: hit with an afterblow, 2 points");
  });
});

describe("what a points-only scorekeeper can enter", () => {
  it("offers the values a clean hit can score", () => {
    expect(pointChoices(RULES)).toEqual([3, 1]);
    expect(pointChoices(SUDDEN_DEATH)).toEqual([3, 1]);
  });

  it("accepts only values the rule set can award", () => {
    expect(awardablePoints(RULES)).toEqual([3, 1]);
    // Cap of 7 rule set: 3 and 1, the bonus for a bound action, and 1 off for an afterblow.
    expect(awardablePoints(CAP_AND_DEDUCT)).toEqual([4, 3, 2, 1]);
    expect(checkEntryAgainstRules(RULES, hit("red", { points: 3 }))).toBeNull();
    expect(checkEntryAgainstRules(RULES, hit("red", { points: 2 }))).toMatch(/cannot award 2/);
    expect(checkEntryAgainstRules(RULES, hit("red", { points: 300 }))).not.toBeNull();
  });

  it("refuses a hit recorded at two levels at once, or at none", () => {
    expect(checkEntryAgainstRules(RULES, hit("red", { points: 3, categoryId: "high" }))).toMatch(/one of the three/);
    expect(checkEntryAgainstRules(RULES, hit("red", {}))).toMatch(/one of the three/);
    expect(checkEntryAgainstRules(RULES, hit("red", { categoryId: "medium" }))).toMatch(/category is not in/);
  });

  it("needs to know whose hit was higher when an afterblow has no detail", () => {
    expect(checkEntryAgainstRules(RULES, hit("red", { points: 3 }, { afterblow: {} }))).not.toBeNull();
    expect(checkEntryAgainstRules(RULES, hit("red", { points: 3 }, { afterblow: { higher: "equal" } }))).toBeNull();
    expect(checkEntryAgainstRules(RULES, hit("red", { categoryId: "high" }, { afterblow: { categoryId: "low" } }))).toBeNull();
    expect(checkEntryAgainstRules(RULES, hit("red", { categoryId: "disarm" }, { afterblow: { categoryId: "low" } }))).toMatch(
      /cannot follow/,
    );
  });
});
