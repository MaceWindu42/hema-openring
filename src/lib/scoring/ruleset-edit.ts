// The sums behind "Change these rules": the editor on the desk fills a copy of
// a rule set in, and this turns what was typed back into a whole rule set.
// Nobody types an id, a scoreboard phrase or a "priority" field name: they are
// made here from the words on the buttons.
//
// No server-only imports: used by the editor in the browser and by the server.
import { criterionInfo, type CriterionId, type RankingRules } from "../tournament/ranking";
import { compareRuleSets } from "./explain";
import { NO_SUDDEN_DEATH, RULESET_FORMAT, RULESET_FORMAT_VERSION, parseRuleSet, type RuleSet, type RuleSetCategory } from "./ruleset-schema";

export const SCREENS = ["name", "hits", "both", "ring", "end", "ranking", "check"] as const;
export type ScreenId = (typeof SCREENS)[number];

export interface Problem {
  screen: ScreenId;
  text: string;
}

// ---------------------------------------------------------------------------
// Names and ids
// ---------------------------------------------------------------------------

// Lower case letters, numbers and dashes, the only shape an id may have.
export function slugify(words: string, max = 40): string {
  const slug = words
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, max)
    .replace(/-+$/, "");
  return slug || "item";
}

export function uniqueId(words: string, taken: ReadonlySet<string>, max = 40): string {
  const base = slugify(words, max);
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base.slice(0, max - String(n).length - 1)}-${n}`;
  return id;
}

export function nameTaken(name: string, taken: readonly string[]): boolean {
  const tidy = name.replace(/\s+/g, " ").trim().toLowerCase();
  return taken.some((other) => other.toLowerCase() === tidy);
}

// A name for a copy that no rule set has yet. It keeps the words of the
// original, so the weapon stays in it.
export function suggestName(sourceName: string, taken: readonly string[]): string {
  const plain = sourceName.replace(/^Our /i, "");
  const base = `Our ${plain.charAt(0).toLowerCase()}${plain.slice(1)}`.slice(0, 74);
  let name = base;
  for (let n = 2; nameTaken(name, taken); n++) name = `${base} ${n}`;
  return name;
}

// What the editor starts with: the rules as they are, except that a copy gets
// a name of its own and a sentence that is still true after changes.
export function startDraft(source: RuleSet, mode: "copy" | "change", takenNames: readonly string[]): RuleSet {
  const draft = structuredClone(source);
  if (mode === "copy") {
    draft.name = suggestName(source.name, takenNames);
    draft.description = `Our own version of ${source.name}.`.slice(0, 600);
  }
  return draft;
}

// A new group, place or extra has this kind of id until it is saved, because
// its words are still being typed.
const NEW = "zz-new-";

export function newItemId(items: readonly { id: string }[]): string {
  let n = 1;
  while (items.some((item) => item.id === `${NEW}${n}`)) n++;
  return `${NEW}${n}`;
}

// ---------------------------------------------------------------------------
// Scoreboard phrases
// ---------------------------------------------------------------------------

export function targetPhrase(label: string): string {
  const lower = label.trim().toLowerCase();
  const how = /^(.*?)\s*\((thrust|cut|slice)\)$/.exec(lower);
  return (how ? `${how[2]} to the ${how[1]}` : `hit to the ${lower}`).slice(0, 60);
}

// ---------------------------------------------------------------------------
// Penalty steps
// ---------------------------------------------------------------------------

type Step = RuleSet["penalties"]["types"][number]["steps"][number];
export type StepKind = "warning" | "points" | "lose";

export function stepKind(step: Step): StepKind {
  if (step.effect === "loseMatch") return "lose";
  return step.points === 0 ? "warning" : "points";
}

export function stepName(step: Step): string {
  if (step.effect === "loseMatch") return "Loses the match";
  if (step.points === 0) return "Warning";
  return `${step.points} ${step.points === 1 ? "point" : "points"}`;
}

// A changed step keeps a name somebody wrote ("Yellow card"), and renames
// itself when the name only said what it cost.
export function changeStep(step: Step, change: Partial<Step>): Step {
  const next = { ...step, ...change };
  if (change.label === undefined && (step.label === stepName(step) || step.label === "")) next.label = stepName(next);
  return next;
}

// ---------------------------------------------------------------------------
// Which groups count for more
// ---------------------------------------------------------------------------

export function comparesHits(rules: RuleSet): boolean {
  return rules.afterblow.mode === "priority" || rules.doubles.mode === "priority";
}

function allSame(categories: readonly RuleSetCategory[]): boolean {
  return new Set(categories.filter((item) => item.afterblow).map((item) => item.priority)).size <= 1;
}

// When comparing is chosen and every group counts the same, start from the
// points: the hit worth more counts for more.
export function rankByPoints(categories: readonly RuleSetCategory[]): RuleSetCategory[] {
  if (!allSame(categories)) return [...categories];
  const points = [...new Set(categories.map((item) => item.points))].sort((a, b) => a - b);
  return categories.map((item) => ({ ...item, priority: Math.min(9, Math.max(1, points.indexOf(item.points) + 1)) }));
}

// "High and Disarm count for more than Low."
export function countingOrder(categories: readonly RuleSetCategory[]): string {
  const levels = [...new Set(categories.map((item) => item.priority))].sort((a, b) => b - a);
  const words = (items: string[]) => (items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`);
  const groups = levels.map((level) => words(categories.filter((item) => item.priority === level).map((item) => item.label || "(no name)")));
  if (groups.length <= 1) return "Every group counts the same.";
  return `${groups.join(", then ")}. Earlier ones count for more.`;
}

