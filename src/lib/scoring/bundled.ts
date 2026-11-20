// The rule sets that ship with the app. They are ordinary rule set files kept
// in the "rulesets" folder at the top of the project, checked the same way an
// imported file is.
import priorityTargetsLongsword from "../../../rulesets/priority-targets-longsword.json";
import { parseRuleSet, type RuleSet } from "./ruleset-schema";

function load(file: unknown, fileName: string): RuleSet {
  const parsed = parseRuleSet(file);
  if (!parsed.ok) {
    throw new Error(`The bundled rule set ${fileName} is not valid: ${parsed.problems.join(" ")}`);
  }
  return parsed.ruleSet;
}

export const DEFAULT_RULESET: RuleSet = load(priorityTargetsLongsword, "priority-targets-longsword.json");

export const BUNDLED_RULESETS: RuleSet[] = [DEFAULT_RULESET];
