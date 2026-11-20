// The rule sets that ship with the app. They are ordinary rule set files kept
// in the "rulesets" folder at the top of the project, checked the same way an
// imported file is.
import fixedAfterblowLongsword from "../../../rulesets/fixed-afterblow-longsword.json";
import priorityTargetsLongsword from "../../../rulesets/priority-targets-longsword.json";
import { parseRuleSet, type RuleSet } from "./ruleset-schema";

function load(file: unknown, fileName: string): RuleSet {
  const parsed = parseRuleSet(file);
  if (!parsed.ok) {
    throw new Error(`The bundled rule set ${fileName} is not valid: ${parsed.problems.join(" ")}`);
  }
  return parsed.ruleSet;
}

// Priority targets, with pools ranked by wins minus losses and then clean
// exchanges minus dirty ones.
export const DEFAULT_RULESET: RuleSet = load(priorityTargetsLongsword, "priority-targets-longsword.json");

// A second style, so that two different ranking recipes ship with the app:
// first to 7, an afterblow takes 1 off the first hit, and pools ranked by
// wins, then points difference, then fewest doubles.
export const FIXED_AFTERBLOW_RULESET: RuleSet = load(fixedAfterblowLongsword, "fixed-afterblow-longsword.json");

export const BUNDLED_RULESETS: RuleSet[] = [DEFAULT_RULESET, FIXED_AFTERBLOW_RULESET];
