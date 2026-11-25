// The "Read this rule set" words, worked out from the settings of both
// bundled rule sets.
import { describe, expect, it } from "vitest";
import { DEFAULT_RULESET, FIXED_AFTERBLOW_RULESET } from "./bundled";
import { compareRuleSets, explainRuleSet, secondsText } from "./explain";
import type { RuleSet } from "./ruleset-schema";

const lines = (rules: RuleSet) => Object.fromEntries(explainRuleSet(rules).flatMap((section) => section.lines.map((line) => [line.key, line.text])));

describe("a rule set in plain words", () => {
  it("explains the priority targets rule set", () => {
    const sections = explainRuleSet(DEFAULT_RULESET);
    expect(sections.map((section) => section.title)).toEqual([
      "About these rules",
      "What a hit scores",
      "Afterblows and doubles",
      "Ring-outs and penalties",
      "How a match ends",
      "Sudden death",
      "How pools are ranked",
    ]);
    const text = lines(DEFAULT_RULESET);
    expect(text.source).toMatch(/^Written for this app/);
    expect(text.source).toContain("not the official rule set of any event");
    expect(text["category:1"]).toBe("High: 3 points. Targets: head, neck, shoulders, upper arms and chest (thrust).");
    expect(text["category:2"]).toBe("Low: 1 point. Targets: hands, lower arms, torso (cut), hips and legs.");
    expect(text.recording).toContain("what the referee called");
    expect(text.afterblow).toBe(
      "An afterblow is when the fighter who was hit strikes back straight away. The two hits are compared: whoever hit the higher priority target scores 1 point and the other scores nothing. If both hit targets of the same priority, nobody scores.",
    );
    expect(text.noAfterblow).toBe("Disarm cannot be answered by an afterblow: the hit counts in full.");
    expect(text.doublesLimit).toBe("There is no limit on doubles in a match.");
    expect(text["penalty:1"]).toBe('Penalty: the first call is "Warning" (no points), the second "1 point", the third "3 points". Further calls repeat the last step.');
    expect(text.penaltyPoints).toBe("Penalty points are given to the opponent.");
    expect(text.time).toBe("A match lasts 120 seconds (2 minutes) on the clock.");
    expect(text.lead).toBe("A fighter who gets 7 points ahead wins at once.");
    expect(text.cap).toBeUndefined();
    expect(text.tie).toBe("A pool match level when time runs out is a draw.");
    expect(text.suddenDeath).toContain("the first clean exchange wins");
    expect(text.suddenDeathTime).toBe("Sudden death has no time limit: the clock counts up.");
    expect(text["rank:1"]).toBe("1. Wins minus losses: Wins less losses. A draw counts for neither.");
    expect(text["rank:2"]).toMatch(/^2\. Clean exchanges minus dirty ones/);
    expect(text.lastResort).toMatch(/^If fighters are still level: drawing lots\./);
  });

  it("explains the fixed afterblow rule set", () => {
    const text = lines(FIXED_AFTERBLOW_RULESET);
    expect(text.source).toContain("fixed cost for the afterblow");
    expect(text["category:1"]).toBe("Upper opening: 3 points. Targets: head and torso (thrust).");
    expect(text.afterblow).toBe("An afterblow is when the fighter who was hit strikes back straight away. It takes 1 point off the first hit, and scores nothing itself.");
    expect(text.doubles).toBe("A double is when both fighters hit at once. It scores nothing, and it is counted.");
    expect(text.ringOut).toBe("Stepping out of the ring costs the fighter 1 point.");
    expect(text["penalty:1"]).toBe('White card: every call is "White card" (1 point).');
    expect(text["penalty:2"]).toBe(
      'Safety card: the first call is "Yellow card" (no points), the second "Red card" (3 points), the third "Black card": the fighter loses the match. Further calls repeat the last step.',
    );
    expect(text.time).toBe("A match lasts 90 seconds on the clock.");
    expect(text.cap).toBe("The first fighter to reach 7 points wins.");
    expect(text.tie).toBe("A pool match level when time runs out plays on: the next point wins.");
    expect(text["rank:3"]).toBe("3. Fewest doubles: The fighter whose matches had fewer double hits is placed higher.");
    expect(text.lastResort).toMatch(/^If fighters are still level: a tie-break match\./);
  });

  it("follows the settings: a doubles limit, no sudden death, averages and a link-free source", () => {
    const changed: RuleSet = {
      ...FIXED_AFTERBLOW_RULESET,
      source: "",
      doubles: { ...FIXED_AFTERBLOW_RULESET.doubles, limit: 3 },
      suddenDeath: { mode: "none", doublesLimit: null, timeLimitSeconds: null },
      ranking: { ...FIXED_AFTERBLOW_RULESET.ranking, average: true, criteria: ["matchPoints"] },
    };
    const text = lines(changed);
    expect(text.source).toBeUndefined();
    expect(text.doublesLimit).toBe("After 3 doubles in a match, both fighters lose it.");
    expect(text.suddenDeath).toMatch(/^There is no sudden death/);
    expect(text.tie).toBe("A match level when time runs out plays on: the next point wins.");
    expect(text["rank:1"]).toContain("Here a win is worth 3, a draw 1 and a loss 0.");
    expect(text.average).toMatch(/^Every total is divided/);
  });

  it("never uses a long dash", () => {
    for (const rules of [DEFAULT_RULESET, FIXED_AFTERBLOW_RULESET]) {
      expect(JSON.stringify(explainRuleSet(rules))).not.toMatch(/[–—]/);
    }
  });

  it("lines two rule sets up side by side", () => {
    const compared = compareRuleSets(DEFAULT_RULESET, FIXED_AFTERBLOW_RULESET);
    const ending = compared.find((section) => section.id === "ending");
    expect(ending?.rows.find((row) => row.key === "clock")).toMatchObject({ same: true });
    expect(ending?.rows.find((row) => row.key === "cap")).toMatchObject({ left: null, right: "The first fighter to reach 7 points wins.", same: false });
    expect(compared.find((section) => section.id === "afterblows")?.rows.find((row) => row.key === "afterblow")?.same).toBe(false);
    expect(compareRuleSets(DEFAULT_RULESET, DEFAULT_RULESET).every((section) => section.rows.every((row) => row.same))).toBe(true);
  });

  it("says seconds plainly", () => {
    expect(secondsText(1)).toBe("1 second");
    expect(secondsText(60)).toBe("60 seconds (1 minute)");
    expect(secondsText(90)).toBe("90 seconds");
    expect(secondsText(180)).toBe("180 seconds (3 minutes)");
  });
});
