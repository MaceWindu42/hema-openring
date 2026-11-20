// Rule sets used only by the tests, to prove that the scoring function is
// driven by settings. They borrow the general shape of other published
// styles but are not offered in the app and are not claimed to match any
// event's rules.
import { parseRuleSet, type RuleSet } from "./ruleset-schema";

function build(input: unknown): RuleSet {
  const parsed = parseRuleSet(input);
  if (!parsed.ok) throw new Error(parsed.problems.join(" "));
  return parsed.ruleSet;
}

// Points cap of 7, an afterblow takes 1 off the first hit, a bonus for a
// bound action, a 1 point white card that never escalates, ring-outs cost
// the fighter a point, and overtime from 90 seconds.
export const CAP_AND_DEDUCT: RuleSet = build({
  format: "hema-scoring-ruleset",
  formatVersion: 1,
  id: "test-cap-and-deduct",
  version: 1,
  name: "Test: cap of 7, afterblow minus 1",
  categories: [
    { id: "upper", label: "Upper opening", phrase: "upper opening", points: 3, priority: 2 },
    { id: "other", label: "Anywhere else", phrase: "other target", points: 1, priority: 1 },
  ],
  targets: [
    { id: "upper", label: "Upper opening", phrase: "hit to the upper opening", category: "upper" },
    { id: "other", label: "Anywhere else", phrase: "hit", category: "other" },
  ],
  modifiers: [{ id: "bound", label: "Bound action", phrase: "from the bind", points: 1 }],
  recording: { level: "detail" },
  afterblow: { mode: "deduct", deductPoints: 1 },
  doubles: { mode: "none", limit: 3 },
  ringOut: { mode: "offenderLoses", points: 1 },
  penalties: {
    pointsGoTo: "opponent",
    types: [
      { id: "white", label: "White card", steps: [{ label: "White card", points: 1 }] },
      {
        id: "safety",
        label: "Safety card",
        steps: [
          { label: "Yellow card", points: 0 },
          { label: "Red card", points: 3 },
          { label: "Black card", points: 0, effect: "loseMatch" },
        ],
      },
    ],
  },
  end: {
    timeLimitSeconds: null,
    pointsCap: 7,
    leadToWin: null,
    overtime: { afterSeconds: 90, mode: "leaderNextPointWins" },
  },
  tie: "draw",
  clock: { mode: "running" },
  minimumScore: 0,
});

// 90 seconds on a stopped clock or 9 points, sudden death on a tie, both
// fighters score on an afterblow, and scores may go below zero.
export const SUDDEN_DEATH: RuleSet = build({
  format: "hema-scoring-ruleset",
  formatVersion: 1,
  id: "test-sudden-death",
  version: 1,
  name: "Test: 90 seconds, cap of 9, sudden death",
  categories: [
    { id: "deep", label: "Deep target", phrase: "deep target", points: 3, priority: 2 },
    { id: "shallow", label: "Shallow target", phrase: "shallow target", points: 1, priority: 1 },
  ],
  targets: [
    { id: "deep", label: "Deep target", phrase: "hit to a deep target", category: "deep" },
    { id: "shallow", label: "Shallow target", phrase: "hit to a shallow target", category: "shallow" },
  ],
  afterblow: { mode: "full" },
  doubles: { mode: "none" },
  ringOut: { mode: "none" },
  penalties: {
    pointsGoTo: "offenderLoses",
    types: [{ id: "card", label: "Card", steps: [{ label: "Card", points: 1 }] }],
  },
  end: { timeLimitSeconds: 90, pointsCap: 9, leadToWin: null },
  tie: "suddenDeath",
  clock: { mode: "stopped" },
  minimumScore: null,
});
