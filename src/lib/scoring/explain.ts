// A rule set in plain words, worked out from its settings, for the "Read
// this rule set" page and its printed copy, and for comparing two rule sets
// side by side. Nothing here is written by hand for one rule set: change a
// setting and the words change with it.
//
// Each line has a key that stays the same between rule sets (such as
// "afterblow" or "category:1"), so two rule sets can be lined up line by
// line.
//
// No server-only imports: used by pages in the browser as well.
import { LAST_RESORTS, RANKING_CRITERIA } from "../tournament/ranking";
import { pointsText } from "./describe";
import { recordingWords } from "./recording-words";
import type { RuleSet } from "./ruleset-schema";

export interface ExplainLine {
  key: string;
  text: string;
}

export interface ExplainSection {
  id: "source" | "scoring" | "afterblows" | "penalties" | "ending" | "suddenDeath" | "ranking" | "notes";
  title: string;
  lines: ExplainLine[];
}

// "120 seconds (2 minutes)", "90 seconds", "1 second".
export function secondsText(seconds: number): string {
  const base = `${seconds} ${seconds === 1 ? "second" : "seconds"}`;
  if (seconds >= 120 && seconds % 60 === 0) return `${base} (${seconds / 60} minutes)`;
  if (seconds === 60) return `${base} (1 minute)`;
  return base;
}

const ORDINALS = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth"];

