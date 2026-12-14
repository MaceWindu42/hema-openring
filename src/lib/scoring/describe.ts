// Turns scoring results into plain words for the scoreboard, the scorekeeper's
// preview and the match record. A hit is worded from what was actually
// recorded, never from detail that was not entered:
//   points only   "Red: 3 points"
//   category      "Red: high priority, 3 points"
//   target        "Red: hit to the head, 3 points"
// "Red" and "Blue" are the corner names unless the event or division calls
// its corners something else (see src/lib/look.ts): every function here takes
// the names to use.
// No server-only imports: runs in the browser.
import type { RuleSet } from "./ruleset-schema";
import { otherSide, type FinishReason, type Points, type Recorded, type ScoredEntry, type Side, type Winner } from "./score";

// What the two corners are called on the screens.
export type CornerNames = { red: string; blue: string };
export const STANDARD_CORNER_NAMES: CornerNames = { red: "Red", blue: "Blue" };

export function sideName(side: Side, corners: CornerNames = STANDARD_CORNER_NAMES): string {
  return corners[side];
}

export function pointsText(count: number): string {
  if (count === 0) return "no points";
  const size = Math.abs(count);
  return `${size} ${size === 1 ? "point" : "points"}`;
}

// The words for what was recorded about a hit, or null when only points (or
// nothing) were recorded.
function phraseFor(rules: RuleSet, recorded: Recorded | null | undefined): string | null {
  if (!recorded) return null;
  if (recorded.targetId !== undefined) return rules.targets.find((item) => item.id === recorded.targetId)?.phrase ?? null;
  if (recorded.categoryId !== undefined) return rules.categories.find((item) => item.id === recorded.categoryId)?.phrase ?? null;
  return null;
}

// Who gained or lost what, as in "1 point to Red" or "No points".
function awardText(award: Points, corners: CornerNames): string {
  const parts: string[] = [];
  for (const side of ["red", "blue"] as const) {
    if (award[side] > 0) parts.push(`${pointsText(award[side])} to ${sideName(side, corners)}`);
    if (award[side] < 0) parts.push(`${sideName(side, corners)} loses ${pointsText(award[side])}`);
  }
  return parts.length ? parts.join(", ") : "No points";
}

// One line for an entry, as in "Red: hit to the head, 3 points".
export function describeScored(rules: RuleSet, item: ScoredEntry, corners: CornerNames = STANDARD_CORNER_NAMES): string {
  const { entry, award } = item;
  switch (entry.kind) {
    case "hit": {
      const who = sideName(entry.side, corners);
      let what = phraseFor(rules, entry);
      for (const modifierId of entry.modifiers ?? []) {
        const modifier = rules.modifiers.find((m) => m.id === modifierId);
        if (modifier) what = what ? `${what}, ${modifier.phrase}` : modifier.phrase;
      }
      if (!entry.afterblow || rules.afterblow.mode === "none") {
        return what ? `${who}: ${what}, ${pointsText(award[entry.side])}` : `${who}: ${pointsText(award[entry.side])}`;
      }
      const answerer = sideName(otherSide(entry.side), corners);
      if (rules.afterblow.mode === "deduct") {
        return `${who}: ${what ?? "hit"} with an afterblow, ${pointsText(award[entry.side])}`;
      }
      const answer = phraseFor(rules, entry.afterblow);
      const first = what ? `${who}: ${what}.` : `${who} hit.`;
      return `${first} Afterblow by ${answerer}${answer ? `: ${answer}` : ""}. ${awardText(award, corners)}`;
    }
    case "double": {
      const red = phraseFor(rules, entry.red);
      const blue = phraseFor(rules, entry.blue);
      if (red && blue) return `Double: ${corners.red} ${red}, ${corners.blue} ${blue}. ${awardText(award, corners)}`;
      return `Double hit. ${awardText(award, corners)}`;
    }
    case "no_exchange":
      return "No exchange";
    case "ring_out":
      return `${sideName(entry.side, corners)} stepped out of the ring. ${awardText(award, corners)}`;
    case "penalty": {
      const against = sideName(entry.side, corners);
      const step = item.penalty;
      if (!step) return `Penalty against ${against}`;
      if (step.effect === "loseMatch") return `Penalty against ${against}: ${step.label}. ${against} loses the match`;
      if (step.points === 0) return `Penalty against ${against}: ${step.label.toLowerCase()}`;
      const type = rules.penalties.types.find((t) => t.id === entry.typeId);
      const name = type && rules.penalties.types.length > 1 ? `${type.label} against` : "Penalty against";
      return `${name} ${against}: ${awardText(award, corners)}`;
    }
  }
}

// Why the match is over, as in "Red wins by a 7 point lead".
export function describeFinish(
  rules: RuleSet,
  finish: { reason: FinishReason; winner: Winner; side?: Side },
  names?: { red: string; blue: string },
  corners: CornerNames = STANDARD_CORNER_NAMES,
): string {
  const { reason, winner, side } = finish;
  const label = (fighter: Side) => (names ? `${names[fighter]} (${sideName(fighter, corners)})` : sideName(fighter, corners));
  if (reason === "couldNotContinue") {
    const stopped = side ? `${label(side)} could not continue` : "a fighter could not continue";
    const outcome =
      winner === "draw" ? "The match is a draw" : winner === "doubleLoss" ? "Both fighters lose" : `${label(winner)} wins`;
    return `Match ended: ${stopped}. ${outcome}`;
  }
  if (winner === "draw") return reason === "time" ? "Time is up. The match is a draw" : "The match is a draw";
  if (winner === "doubleLoss") {
    if (reason === "doubleLimit") return "Doubles limit reached. Both fighters lose";
    return "Both fighters lose the match";
  }
  const who = label(winner);
  switch (reason) {
    case "forfeit":
      return `${who} won by forfeit`;
    case "lead":
      return `${who} wins by a ${rules.end.leadToWin} point lead`;
    case "cap":
      return `${who} wins by reaching ${pointsText(rules.end.pointsCap ?? 0)}`;
    case "time":
      return `Time is up. ${who} wins`;
    case "overtime":
      return `${who} wins in overtime`;
    case "suddenDeath":
      return `${who} wins in sudden death`;
    case "refereeDecision":
      return `${who} wins on the referee's decision after sudden death`;
    case "disqualified":
      return `${who} wins. ${sideName(otherSide(winner), corners)} was disqualified`;
    default:
      return `${who} wins`;
  }
}

// "1:05" from 65000.
export function formatClock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

// The line the scorekeeper sees on the next match once a result is
// confirmed, so the table knows it was saved: "Result saved: Rowan Pike won
// 3 to 1".
export function resultSavedText(outcome: { winner: Winner; reason: FinishReason }, names: { red: string; blue: string }, score: Points): string {
  const { winner, reason } = outcome;
  if (winner === "red" || winner === "blue") {
    const loser = otherSide(winner);
    return reason === "forfeit"
      ? `Result saved: ${names[winner]} won by forfeit`
      : `Result saved: ${names[winner]} won ${score[winner]} to ${score[loser]}`;
  }
  if (winner === "draw") return `Result saved: a draw, ${score.red} to ${score.blue}`;
  return `Result saved: both fighters lost, ${score.red} to ${score.blue}`;
}
