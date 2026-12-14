import { describe, expect, it } from "vitest";
import { BUNDLED_RULESETS, DEFAULT_RULESET } from "./bundled";
import { listRuleSetSettings, parseRuleSet, RULESET_FORMAT_VERSION } from "./ruleset-schema";
import { CAP_AND_DEDUCT, SUDDEN_DEATH } from "./test-rulesets";

const copy = () => JSON.parse(JSON.stringify(DEFAULT_RULESET));

// Every path to a plain value in a rule set, with list positions written
// as "[]", for example "targets[].points".
function leafKeys(value: unknown, prefix = ""): string[] {
  if (Array.isArray(value)) return value.flatMap((item) => leafKeys(item, `${prefix}[]`));
  if (value !== null && typeof value === "object") {
    return Object.entries(value).flatMap(([key, inner]) => leafKeys(inner, prefix ? `${prefix}.${key}` : key));
  }
  return [prefix];
}

describe("rule set files", () => {
  it("ships with at least one valid rule set", () => {
    expect(BUNDLED_RULESETS.length).toBeGreaterThan(0);
    expect(DEFAULT_RULESET.end).toMatchObject({ timeLimitSeconds: 120, leadToWin: 7, pointsCap: null });
  });

  it("survives being exported and imported again unchanged", () => {
    for (const rules of [DEFAULT_RULESET, CAP_AND_DEDUCT, SUDDEN_DEATH]) {
      const parsed = parseRuleSet(JSON.parse(JSON.stringify(rules)));
      expect(parsed.ok).toBe(true);
      if (parsed.ok) expect(parsed.ruleSet).toEqual(rules);
    }
  });

  it("carries an id, a version and a format version", () => {
    expect(DEFAULT_RULESET.id).toBe("priority-targets-longsword");
    // Version 2 added the 60 second final call (noShow.callSeconds).
    // Version 3 added how pools are ranked, version 4 sudden death, and
    // version 5 where the rules come from (file format 4), version 6
    // averages pool rankings by matches fought.
    expect(DEFAULT_RULESET.version).toBe(6);
    expect(DEFAULT_RULESET.source).toMatch(/^Written for this app/);
    expect(DEFAULT_RULESET.sourceUrl).toBe("");
    expect(DEFAULT_RULESET.noShow.callSeconds).toBe(60);
    expect(DEFAULT_RULESET.formatVersion).toBe(RULESET_FORMAT_VERSION);
    expect(DEFAULT_RULESET.kind).toBe("match");
  });

  it("reads a file from before sources existed, with none, and checks a link", () => {
    const { source: _source, sourceUrl: _sourceUrl, ...older } = DEFAULT_RULESET;
    void _source;
    void _sourceUrl;
    const parsed = parseRuleSet({ ...older, formatVersion: 3 });
    expect(parsed.ok && [parsed.ruleSet.source, parsed.ruleSet.sourceUrl]).toEqual(["", ""]);
    expect(parseRuleSet({ ...DEFAULT_RULESET, sourceUrl: "https://example.org/rules" }).ok).toBe(true);
    const bad = parseRuleSet({ ...DEFAULT_RULESET, sourceUrl: "not a link" });
    expect(bad.ok ? [] : bad.problems).toEqual([expect.stringContaining("Link to the rules")]);
  });

  it("refuses things that are not rule set files", () => {
    for (const input of [null, "text", 5, [], {}, { format: "something-else" }]) {
      const parsed = parseRuleSet(input);
      expect(parsed.ok).toBe(false);
    }
  });

  it("refuses a file saved by a newer version of the app, and says so", () => {
    const parsed = parseRuleSet({ ...copy(), formatVersion: RULESET_FORMAT_VERSION + 1 });
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.problems[0]).toMatch(/newer version/);
  });

  it("refuses settings it does not know, so a typing mistake is not silently ignored", () => {
    const rules = copy();
    rules.end.pointCap = 7;
    expect(parseRuleSet(rules).ok).toBe(false);
  });

  it("names the setting when a value is out of range", () => {
    const rules = copy();
    rules.categories[1].points = 500;
    const parsed = parseRuleSet(rules);
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.problems[0]).toMatch(/^Points \(categories > #2 > points\)/);
  });

  it("refuses two targets with the same id", () => {
    const rules = copy();
    rules.targets[1].id = rules.targets[0].id;
    expect(parseRuleSet(rules).ok).toBe(false);
  });

  it("refuses a rule set with no way for a match to end", () => {
    const rules = copy();
    rules.end = { timeLimitSeconds: null, pointsCap: null, leadToWin: null, overtime: null };
    const parsed = parseRuleSet(rules);
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.problems.join(" ")).toMatch(/way to end/);
  });

  it("refuses a points cap lower than the biggest single hit", () => {
    const rules = copy();
    rules.end.pointsCap = 2;
    const parsed = parseRuleSet(rules);
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.problems.join(" ")).toMatch(/points cap \(2\) is lower than the biggest single hit \(3\)/);
  });

  it("counts bonuses when working out the biggest single hit", () => {
    const rules = copy();
    rules.end.pointsCap = 3;
    expect(parseRuleSet(rules).ok).toBe(true);
    rules.modifiers = [{ id: "control", label: "Control", phrase: "with control", points: 1 }];
    expect(parseRuleSet(rules).ok).toBe(false);
  });

  it("refuses overtime that starts after the time limit", () => {
    const rules = copy();
    rules.end.overtime = { afterSeconds: 150, mode: "leaderNextPointWins" };
    expect(parseRuleSet(rules).ok).toBe(false);
  });

  it("refuses priority afterblows when every target has the same priority", () => {
    const rules = copy();
    for (const category of rules.categories) category.priority = 1;
    const parsed = parseRuleSet(rules);
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.problems.join(" ")).toMatch(/same priority/);
  });

  it("refuses sudden death without a time limit", () => {
    const rules = copy();
    rules.tie = "suddenDeath";
    rules.end.timeLimitSeconds = null;
    expect(parseRuleSet(rules).ok).toBe(false);
  });
});

