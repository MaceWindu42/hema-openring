// The scoring function.
//
// computeMatchState takes a rule set and the ordered list of everything the
// scorekeeper entered, and returns the state of the match. It reads no clock,
// no database and no network, so the same list always gives the same answer.
// The server uses it to work out scores, and the scorekeeper page uses the
// very same code to show a preview and to keep scoring while offline.
import type { RuleSet } from "./ruleset-schema";

export type Side = "red" | "blue";
export type Winner = Side | "draw" | "doubleLoss";

export function otherSide(side: Side): Side {
  return side === "red" ? "blue" : "red";
}

interface EntryBase {
  // Made up by the device that recorded the entry.
  id: string;
  // Match clock reading when it was entered, in milliseconds.
  clockMs: number;
  // When it happened, in milliseconds, on whatever clock the caller uses
  // (the server's on the server, the device's on a device). Only used to
  // work out how far a running clock has moved on.
  at?: number;
}

// One fighter hit the other (or scored an action such as a disarm).
export interface HitEntry extends EntryBase {
  kind: "hit";
  side: Side;
  // The id of a target or an action in the rule set.
  scoreId: string;
  modifiers?: string[];
  // Present when the opponent landed an afterblow. targetId may be null for
  // rule sets that do not need to know where the afterblow landed.
  afterblow?: { targetId: string | null } | null;
}

// Both fighters hit at once.
export interface DoubleEntry extends EntryBase {
  kind: "double";
  redTargetId?: string | null;
  blueTargetId?: string | null;
}

export interface NoExchangeEntry extends EntryBase {
  kind: "no_exchange";
}

// "side" is the fighter who stepped out.
export interface RingOutEntry extends EntryBase {
  kind: "ring_out";
  side: Side;
}

// "side" is the fighter being penalised.
export interface PenaltyEntry extends EntryBase {
  kind: "penalty";
  side: Side;
  typeId: string;
  reason?: string;
}

// Takes back an earlier entry. The earlier entry stays in the list.
export interface UndoEntry extends EntryBase {
  kind: "undo";
  undoesId: string;
}

export interface ClockEntry extends EntryBase {
  kind: "clock_start" | "clock_stop";
}

// A medical hold: the match is paused while a fighter is looked at. Starting
// a hold also stops the clock.
export interface HoldEntry extends EntryBase {
  kind: "hold_start" | "hold_end";
}

// How a match ended when it did not simply run its course.
//   forfeit:          "side" did not appear, so the opponent wins.
//   couldNotContinue: "side" could not carry on. The rule set says who wins.
//   disqualified:     "side" was disqualified, so the opponent wins.
// Left out (or "rules"), the result is whatever the rule set gives from the
// score and the clock.
export type Ending = "rules" | "forfeit" | "couldNotContinue" | "disqualified";

// The scorekeeper confirmed the result. Nothing after this counts.
export interface ResultEntry extends EntryBase {
  kind: "result";
  ending?: Ending;
  // The fighter the ending applies to. Needed for every ending but "rules".
  side?: Side;
  // The referee's decision, for rule sets where the referee chooses the
  // winner when a fighter cannot continue.
  winner?: Side | "draw";
  // A private note for the organiser. Never shown on a scoreboard.
  note?: string;
}

export type ScoringEntry = HitEntry | DoubleEntry | NoExchangeEntry | RingOutEntry | PenaltyEntry;
export type LogEntry = ScoringEntry | UndoEntry | ClockEntry | HoldEntry | ResultEntry;

export const SCORING_KINDS = ["hit", "double", "no_exchange", "ring_out", "penalty"] as const;

export function isScoringEntry(entry: LogEntry): entry is ScoringEntry {
  return (SCORING_KINDS as readonly string[]).includes(entry.kind);
}

export interface Points {
  red: number;
  blue: number;
}

// A scoring entry together with what it was worth.
export interface ScoredEntry {
  entry: ScoringEntry;
  // True when a later undo took this entry back. It then scored nothing.
  voided: boolean;
  // The change to each fighter's score.
  award: Points;
  scoreAfter: Points;
  // Filled in for penalties: which step of the ladder this call reached.
  penalty?: { step: number; label: string; points: number; effect: "none" | "loseMatch" };
}