function sentence(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function listWords(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

// Points for two hits compared by priority, in words.
function comparedText(higher: number, equal: number): string {
  const top = `whoever hit the higher priority target scores ${pointsText(higher)} and the other scores nothing`;
  const level = equal === 0 ? "If both hit targets of the same priority, nobody scores." : `If both hit targets of the same priority, each scores ${pointsText(equal)}.`;
  return `${top}. ${level}`;
}

export function explainRuleSet(rules: RuleSet): ExplainSection[] {
  const sections: ExplainSection[] = [];

  // Where it comes from.
  const source: ExplainLine[] = [];
  if (rules.description) source.push({ key: "description", text: rules.description });
  if (rules.source) source.push({ key: "source", text: rules.source });
  source.push({ key: "version", text: `Version ${rules.version}. Each match remembers the version it was fought under, so a later version never changes an old result.` });
  sections.push({ id: "source", title: "About these rules", lines: source });

  // What a hit scores.
  const scoring: ExplainLine[] = [];
  for (const [index, category] of rules.categories.entries()) {
    const targets = rules.targets.filter((target) => target.category === category.id).map((target) => target.label.toLowerCase());
    const where = targets.length > 0 ? ` Targets: ${listWords(targets)}.` : "";
    scoring.push({ key: `category:${index + 1}`, text: `${category.label}: ${pointsText(category.points)}.${where}` });
  }
  for (const [modifierIndex, modifier] of rules.modifiers.entries()) {
    const change = modifier.points >= 0 ? `adds ${pointsText(modifier.points)}` : `takes ${pointsText(modifier.points)} off`;
    scoring.push({ key: `modifier:${modifierIndex + 1}`, text: `${modifier.label}: ${change} to a hit.` });
  }
  const words = recordingWords(rules.recording.level);
  scoring.push({
    key: "recording",
    text: `Unless a division chooses otherwise, the scorekeeper records ${words.label.toLowerCase()}. The points are the same whichever a division chooses.`,
  });
  sections.push({ id: "scoring", title: "What a hit scores", lines: scoring });

  // Afterblows and doubles.
  const exchanges: ExplainLine[] = [];
  const afterblow = rules.afterblow;
  const what = "An afterblow is when the fighter who was hit strikes back straight away.";
  exchanges.push({
    key: "afterblow",
    text:
      afterblow.mode === "none"
        ? `${what} It is not scored: the first hit counts in full.`
        : afterblow.mode === "deduct"
          ? `${what} It takes ${pointsText(afterblow.deductPoints)} off the first hit, and scores nothing itself.`
          : afterblow.mode === "full"
            ? `${what} Both hits score: each fighter scores their own hit.`
            : `${what} The two hits are compared: ${comparedText(afterblow.higherPriorityPoints, afterblow.equalPriorityPoints)}`,
  });
  const noAnswer = rules.categories.filter((category) => !category.afterblow).map((category) => category.label.toLowerCase());
  if (noAnswer.length > 0 && afterblow.mode !== "none") {
    exchanges.push({ key: "noAfterblow", text: `${sentence(listWords(noAnswer))} cannot be answered by an afterblow: the hit counts in full.` });
  }
  const doubles = rules.doubles;
  exchanges.push({
    key: "doubles",
    text:
      doubles.mode === "none"
        ? "A double is when both fighters hit at once. It scores nothing, and it is counted."
        : `A double is when both fighters hit at once. The two hits are compared: ${comparedText(doubles.higherPriorityPoints, doubles.equalPriorityPoints)} It is counted either way.`,
  });
  exchanges.push({
    key: "doublesLimit",
    text: doubles.limit === null ? "There is no limit on doubles in a match." : `After ${doubles.limit} ${doubles.limit === 1 ? "double" : "doubles"} in a match, both fighters lose it.`,
  });
  sections.push({ id: "afterblows", title: "Afterblows and doubles", lines: exchanges });

  // Ring-outs and penalties.
  const penalties: ExplainLine[] = [];
  const out = rules.ringOut;
  penalties.push({
    key: "ringOut",
    text:
      out.mode === "none"
        ? "Stepping out of the ring costs nothing."
        : out.mode === "opponentScores"
          ? `Stepping out of the ring gives the opponent ${pointsText(out.points)}.`
          : `Stepping out of the ring costs the fighter ${pointsText(out.points)}.`,
  });
  for (const [typeIndex, type] of rules.penalties.types.entries()) {
    const stepText = (step: (typeof type.steps)[number]) => {
      if (step.effect === "loseMatch") return `"${step.label}": the fighter loses the match`;
      if (step.label.toLowerCase() === pointsText(step.points)) return `"${step.label}"`;
      return `"${step.label}" (${step.points === 0 ? "no points" : pointsText(step.points)})`;
    };
    const text =
      type.steps.length === 1
        ? `${type.label}: every call is ${stepText(type.steps[0])}.`
        : `${type.label}: the first call is ${type.steps.map((step, index) => `${index === 0 ? "" : `the ${ORDINALS[index] ?? `${index + 1}th`} `}${stepText(step)}`).join(", ")}. Further calls repeat the last step.`;
    penalties.push({ key: `penalty:${typeIndex + 1}`, text });
  }
  if (rules.penalties.types.length === 0) penalties.push({ key: "penalty:none", text: "This rule set has no penalties." });
  penalties.push({
    key: "penaltyPoints",
    text: rules.penalties.pointsGoTo === "opponent" ? "Penalty points are given to the opponent." : "Penalty points are taken off the fighter penalised.",
  });
  penalties.push({
    key: "minimumScore",
    text:
      rules.minimumScore === null
        ? "A score can go below zero."
        : rules.minimumScore === 0
          ? "A score never goes below 0."
          : `A score never goes below ${rules.minimumScore}.`,
  });
  sections.push({ id: "penalties", title: "Ring-outs and penalties", lines: penalties });

  // How a match ends.
  const ending: ExplainLine[] = [];
  const end = rules.end;
  ending.push({ key: "time", text: end.timeLimitSeconds === null ? "A match has no time limit." : `A match lasts ${secondsText(end.timeLimitSeconds)} on the clock.` });
  if (end.pointsCap !== null) ending.push({ key: "cap", text: `The first fighter to reach ${pointsText(end.pointsCap)} wins.` });
  if (end.leadToWin !== null) ending.push({ key: "lead", text: `A fighter who gets ${pointsText(end.leadToWin)} ahead wins at once.` });
  if (end.overtime) ending.push({ key: "overtime", text: `From ${secondsText(end.overtime.afterSeconds)} on the clock, the fighter in the lead wins on their next point.` });
  if (end.timeLimitSeconds !== null) {
    const which = rules.suddenDeath.mode === "suddenDeath" ? "A pool match" : "A match";
    ending.push({
      key: "tie",
      text: rules.tie === "draw" ? `${which} level when time runs out is a draw.` : `${which} level when time runs out plays on: the next point wins.`,
    });
  }
  ending.push({
    key: "clock",
    text: rules.clock.mode === "running" ? "The clock runs until the scorekeeper stops it." : "The clock stops by itself each time the scorekeeper starts to enter a call.",
  });
  ending.push({
    key: "injury",
    text:
      rules.injury.winner === "refereeChooses"
        ? "If a fighter cannot continue (after an injury, for example), the referee decides who wins."
        : rules.injury.winner === "fighterWhoCanContinue"
          ? "If a fighter cannot continue (after an injury, for example), the other fighter wins, whatever the score."
          : "If a fighter cannot continue (after an injury, for example), whoever was ahead wins. Level scores are a draw.",
  });
  ending.push({
    key: "noShow",
    text:
      rules.noShow.callSeconds === null
        ? "A fighter who is not at the ring gets a final call. There is no set time: the match is given as a forfeit when the referee says so."
        : `A fighter who is not at the ring gets a final call, and has ${secondsText(rules.noShow.callSeconds)} to appear before the match can be given to the opponent as a forfeit.`,
  });
  sections.push({ id: "ending", title: "How a match ends", lines: ending });

  // Sudden death.
  const sudden: ExplainLine[] = [];
  const sd = rules.suddenDeath;
  if (sd.mode === "suddenDeath") {
    sudden.push({
      key: "suddenDeath",
      text: "A bracket match, the bronze match or a tie-break match that is level when time runs out goes to sudden death: the first clean exchange wins (a hit with no afterblow). A double or an afterblow scores nothing and the match goes on. Pool matches are not affected.",
    });
    sudden.push({
      key: "suddenDeathDoubles",
      text: sd.doublesLimit === null ? "There is no limit on doubles in sudden death." : `After ${sd.doublesLimit} ${sd.doublesLimit === 1 ? "double" : "doubles"} in sudden death, it stops and the referee decides the winner.`,
    });
    sudden.push({
      key: "suddenDeathTime",
      text: sd.timeLimitSeconds === null ? "Sudden death has no time limit: the clock counts up." : `Sudden death may last ${secondsText(sd.timeLimitSeconds)}. If nobody has won by then, the referee decides the winner.`,
    });
  } else {
    sudden.push({
      key: "suddenDeath",
      text: "There is no sudden death. A bracket match, the bronze match or a tie-break match cannot end level: the referee puts time back and the match goes on until one fighter is ahead.",
    });
  }
  sections.push({ id: "suddenDeath", title: "Sudden death", lines: sudden });

  // How pools are ranked.
  const ranking: ExplainLine[] = [];
  rules.ranking.criteria.forEach((criterion, index) => {
    const info = RANKING_CRITERIA.find((item) => item.value === criterion);
    if (!info) return;
    let text = `${index + 1}. ${info.label}: ${info.description}`;
    if (criterion === "matchPoints") {
      const { win, draw, loss } = rules.ranking.matchPoints;
      text += ` Here a win is worth ${win}, a draw ${draw} and a loss ${loss}.`;
    }
    ranking.push({ key: `rank:${index + 1}`, text });
  });
  ranking.push({ key: "rankOrder", text: "The first of these that differs between two fighters decides. The next is only used for fighters the ones before leave level." });
  ranking.push({
    key: "average",
    text: rules.ranking.average
      ? "Every total is divided by the number of matches fought, so pools of different sizes compare fairly."
      : "Totals are not averaged: with pools of different sizes, people in a bigger pool have more matches to count.",
  });
  const last = LAST_RESORTS.find((item) => item.value === rules.ranking.lastResort);
  if (last) ranking.push({ key: "lastResort", text: `If fighters are still level: ${last.label.toLowerCase()}. ${last.description}` });
  sections.push({ id: "ranking", title: "How pools are ranked", lines: ranking });

  if (rules.notes) sections.push({ id: "notes", title: "Weapon and equipment notes", lines: [{ key: "notes", text: rules.notes }] });
  return sections;
}

// Two rule sets lined up section by section and line by line, for showing
// side by side. "same" is true where both say the same thing.
export interface CompareRow {
  key: string;
  left: string | null;
  right: string | null;
  same: boolean;
}

export function compareRuleSets(left: RuleSet, right: RuleSet): { id: ExplainSection["id"]; title: string; rows: CompareRow[] }[] {
  const a = explainRuleSet(left);
  const b = explainRuleSet(right);
  const ids = [...new Set([...a.map((section) => section.id), ...b.map((section) => section.id)])];
  return ids.map((id) => {
    const one = a.find((section) => section.id === id);
    const two = b.find((section) => section.id === id);
    const keys = [...new Set([...(one?.lines ?? []).map((line) => line.key), ...(two?.lines ?? []).map((line) => line.key)])];
    return {
      id,
      title: (one ?? two)?.title ?? "",
      rows: keys.map((key) => {
        const l = one?.lines.find((line) => line.key === key)?.text ?? null;
        const r = two?.lines.find((line) => line.key === key)?.text ?? null;
        return { key, left: l, right: r, same: l === r };
      }),
    };
  });
}