// ---------------------------------------------------------------------------
// Ready-made pool rankings
// ---------------------------------------------------------------------------

export interface RankingPreset {
  id: string;
  title: string;
  criteria: CriterionId[];
}

const PRESETS: RankingPreset[] = [
  { id: "wins", title: "Most wins first", criteria: ["wins", "pointsDifference", "pointsScored", "headToHead"] },
  { id: "doubles", title: "Wins, then reward careful fencing", criteria: ["wins", "pointsDifference", "fewestDoubles"] },
  { id: "clean", title: "Wins less losses, then clean exchanges", criteria: ["winsMinusLosses", "cleanMinusDirty"] },
  { id: "matchPoints", title: "Match points, as in a league", criteria: ["matchPoints", "pointsDifference", "headToHead"] },
];

const sameList = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((item, i) => item === b[i]);

// The starting rules' own order first, then the ready-made ones that differ.
export function rankingPresets(start: RankingRules): RankingPreset[] {
  return [{ id: "now", title: "As it is now", criteria: [...start.criteria] }, ...PRESETS.filter((preset) => !sameList(preset.criteria, start.criteria))];
}

export function presetFor(criteria: readonly CriterionId[], presets: readonly RankingPreset[]): string | null {
  return presets.find((preset) => sameList(preset.criteria, criteria))?.id ?? null;
}

export function orderWords(criteria: readonly CriterionId[]): string {
  return criteria.map((id, i) => `${i === 0 ? "" : "then "}${criterionInfo(id).label.toLowerCase()}`).join(", ");
}

// ---------------------------------------------------------------------------
// Making the draft whole again
// ---------------------------------------------------------------------------

// Ids for new things, phrases for changed words, and the answers that follow
// from others (with no time limit nothing can be level on time).
export function finishDraft(draft: RuleSet, source: RuleSet): RuleSet {
  const rules = structuredClone(draft);
  rules.format = RULESET_FORMAT;
  rules.formatVersion = RULESET_FORMAT_VERSION;

  // Fills new ids in, and rewrites a phrase only when its words changed.
  const tidy = <T extends { id: string; label: string; phrase: string }>(items: T[], before: readonly T[], phrase: (label: string) => string) => {
    const taken = new Set(items.filter((item) => !item.id.startsWith(NEW)).map((item) => item.id));
    const renamed = new Map<string, string>();
    for (const item of items) {
      item.label = item.label.trim();
      if (item.id.startsWith(NEW)) {
        const id = uniqueId(item.label, taken);
        renamed.set(item.id, id);
        taken.add(id);
        item.id = id;
        item.phrase = phrase(item.label);
        continue;
      }
      const old = before.find((other) => other.id === item.id);
      item.phrase = old && old.label === item.label ? old.phrase : phrase(item.label);
    }
    return renamed;
  };
  const groups = tidy(rules.categories, source.categories, (label) => label.toLowerCase().slice(0, 60));
  for (const target of rules.targets) target.category = groups.get(target.category) ?? target.category;
  tidy(rules.targets, source.targets, targetPhrase);
  tidy(rules.modifiers, source.modifiers, (label) => `with ${label.toLowerCase()}`.slice(0, 60));

  const taken = new Set(rules.penalties.types.filter((type) => !type.id.startsWith(NEW)).map((type) => type.id));
  for (const type of rules.penalties.types) {
    type.label = type.label.trim();
    for (const step of type.steps) step.label = step.label.trim() || stepName(step);
    if (type.id.startsWith(NEW)) {
      type.id = uniqueId(type.label, taken);
      taken.add(type.id);
    }
  }

  if (rules.end.timeLimitSeconds === null) {
    rules.tie = "draw";
    rules.suddenDeath = { ...NO_SUDDEN_DEATH };
    rules.end.overtime = null;
  }
  return rules;
}