export interface PenaltyTally {
  calls: number;
  // Label of the most recent step, for example "Warning".
  lastLabel: string | null;
  byType: Record<string, number>;
}

export interface ClockState {
  running: boolean;
  // Clock reading at the last start or stop.
  elapsedMs: number;
  // When a running clock was started, on the caller's clock. Null if unknown.
  anchorAt: number | null;
}

export type FinishReason =
  | "lead"
  | "cap"
  | "time"
  | "overtime"
  | "suddenDeath"
  | "doubleLimit"
  | "disqualified"
  | "endedEarly"
  | "forfeit"
  | "couldNotContinue";

// How a match ended and who won. "side" is the fighter a forfeit, an injury
// stop or a disqualification applies to.
export interface Outcome {
  reason: FinishReason;
  winner: Winner;
  side?: Side;
}

export interface MatchState {
  score: Points;
  doubles: number;
  penalties: { red: PenaltyTally; blue: PenaltyTally };
  clock: ClockState;
  // True once the clock has reached the time limit.
  timeUp: boolean;
  phase: "regular" | "overtime" | "suddenDeath";
  // Set when the rules say the match is over. The scorekeeper still has to
  // confirm it.
  finish: Outcome | null;
  // True while a medical hold is on. Scoring waits until it ends.
  onHold: boolean;
  // True once the scorekeeper has confirmed the result.
  confirmed: boolean;
  // The confirmed result. Only set when confirmed is true.
  result: Outcome | null;
  // Every scoring entry in order, including ones that were undone.
  log: ScoredEntry[];
  // The most recent entry that still counts.
  last: ScoredEntry | null;
  // The entry the Undo button would take back, or null if there is none.
  undoableId: string | null;
  // True once anything has been entered or the clock has been started.
  started: boolean;
  // Entries that could not be applied, in plain words. Normally empty.
  problems: string[];
}

function emptyTally(): PenaltyTally {
  return { calls: 0, lastLabel: null, byType: {} };
}

function leaderOf(score: Points): Side | null {
  if (score.red > score.blue) return "red";
  if (score.blue > score.red) return "blue";
  return null;
}

// Points for two hits compared by target priority.
function byPriority(
  first: { side: Side; priority: number },
  second: { side: Side; priority: number },
  higherPoints: number,
  equalPoints: number,
): Points {
  const award: Points = { red: 0, blue: 0 };
  if (first.priority === second.priority) {
    award.red = equalPoints;
    award.blue = equalPoints;
  } else {
    const higher = first.priority > second.priority ? first.side : second.side;
    award[higher] = higherPoints;
  }
  return award;
}

