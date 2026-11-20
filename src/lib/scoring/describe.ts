// Turns scoring results into plain words for the scoreboard, the scorekeeper's
// preview and the match record. No server-only imports: runs in the browser.
import type { RuleSet } from "./ruleset-schema";
import { otherSide, type FinishReason, type Points, type ScoredEntry, type Side, type Winner } from "./score";

export function sideName(side: Side): string {
  return side === "red" ? "Red" : "Blue";
}

export function pointsText(count: number): string {
  if (count === 0) return "no points";
  const size = Math.abs(count);
  return `${size} ${size === 1 ? "point" : "points"}`;
}

function phraseFor(rules: RuleSet, id: string | null | undefined): string {
  if (!id) return "hit";
  const found = rules.targets.find((t) => t.id === id) ?? rules.actions.find((a) => a.id === id);
  return found ? found.phrase : "hit";
}

// Who gained or lost what, as in "1 point to Red" or "No points".
function awardText(award: Points): string {
  const parts: string[] = [];
  for (const side of ["red", "blue"] as const) {
    if (award[side] > 0) parts.push(`${pointsText(award[side])} to ${sideName(side)}`);
    if (award[side] < 0) parts.push(`${sideName(side)} loses ${pointsText(award[side])}`);
  }
  return parts.length ? parts.join(", ") : "No points";
}

// One line for an entry, as in "Red: hit to the head, 3 points".
export function describeScored(rules: RuleSet, item: ScoredEntry): string {
  const { entry, award } = item;
  switch (entry.kind) {
    case "hit": {
      const who = sideName(entry.side);
      let what = phraseFor(rules, entry.scoreId);
      for (const modifierId of entry.modifiers ?? []) {
        const modifier = rules.modifiers.find((m) => m.id === modifierId);
        if (modifier) what += `, ${modifier.phrase}`;
      }
      if (!entry.afterblow || rules.afterblow.mode === "none") {
        return `${who}: ${what}, ${pointsText(award[entry.side])}`;
      }
      if (rules.afterblow.mode === "deduct") {
        return `${who}: ${what} with an afterblow, ${pointsText(award[entry.side])}`;
      }
      return `${who}: ${what}. Afterblow by ${sideName(otherSide(entry.side))}: ${phraseFor(rules, entry.afterblow.targetId)}. ${awardText(award)}`;
    }
    case "double": {
      if (entry.redTargetId && entry.blueTargetId) {
        return `Double: Red ${phraseFor(rules, entry.redTargetId)}, Blue ${phraseFor(rules, entry.blueTargetId)}. ${awardText(award)}`;
      }
      return `Double hit. ${awardText(award)}`;
    }
    case "no_exchange":
      return "No exchange";
    case "ring_out":
      return `${sideName(entry.side)} stepped out of the ring. ${awardText(award)}`;
    case "penalty": {
      const against = sideName(entry.side);
      const step = item.penalty;
      if (!step) return `Penalty against ${against}`;
      if (step.effect === "loseMatch") return `Penalty against ${against}: ${step.label}. ${against} loses the match`;
      if (step.points === 0) return `Penalty against ${against}: ${step.label.toLowerCase()}`;
      const type = rules.penalties.types.find((t) => t.id === entry.typeId);
      const name = type && rules.penalties.types.length > 1 ? `${type.label} against` : "Penalty against";
      return `${name} ${against}: ${awardText(award)}`;
    }
  }
}

// Why the match is over, as in "Red wins by a 7 point lead".
export function describeFinish(
  rules: RuleSet,
  finish: { reason: FinishReason; winner: Winner; side?: Side },
  names?: { red: string; blue: string },
): string {
  const { reason, winner, side } = finish;
  const label = (fighter: Side) => (names ? `${names[fighter]} (${sideName(fighter)})` : sideName(fighter));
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
    case "disqualified":
      return `${who} wins. ${sideName(otherSide(winner))} was disqualified`;
    case "doubleLimit":
    case "endedEarly":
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