// True when two rule sets play the same, whatever their id and version.
export function sameRules(a: RuleSet, b: RuleSet): boolean {
  const plain = (rules: RuleSet) => {
    const parsed = parseRuleSet({ ...rules, id: "same", version: 1, formatVersion: RULESET_FORMAT_VERSION });
    return JSON.stringify(parsed.ok ? parsed.ruleSet : rules);
  };
  return plain(a) === plain(b);
}

// ---------------------------------------------------------------------------
// What is wrong, and where to put it right
// ---------------------------------------------------------------------------

const whole = (value: number, min: number, max: number) => Number.isInteger(value) && value >= min && value <= max;

export function problemsFor(draft: RuleSet, takenNames: readonly string[] = []): Problem[] {
  const found: Problem[] = [];
  const say = (screen: ScreenId, text: string) => {
    if (!found.some((item) => item.screen === screen && item.text === text)) found.push({ screen, text });
  };
  const number = (screen: ScreenId, what: string, value: number, min: number, max: number) => {
    if (!whole(value, min, max)) say(screen, `${what}: type a whole number from ${min} to ${max}.`);
  };
  const words = (screen: ScreenId, what: string, value: string, max: number) => {
    if (value.trim() === "") say(screen, `${what} is empty. Type a few words.`);
    else if (value.trim().length > max) say(screen, `${what} is too long. Use ${max} letters or fewer.`);
  };

  words("name", "The name", draft.name, 80);
  if (nameTaken(draft.name, takenNames)) say("name", "Other rules already have that name. Change it a little.");
  if (draft.description.trim().length > 600) say("name", "The sentence about the rules is too long. Use 600 letters or fewer.");

  if (draft.categories.length === 0) say("hits", "Add at least one group of hits.");
  if (draft.categories.length > 12) say("hits", "Use 12 groups or fewer.");
  for (const [i, group] of draft.categories.entries()) {
    words("hits", `The words on the button for group ${i + 1}`, group.label, 60);
    number("hits", `Points for ${group.label || `group ${i + 1}`}`, group.points, 0, 99);
  }
  for (const target of draft.targets) words("hits", "A place on the body", target.label, 60);
  if (draft.targets.length > 40) say("hits", "Use 40 places on the body or fewer.");
  for (const modifier of draft.modifiers) {
    words("hits", "The name of an extra on a hit", modifier.label, 60);
    number("hits", `Points for the extra ${modifier.label}`, modifier.points, -99, 99);
  }
  const bonus = draft.modifiers.reduce((sum, item) => sum + Math.max(0, item.points || 0), 0);
  const biggest = Math.max(0, ...draft.categories.map((item) => (item.points || 0) + bonus));
  if (draft.categories.length > 0 && biggest === 0) say("hits", "No hit is worth any points, so nobody could score. Give one group at least 1 point.");
  if (draft.recording.level === "detail" && draft.targets.length === 0) {
    say("hits", "The scorekeeper is set to record the place on the body, but there are none. Add a place, or change that under Less common rules.");
  }

  const { afterblow, doubles } = draft;
  if (afterblow.mode === "deduct") number("both", "Points taken off the first hit", afterblow.deductPoints, 0, 99);
  if (afterblow.mode === "priority") {
    number("both", "Points for the better hit in an afterblow", afterblow.higherPriorityPoints, 0, 99);
    number("both", "Points each when an afterblow is level", afterblow.equalPriorityPoints, 0, 99);
  }
  if (doubles.mode === "priority") {
    number("both", "Points for the better hit in a double", doubles.higherPriorityPoints, 0, 99);
    number("both", "Points each when a double is level", doubles.equalPriorityPoints, 0, 99);
  }
  if (doubles.limit !== null) number("both", "Doubles limit", doubles.limit, 1, 99);
  const compares = (rule: { mode: string; higherPriorityPoints: number }) => rule.mode === "priority" && rule.higherPriorityPoints > 0;
  if (draft.categories.length > 0 && allSame(draft.categories) && (compares(afterblow) || compares(doubles))) {
    say(
      "both",
      draft.categories.filter((item) => item.afterblow).length < 2
        ? "Comparing hits needs two groups that can be answered. Tick another group, add one on the hits screen, or choose another answer."
        : "Every group counts the same, so comparing could never pick a winner. Give one group a higher number, or choose another answer.",
    );
  }

  if (draft.ringOut.mode !== "none") number("ring", "Points for leaving the ring", draft.ringOut.points, 0, 99);
  if (draft.penalties.types.length > 10) say("ring", "Use 10 kinds of penalty or fewer.");
  for (const type of draft.penalties.types) {
    words("ring", "The name of a penalty", type.label, 60);
    if (type.steps.length === 0 || type.steps.length > 10) say("ring", `${type.label || "A penalty"} needs from 1 to 10 steps.`);
    for (const step of type.steps) {
      if (step.label.length > 60) say("ring", "A penalty step name is too long. Use 60 letters or fewer.");
      number("ring", `Points for a step of ${type.label || "a penalty"}`, step.points, 0, 99);
    }
  }
  if (draft.minimumScore !== null) number("ring", "Lowest score", draft.minimumScore, -999, 0);

  const { timeLimitSeconds: time, pointsCap: cap, leadToWin: lead, overtime } = draft.end;
  if (time === null && cap === null && lead === null) say("end", "A match must be able to end. Tick a time limit, a points total or a lead.");
  if (time !== null && !whole(time, 1, 3600)) say("end", "Time limit: choose from 1 second to 60 minutes.");
  if (cap !== null) number("end", "Points to win", cap, 1, 999);
  if (lead !== null) number("end", "Lead to win", lead, 1, 999);
  if (cap !== null && whole(cap, 1, 999) && cap < biggest) {
    say("end", `One hit can score ${biggest}, which is more than the ${cap} points that win. Raise the ${cap} or lower the hit.`);
  }
  if (time !== null) {
    if (overtime) {
      if (!whole(overtime.afterSeconds, 1, 3600)) say("end", "Overtime start: choose from 1 second to 60 minutes.");
      else if (whole(time, 1, 3600) && overtime.afterSeconds >= time) say("end", "Overtime starts after the match has ended. Start it earlier, or turn it off under Less common rules.");
    }
    const sudden = draft.suddenDeath;
    if (sudden.doublesLimit !== null) number("end", "Doubles allowed in sudden death", sudden.doublesLimit, 1, 99);
    if (sudden.timeLimitSeconds !== null && !whole(sudden.timeLimitSeconds, 1, 3600)) say("end", "Sudden death time limit: choose from 1 second to 60 minutes.");
  }
  const call = draft.noShow.callSeconds;
  if (call !== null && !whole(call, 10, 3600)) say("end", "Time to appear after being called: choose from 10 seconds to 60 minutes.");

  const { criteria, matchPoints } = draft.ranking;
  if (criteria.length === 0) say("ranking", "Choose at least one thing to rank pools by.");
  if (criteria.includes("matchPoints")) {
    const { win, draw, loss } = matchPoints;
    for (const value of [win, draw, loss]) number("ranking", "Match points", value, 0, 99);
    if (win <= loss || draw > win || draw < loss) say("ranking", "Match points must reward winning: a win worth more than a loss, and a draw in between.");
  }
  return found;
}