export function computeMatchState(rules: RuleSet, entries: readonly LogEntry[]): MatchState {
  const problems: string[] = [];
  const targets = new Map(rules.targets.map((t) => [t.id, t]));
  const actions = new Map(rules.actions.map((a) => [a.id, a]));
  const modifiers = new Map(rules.modifiers.map((m) => [m.id, m]));
  const penaltyTypes = new Map(rules.penalties.types.map((p) => [p.id, p]));
  const timeLimitMs = rules.end.timeLimitSeconds === null ? null : rules.end.timeLimitSeconds * 1000;
  const overtimeFromMs = rules.end.overtime ? rules.end.overtime.afterSeconds * 1000 : null;

  // Nothing after a confirmed result counts.
  const resultIndex = entries.findIndex((e) => e.kind === "result");
  const live = resultIndex === -1 ? entries : entries.slice(0, resultIndex);
  if (resultIndex !== -1 && resultIndex < entries.length - 1) {
    problems.push("Entries made after the result was confirmed were ignored.");
  }

  // First pass: find which entries were taken back by an undo.
  const voided = new Set<string>();
  const seenScoring = new Set<string>();
  for (const entry of live) {
    if (isScoringEntry(entry)) {
      seenScoring.add(entry.id);
    } else if (entry.kind === "undo") {
      if (!seenScoring.has(entry.undoesId)) {
        problems.push("An undo pointed at an entry that is not in this match. It was ignored.");
      } else if (voided.has(entry.undoesId)) {
        problems.push("An entry was undone twice. The second undo was ignored.");
      } else {
        voided.add(entry.undoesId);
      }
    }
  }

  // Second pass: apply everything that still counts, in order.
  const score: Points = { red: 0, blue: 0 };
  const tallies = { red: emptyTally(), blue: emptyTally() };
  const clock: ClockState = { running: false, elapsedMs: 0, anchorAt: null };
  const log: ScoredEntry[] = [];
  const disqualified = new Set<Side>();
  let doubles = 0;
  let maxClockMs = 0;
  let started = false;
  let onHold = false;
  let overtimeWinner: Side | null = null;
  // Whether the scores were level at the moment time first ran out.
  let levelAtTimeUp: boolean | null = null;

  const change = (side: Side, amount: number): number => {
    const before = score[side];
    let after = before + amount;
    if (amount < 0 && rules.minimumScore !== null) {
      after = Math.max(Math.min(before, rules.minimumScore), after);
    }
    score[side] = after;
    return after - before;
  };

  for (const entry of live) {
    started = true;
    if (entry.clockMs > maxClockMs) maxClockMs = entry.clockMs;

    if (entry.kind === "clock_start") {
      clock.running = true;
      clock.elapsedMs = entry.clockMs;
      clock.anchorAt = entry.at ?? null;
    } else if (entry.kind === "clock_stop") {
      clock.running = false;
      clock.elapsedMs = entry.clockMs;
      clock.anchorAt = null;
    } else if (entry.kind === "hold_start") {
      onHold = true;
      if (clock.running) {
        clock.running = false;
        clock.elapsedMs = entry.clockMs;
        clock.anchorAt = null;
      }
    } else if (entry.kind === "hold_end") {
      onHold = false;
    } else if (isScoringEntry(entry)) {
      const item: ScoredEntry = {
        entry,
        voided: voided.has(entry.id),
        award: { red: 0, blue: 0 },
        scoreAfter: { red: 0, blue: 0 },
      };
      if (!item.voided) {
        const leaderBefore = leaderOf(score);
        const wanted: Points = { red: 0, blue: 0 };

        if (entry.kind === "hit") {
          const target = targets.get(entry.scoreId);
          const action = actions.get(entry.scoreId);
          if (!target && !action) {
            problems.push(`A hit used "${entry.scoreId}", which this rule set does not have. It scored nothing.`);
          } else {
            let value = (target ?? action)!.points;
            for (const modifierId of entry.modifiers ?? []) {
              const modifier = modifiers.get(modifierId);
              if (modifier) value += modifier.points;
              else problems.push(`A hit used the extra "${modifierId}", which this rule set does not have.`);
            }
            value = Math.max(0, value);
            const afterblow = target ? entry.afterblow : null;
            const mode = afterblow ? rules.afterblow.mode : "none";
            if (mode === "none") {
              wanted[entry.side] = value;
            } else if (mode === "deduct") {
              wanted[entry.side] = Math.max(0, value - rules.afterblow.deductPoints);
            } else {
              const afterTarget = afterblow?.targetId ? targets.get(afterblow.targetId) : undefined;
              if (!afterTarget || !target) {
                problems.push("An afterblow did not say where it landed. The exchange scored nothing.");
              } else if (mode === "full") {
                wanted[entry.side] = value;
                wanted[otherSide(entry.side)] = afterTarget.points;
              } else {
                Object.assign(
                  wanted,
                  byPriority(
                    { side: entry.side, priority: target.priority },
                    { side: otherSide(entry.side), priority: afterTarget.priority },
                    rules.afterblow.higherPriorityPoints,
                    rules.afterblow.equalPriorityPoints,
                  ),
                );
              }
            }
          }
        } else if (entry.kind === "double") {
          doubles += 1;
          if (rules.doubles.mode === "priority") {
            const red = entry.redTargetId ? targets.get(entry.redTargetId) : undefined;
            const blue = entry.blueTargetId ? targets.get(entry.blueTargetId) : undefined;
            if (!red || !blue) {
              problems.push("A double did not say where both hits landed. It scored nothing.");
            } else {
              Object.assign(
                wanted,
                byPriority(
                  { side: "red", priority: red.priority },
                  { side: "blue", priority: blue.priority },
                  rules.doubles.higherPriorityPoints,
                  rules.doubles.equalPriorityPoints,
                ),
              );
            }
          }
        } else if (entry.kind === "ring_out") {
          if (rules.ringOut.mode === "opponentScores") wanted[otherSide(entry.side)] = rules.ringOut.points;
          else if (rules.ringOut.mode === "offenderLoses") wanted[entry.side] = -rules.ringOut.points;
        } else if (entry.kind === "penalty") {
          const type = penaltyTypes.get(entry.typeId);
          if (!type) {
            problems.push(`A penalty used "${entry.typeId}", which this rule set does not have. It was ignored.`);
          } else {
            const tally = tallies[entry.side];
            const earlier = tally.byType[type.id] ?? 0;
            const stepIndex = Math.min(earlier, type.steps.length - 1);
            const step = type.steps[stepIndex];
            tally.byType[type.id] = earlier + 1;
            tally.calls += 1;
            tally.lastLabel = step.label;
            item.penalty = { step: stepIndex + 1, label: step.label, points: step.points, effect: step.effect };
            if (rules.penalties.pointsGoTo === "opponent") wanted[otherSide(entry.side)] = step.points;
            else wanted[entry.side] = -step.points;
            if (step.effect === "loseMatch") disqualified.add(entry.side);
          }
        }

        item.award.red = change("red", wanted.red);
        item.award.blue = change("blue", wanted.blue);

        // Overtime: the fighter who was ahead wins on their next point.
        if (
          overtimeWinner === null &&
          overtimeFromMs !== null &&
          entry.clockMs >= overtimeFromMs &&
          leaderBefore !== null &&
          item.award[leaderBefore] > 0
        ) {
          overtimeWinner = leaderBefore;
        }
      }
      item.scoreAfter = { ...score };
      log.push(item);
    }

    if (levelAtTimeUp === null && timeLimitMs !== null && maxClockMs >= timeLimitMs) {
      levelAtTimeUp = score.red === score.blue;
    }
  }

  const timeUp = timeLimitMs !== null && maxClockMs >= timeLimitMs;
  const leader = leaderOf(score);
  const lead = Math.abs(score.red - score.blue);

  // Work out whether the rules say the match is over. The checks run on the
  // scores as they stand now, so an undo can reopen a match.
  let finish: MatchState["finish"] = null;
  if (disqualified.size === 2) {
    finish = { reason: "disqualified", winner: "doubleLoss" };
  } else if (disqualified.size === 1) {
    const side: Side = disqualified.has("red") ? "red" : "blue";
    finish = { reason: "disqualified", winner: otherSide(side), side };
  } else if (rules.doubles.limit !== null && doubles >= rules.doubles.limit) {
    finish = { reason: "doubleLimit", winner: "doubleLoss" };
  } else if (
    rules.end.pointsCap !== null &&
    leader !== null &&
    Math.max(score.red, score.blue) >= rules.end.pointsCap
  ) {
    finish = { reason: "cap", winner: leader };
  } else if (rules.end.leadToWin !== null && leader !== null && lead >= rules.end.leadToWin) {
    finish = { reason: "lead", winner: leader };
  } else if (overtimeWinner !== null) {
    finish = { reason: "overtime", winner: overtimeWinner };
  } else if (timeUp) {
    if (leader !== null) {
      const brokeTie = rules.tie === "suddenDeath" && levelAtTimeUp === true;
      finish = { reason: brokeTie ? "suddenDeath" : "time", winner: leader };
    } else if (rules.tie === "draw") {
      finish = { reason: "time", winner: "draw" };
    }
  }

  let phase: MatchState["phase"] = "regular";
  if (!finish) {
    if (timeUp && rules.tie === "suddenDeath") phase = "suddenDeath";
    else if (overtimeFromMs !== null && maxClockMs >= overtimeFromMs) phase = "overtime";
  }

  const confirmed = resultIndex !== -1;
  const counted = log.filter((item) => !item.voided);
  const last = counted.length ? counted[counted.length - 1] : null;
  const resultEntry = confirmed ? (entries[resultIndex] as ResultEntry) : null;

  return {
    score,
    doubles,
    penalties: tallies,
    clock,
    timeUp,
    phase,
    finish,
    onHold: onHold && !confirmed,
    confirmed,
    result: resultEntry ? decideOutcome(rules, resultEntry, score, finish) : null,
    log,
    last,
    undoableId: !confirmed && last ? last.entry.id : null,
    started,
    problems,
  };
}

