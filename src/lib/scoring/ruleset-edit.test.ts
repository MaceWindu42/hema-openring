import { describe, expect, it } from "vitest";
import { BUNDLED_RULESETS, DEFAULT_RULESET } from "./bundled";
import {
  allProblems,
  changeStep,
  changesBetween,
  countingOrder,
  finishDraft,
  newItemId,
  problemsFor,
  rankByPoints,
  rankingPresets,
  sameRules,
  slugify,
  startDraft,
  suggestName,
  targetPhrase,
  uniqueId,
} from "./ruleset-edit";
import { parseRuleSet, type RuleSet } from "./ruleset-schema";

const source = DEFAULT_RULESET;
const draft = (change: (rules: RuleSet) => void = () => {}) => {
  const rules = structuredClone(source);
  change(rules);
  return rules;
};
const texts = (rules: RuleSet, screen: string) => problemsFor(rules).filter((item) => item.screen === screen).map((item) => item.text);

describe("names and ids", () => {
  it("makes ids from words, never one already taken", () => {
    expect(slugify("Chest (thrust)")).toBe("chest-thrust");
    expect(slugify("!!!")).toBe("item");
    expect(uniqueId("Head", new Set(["head", "head-2"]))).toBe("head-3");
    expect(uniqueId("a".repeat(60), new Set(["a".repeat(40)])).length).toBe(40);
  });

  it("suggests a name for a copy that no rule set has, keeping the weapon", () => {
    expect(suggestName("Sabre", [])).toBe("Our sabre");
    expect(suggestName("Sabre", ["our sabre"])).toBe("Our sabre 2");
    expect(suggestName("Our sabre", ["Our sabre"])).toBe("Our sabre 2");
  });

  it("words a place on the body for the scoreboard", () => {
    expect(targetPhrase("Head")).toBe("hit to the head");
    expect(targetPhrase("Chest (thrust)")).toBe("thrust to the chest");
  });
});

describe("the draft", () => {
  it("starts with the same rules, so nothing pressed changes nothing", () => {
    for (const rules of BUNDLED_RULESETS) {
      expect(problemsFor(startDraft(rules, "copy", [rules.name]))).toEqual([]);
      expect(sameRules(finishDraft(rules, rules), rules)).toBe(true);
    }
    expect(startDraft(source, "copy", [source.name]).name).not.toBe(source.name);
    expect(startDraft(source, "change", []).name).toBe(source.name);
  });

  it("keeps ids and phrases of what was there, and makes them for what is new", () => {
    const rules = draft((next) => {
      next.categories[0].label = "Deep";
      const group = newItemId(next.categories);
      next.categories.push({ id: group, label: "Hand", phrase: "", points: 2, priority: 1, afterblow: true });
      next.targets.push({ id: newItemId(next.targets), label: "Head", phrase: "", category: group });
    });
    const done = finishDraft(rules, source);
    expect(done.categories[0]).toMatchObject({ id: "high", phrase: "deep" });
    expect(done.categories[1].phrase).toBe("low priority");
    expect(done.categories.at(-1)).toMatchObject({ id: "hand", phrase: "hand" });
    expect(done.targets.at(-1)).toMatchObject({ id: "head-2", category: "hand", phrase: "hit to the head" });
    expect(parseRuleSet(done).ok).toBe(true);
  });

  it("settles the level-on-time answers when there is no time limit", () => {
    const done = finishDraft(draft((next) => void (next.end.timeLimitSeconds = null)), source);
    expect(done.tie).toBe("draw");
    expect(done.suddenDeath.mode).toBe("none");
    expect(parseRuleSet(done).ok).toBe(true);
  });
});

describe("problems", () => {
  it("puts each one on its screen", () => {
    expect(texts(draft((r) => void (r.name = " ")), "name")).toHaveLength(1);
    expect(texts(draft((r) => void (r.categories[0].points = Number.NaN)), "hits")[0]).toMatch(/whole number/);
    expect(texts(draft((r) => void r.categories.forEach((c) => (c.priority = 1))), "both")[0]).toMatch(/counts the same/);
    expect(texts(draft((r) => void (r.ringOut.points = 500)), "ring")).toHaveLength(1);
    expect(texts(draft((r) => void (r.end = { timeLimitSeconds: null, pointsCap: null, leadToWin: null, overtime: null })), "end")[0]).toMatch(/must be able to end/);
    expect(texts(draft((r) => void (r.end.pointsCap = 2)), "end")[0]).toMatch(/Raise the 2/);
    expect(texts(draft((r) => void (r.ranking.criteria = [])), "ranking")).toHaveLength(1);
    expect(problemsFor(draft(), [source.name.toUpperCase()])[0].screen).toBe("name");
  });

  it("finds something whenever the file check would refuse", () => {
    const broken: ((rules: RuleSet) => void)[] = [
      (r) => void (r.categories = []),
      (r) => void (r.end.timeLimitSeconds = 4000),
      (r) => void (r.penalties.types[0].steps = []),
      (r) => void (r.noShow.callSeconds = 1),
    ];
    for (const change of broken) expect(allProblems(draft(change), source, []).length).toBeGreaterThan(0);
  });
});

describe("helpers", () => {
  it("orders groups by points when comparing is chosen and all are level", () => {
    const level = draft((r) => void r.categories.forEach((c) => (c.priority = 1))).categories;
    expect(countingOrder(rankByPoints(level))).toBe("High and Disarm, then Low. Earlier ones count for more.");
    expect(rankByPoints(source.categories)).toEqual(source.categories);
  });

  it("renames a penalty step only while its name says what it costs", () => {
    expect(changeStep({ label: "Warning", points: 0, effect: "none" }, { points: 2 }).label).toBe("2 points");
    expect(changeStep({ label: "Yellow card", points: 0, effect: "none" }, { points: 2 }).label).toBe("Yellow card");
    expect(changeStep({ label: "1 point", points: 1, effect: "none" }, { points: 0, effect: "loseMatch" }).label).toBe("Loses the match");
  });

  it("offers the starting order first and no order twice", () => {
    const presets = rankingPresets(source.ranking);
    expect(presets[0]).toMatchObject({ title: "As it is now", criteria: source.ranking.criteria });
    expect(new Set(presets.map((item) => item.criteria.join())).size).toBe(presets.length);
  });

  it("lists what changed in plain words", () => {
    const next = draft((r) => {
      r.categories[0].points = 4;
      r.categories[1].priority = 2;
    });
    const after = changesBetween(source, next).map((item) => item.after);
    expect(after.join(" ")).toMatch(/High: 4 points/);
    expect(after.join(" ")).toMatch(/Every group counts the same/);
    expect(changesBetween(source, source)).toEqual([]);
  });
});