// Every problem, including any the friendly checks above do not know about:
// those are shown on the last screen in the schema's own words.
export function allProblems(draft: RuleSet, source: RuleSet, takenNames: readonly string[]): Problem[] {
  const found = problemsFor(draft, takenNames);
  if (found.length > 0) return found;
  const parsed = parseRuleSet({ ...finishDraft(draft, source), id: "check", version: 1 });
  return parsed.ok ? [] : parsed.problems.map((text) => ({ screen: "check" as const, text }));
}

// ---------------------------------------------------------------------------
// What you changed
// ---------------------------------------------------------------------------

export interface Change {
  key: string;
  before: string | null;
  after: string | null;
}

export function changesBetween(source: RuleSet, next: RuleSet): Change[] {
  const changes: Change[] = [];
  if (source.name !== next.name) changes.push({ key: "name", before: `Name: ${source.name}`, after: `Name: ${next.name}` });
  // A copy's own sentence is written for it, so it is not one of "your" changes.
  if (next.description !== source.description && next.description !== `Our own version of ${source.name}.`) {
    changes.push({ key: "description", before: source.description || null, after: next.description || null });
  }
  for (const section of compareRuleSets(source, { ...next, version: source.version })) {
    // Name, sentence and where they came from are not rules of play.
    if (section.id === "source") continue;
    for (const row of section.rows) {
      if (!row.same) changes.push({ key: `${section.id}.${row.key}`, before: row.left, after: row.right });
    }
  }
  // The summary does not say which groups count for more, so say it here.
  if (comparesHits(next)) {
    const before = countingOrder(source.categories);
    const after = countingOrder(next.categories);
    if (before !== after) changes.push({ key: "order", before: `Which hits count for more: ${before}`, after: `Which hits count for more: ${after}` });
  }
  return changes;
}