// Who won, and how, once the scorekeeper confirms a result.
//
//   forfeit          the fighter named did not appear: the opponent wins.
//   disqualified     the fighter named was disqualified: the opponent wins.
//   couldNotContinue the rule set decides: the fighter who can continue, the
//                    score as it stood, or whatever the referee chose.
//   anything else    what the rules gave from the score and the clock. If the
//                    match was finished before the rules ended it, whoever
//                    was ahead wins, and level scores are a draw.
export function decideOutcome(
  rules: RuleSet,
  confirmation: Pick<ResultEntry, "ending" | "side" | "winner">,
  score: Points,
  finish: Outcome | null,
): Outcome {
  const leader = leaderOf(score);
  const { ending, side } = confirmation;
  if (side && ending === "forfeit") return { reason: "forfeit", winner: otherSide(side), side };
  if (side && ending === "disqualified") return { reason: "disqualified", winner: otherSide(side), side };
  if (side && ending === "couldNotContinue") {
    const mode = rules.injury.winner;
    if (mode === "fighterWhoCanContinue") return { reason: "couldNotContinue", winner: otherSide(side), side };
    if (mode === "refereeChooses" && confirmation.winner) {
      return { reason: "couldNotContinue", winner: confirmation.winner, side };
    }
    // The score as it stood. Also used if the referee's choice is missing.
    return { reason: "couldNotContinue", winner: leader ?? "draw", side };
  }
  return finish ?? { reason: "endedEarly", winner: leader ?? "draw" };
}

