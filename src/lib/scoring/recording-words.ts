// The words for how much the scorekeeper records for a hit, used everywhere
// the setting appears: the division's page, the rule set's own page and the
// settings catalogue. Each choice has a name, one line in plain words, and
// a preview of the buttons the scorekeeper would see, made from the rule
// set the same way the scorekeeper's screen makes them.
//
// What each level means in the code (see resolveRecorded in score.ts):
//   points    the scorekeeper taps the fighter, then a number of points
//   priority  the scorekeeper taps the fighter, then a category (the call,
//             such as High or Low); the rule set gives its points
//   detail    the scorekeeper taps the fighter, then a target (Head, Arms);
//             the rule set maps it to a category, which gives its points
// The points are the same at every level.
//
// No server-only imports: used by pages in the browser as well.
import { pointsText, STANDARD_CORNER_NAMES } from "./describe";
import type { RecordingLevel, RuleSet } from "./ruleset-schema";
import { pointChoices } from "./score";

export interface RecordingWords {
  level: "points" | "priority" | "detail";
  label: string;
  explain: string;
}

export const RECORDING_WORDS = [
  {
    level: "points",
    label: "Points only",
    explain: "The scorekeeper taps who scored and how many points. Fastest.",
  },
  {
    level: "priority",
    label: "What the referee called",
    explain: "The scorekeeper taps the call the referee makes, such as \"high\" or \"low\", and the points come from the rule set.",
  },
  {
    level: "detail",
    label: "Exactly where the hit landed",
    explain: "The scorekeeper taps where the hit landed: head, arm, body, leg and so on. The points come from the rule set. The most detail, kept for looking back at later, and the slowest to enter.",
  },
] as const satisfies readonly RecordingWords[];

export function recordingWords(level: RecordingLevel): RecordingWords {
  return RECORDING_WORDS.find((item) => item.level === level) ?? RECORDING_WORDS[1];
}

// How many target buttons a preview shows before "and 5 more".
const PREVIEW_TARGETS = 6;

export interface RecordingChoice extends RecordingWords {
  // The buttons the scorekeeper would see after tapping the fighter.
  buttons: string[];
  // Buttons left out of a long preview.
  more: number;
  // How the scoreboard words one hit at this level.
  example: string;
  // False when the rule set lists no targets, so this level cannot be used.
  available: boolean;
}

// Every level with a preview made from one rule set.
export function recordingChoices(rules: RuleSet): RecordingChoice[] {
  const red = STANDARD_CORNER_NAMES.red;
  const scoring = rules.categories.filter((category) => category.points > 0);
  const top = [...scoring].sort((a, b) => b.points - a.points)[0] ?? rules.categories[0];
  const target = rules.targets.find((item) => item.category === top?.id) ?? rules.targets[0];
  const targetCategory = target ? rules.categories.find((item) => item.id === target.category) : undefined;
  return RECORDING_WORDS.map((words): RecordingChoice => {
    if (words.level === "points") {
      const buttons = pointChoices(rules).map(pointsText);
      return { ...words, buttons, more: 0, example: `${red}: ${pointsText(top?.points ?? 1)}`, available: true };
    }
    if (words.level === "priority") {
      const buttons = rules.categories.map((category) => `${category.label} (${pointsText(category.points)})`);
      return { ...words, buttons, more: 0, example: top ? `${red}: ${top.phrase}, ${pointsText(top.points)}` : `${red}: hit`, available: true };
    }
    const all = rules.targets.map((item) => item.label);
    return {
      ...words,
      buttons: all.slice(0, PREVIEW_TARGETS),
      more: Math.max(0, all.length - PREVIEW_TARGETS),
      example: target && targetCategory ? `${red}: ${target.phrase}, ${pointsText(targetCategory.points)}` : "",
      available: rules.targets.length > 0,
    };
  });
}