describe("the settings catalogue", () => {
  const settings = listRuleSetSettings();
  const keys = new Set(settings.map((s) => s.key));

  it("gives every setting a label and a one-line description", () => {
    for (const setting of settings) {
      expect(setting.label.length, setting.key).toBeGreaterThan(0);
      expect(setting.description.length, setting.key).toBeGreaterThan(0);
      expect(setting.description, setting.key).not.toMatch(/\n/);
    }
  });

  it("has no key twice", () => {
    expect(keys.size).toBe(settings.length);
  });

  it("gives every choice its allowed values, each with a label and description", () => {
    for (const setting of settings.filter((s) => s.kind === "choice")) {
      expect(setting.options?.length, setting.key).toBeGreaterThan(0);
      for (const option of setting.options ?? []) {
        expect(option.label.length).toBeGreaterThan(0);
        expect(option.description.length).toBeGreaterThan(0);
      }
    }
  });

  it("gives every number a range", () => {
    for (const setting of settings.filter((s) => s.kind === "number")) {
      expect(typeof setting.min, setting.key).toBe("number");
      expect(typeof setting.max, setting.key).toBe("number");
    }
  });

  it("covers every value found in real rule sets", () => {
    // The envelope fields say what the file is, they are not settings.
    const envelope = new Set(["format", "formatVersion", "kind"]);
    for (const rules of [DEFAULT_RULESET, CAP_AND_DEDUCT, SUDDEN_DEATH]) {
      for (const key of leafKeys(rules)) {
        if (envelope.has(key)) continue;
        expect(keys.has(key), `"${key}" has no entry in the settings catalogue`).toBe(true);
      }
    }
  });
});