// What the clock reads at a given moment. "now" must be on the same clock as
// the "at" values the entries carried.
export function clockReadingMs(clock: ClockState, now: number, rules: RuleSet): number {
  let reading = clock.elapsedMs;
  if (clock.running && clock.anchorAt !== null) {
    reading += Math.max(0, now - clock.anchorAt);
  }
  if (rules.end.timeLimitSeconds !== null) {
    reading = Math.min(reading, rules.end.timeLimitSeconds * 1000);
  }
  return Math.max(0, Math.floor(reading));
}

// What one more entry would do, for the scorekeeper's preview.
export function previewEntry(
  rules: RuleSet,
  entries: readonly LogEntry[],
  candidate: ScoringEntry,
): { before: MatchState; after: MatchState; scored: ScoredEntry } {
  const before = computeMatchState(rules, entries);
  const after = computeMatchState(rules, [...entries, candidate]);
  const scored = after.log[after.log.length - 1];
  return { before, after, scored };
}

// Checks that an entry only uses things the rule set has. Returns a problem
// in plain words, or null when the entry is fine.
export function checkEntryAgainstRules(rules: RuleSet, entry: LogEntry): string | null {
  const targetIds = new Set(rules.targets.map((t) => t.id));
  if (entry.kind === "hit") {
    const isTarget = targetIds.has(entry.scoreId);
    if (!isTarget && !rules.actions.some((a) => a.id === entry.scoreId)) {
      return "That target is not in this match's rule set.";
    }
    for (const modifierId of entry.modifiers ?? []) {
      if (!rules.modifiers.some((m) => m.id === modifierId)) return "That extra is not in this match's rule set.";
    }
    if (entry.afterblow) {
      if (!isTarget) return "An afterblow cannot follow that action.";
      const needsTarget = rules.afterblow.mode === "priority" || rules.afterblow.mode === "full";
      if (needsTarget && !(entry.afterblow.targetId && targetIds.has(entry.afterblow.targetId))) {
        return "The afterblow needs a target from this match's rule set.";
      }
    }
  } else if (entry.kind === "double") {
    if (rules.doubles.mode === "priority") {
      const ok =
        entry.redTargetId && entry.blueTargetId && targetIds.has(entry.redTargetId) && targetIds.has(entry.blueTargetId);
      if (!ok) return "A double needs a target for each fighter under this rule set.";
    }
  } else if (entry.kind === "penalty") {
    if (!rules.penalties.types.some((p) => p.id === entry.typeId)) {
      return "That penalty is not in this match's rule set.";
    }
  } else if (entry.kind === "result") {
    const ending = entry.ending ?? "rules";
    if (ending !== "rules" && !entry.side) {
      return "The result needs to say which fighter it applies to.";
    }
    if (ending === "couldNotContinue" && rules.injury.winner === "refereeChooses" && !entry.winner) {
      return "Under this rule set the referee decides the result when a fighter cannot continue. Enter the referee's decision.";
    }
  }
  return null;
}
