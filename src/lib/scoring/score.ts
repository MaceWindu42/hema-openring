// The scoring function.
//
// computeMatchState takes a rule set and the ordered list of everything the
// scorekeeper entered, and returns the state of the match. It reads no clock,
// no database and no network, so the same list always gives the same answer.
// The server uses it to work out scores, and the scorekeeper page uses the
// very same code to show a preview and to keep scoring while offline. A
// future "try an exchange" panel can call it in the browser too: this module
// has no server-only imports.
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

// What was recorded about one hit. Referees do not all call a hit the same
// way, so a hit can be recorded at one of three levels, and only what was
// actually entered is stored:
//   points      just the points the referee gave
//   categoryId  the scoring category, such as high or low
//   targetId    the target that was hit, from which the category follows
// Exactly one of the three is set. The rule set maps target to category to
// points, so the same real hit scores the same at every level.
export interface Recorded {
  points?: number;
  categoryId?: string;
  targetId?: string;
}

// One fighter hit the other.
export interface HitEntry extends EntryBase, Recorded {
  kind: "hit";
  side: Side;
  modifiers?: string[];
  // Present when the opponent landed an afterblow. It may say what the
  // afterblow was (like a hit), or, when the hits are compared by priority
  // and the detail was not recorded, simply whose hit was the higher.
  afterblow?: (Recorded & { higher?: Side | "equal" }) | null;
}

// Both fighters hit at once. Like an afterblow, it may say what each hit
// was, or simply whose was the higher priority.
export interface DoubleEntry extends EntryBase {
  kind: "double";
  red?: Recorded;
  blue?: Recorded;
  higher?: Side | "equal";
}

export interface NoExchangeEntry extends EntryBase {
  kind: "no_exchange";
}

// "side" is the fighter who stepped out.
export interface RingOutEntry extends EntryBase {
  kind: "ring_out";
  side: Side;
}

// "side" is the fighter being penalised. "step" is the step of the type's
// ladder the referee gave, from 1, for a serious foul that skips ahead.
// Left out, it is the step after the highest one this fighter has had of
// that type.
export interface PenaltyEntry extends EntryBase {
  kind: "penalty";
  side: Side;
  typeId: string;
  step?: number;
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

// The referee asked for the clock to be put to a certain time. "clockMs" is
// the new reading and "fromMs" the reading before. Only done with the clock
// stopped. It can be taken back with an undo until the clock is started.
export interface ClockSetEntry extends EntryBase {
  kind: "clock_set";
  fromMs: number;
  reason?: string;
}

// The organiser reopened a match whose result had been confirmed. The
// earlier result no longer counts and the match carries on from where it
// was. Scorekeeper devices cannot send this.
export interface ReopenEntry extends EntryBase {
  kind: "reopen";
}

// A medical hold: the match is paused while a fighter is looked at. Starting
// a hold also stops the clock.
export interface HoldEntry extends EntryBase {
  kind: "hold_start" | "hold_end";
}

// The final call for a fighter who is not at the ring. "call_start" begins it
// for "side", and "call_end" takes it back because the fighter arrived. A
// call is only made before a match starts, and it does not start the match:
// the clock, the score and "started" are untouched. Anything else entered
// afterwards (the clock starting, for example) ends the call too.
export interface CallStartEntry extends EntryBase {
  kind: "call_start";
  side: Side;
}

export interface CallEndEntry extends EntryBase {
  kind: "call_end";
}

// A gear check at the ring, before the match starts, in a division that
// checks gear at the ring. "check" is "sticker" (the scorekeeper looked for
// the gear table's check sticker) or "full" (the scorekeeper ran the gear
// checklist). "passed" false sends the fighter to the gear table: the match
// waits. "note" says what failed, for the organiser only. Like a final
// call, a gear check never starts the match or touches the clock. The last
// one for a side is the one that counts.
export interface GearEntry extends EntryBase {
  kind: "gear";
  side: Side;
  check: "sticker" | "full";
  passed: boolean;
  note?: string;
}

// Sudden death. In a match that needs a winner (a bracket match or a
// tie-break match), when the scores are level as time runs out the referee
// sends the match to sudden death, and the scorekeeper records this entry.
// A tie-break match fought as sudden death from the start records it before
// anything else. From here the first clean exchange wins: a hit with no
// afterblow. A double or an afterblow exchange scores nothing and the match
// goes on. It can be taken back with an undo, like a scoring entry.
export interface SuddenDeathEntry extends EntryBase {
  kind: "sudden_death_start";
}

// How a match ended when it did not simply run its course.
//   forfeit:          "side" did not appear, so the opponent wins.
//   couldNotContinue: "side" could not carry on. The rule set says who wins.
//   disqualified:     "side" was disqualified, so the opponent wins.
//   refereeDecision:  sudden death ran its course (its doubles limit or its
//                     time) with nobody winning, and the referee chose the
//                     winner, given as "winner".
// Left out (or "rules"), the result is whatever the rule set gives from the
// score and the clock.
export type Ending = "rules" | "forfeit" | "couldNotContinue" | "disqualified" | "refereeDecision";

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
export type LogEntry =
  | ScoringEntry
  | UndoEntry
  | ClockEntry
  | ClockSetEntry
  | HoldEntry
  | CallStartEntry
  | CallEndEntry
  | ResultEntry
  | ReopenEntry
  | SuddenDeathEntry
  | GearEntry;

export const SCORING_KINDS = ["hit", "double", "no_exchange", "ring_out", "penalty"] as const;

export function isScoringEntry(entry: LogEntry): entry is ScoringEntry {
  return (SCORING_KINDS as readonly string[]).includes(entry.kind);
}

// Final call entries are about a fighter who has not appeared. They never
// start a match.
export function isCallEntry(entry: { kind: string }): entry is CallStartEntry | CallEndEntry {
  return entry.kind === "call_start" || entry.kind === "call_end";
}

// Entries made before a match about whether it can start: final calls and
// gear checks at the ring. They never start a match.
export function isBeforeStartEntry(entry: { kind: string }): boolean {
  return isCallEntry(entry) || entry.kind === "gear";
}

// A final call that is under way. "at" is when it began, on the caller's
// clock, or null if that is not known.
export interface CallState {
  id: string;
  side: Side;
  at: number | null;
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
  // For each penalty type, the highest step of its ladder given so far,
  // from 1. The next penalty of that type is the step after it.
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
  | "couldNotContinue"
  | "refereeDecision";

// How a match ended and who won. "side" is the fighter a forfeit, an injury
// stop or a disqualification applies to.
export interface Outcome {
  reason: FinishReason;
  winner: Winner;
  side?: Side;
}

// Sudden death under way. "fromMs" is the clock reading when it began, and
// "limitMs" the reading at which its own time runs out, or null when the
// rule set gives sudden death no time limit.
export interface SuddenDeathState {
  id: string;
  fromMs: number;
  limitMs: number | null;
  // Doubles called since sudden death began.
  doubles: number;
  // Set when sudden death has run its course with nobody winning: its
  // doubles limit was reached, or its time ran out. The referee then
  // decides the winner.
  exhausted: "doubles" | "time" | null;
}

export interface MatchState {
  score: Points;
  doubles: number;
  penalties: { red: PenaltyTally; blue: PenaltyTally };
  clock: ClockState;
  // True while the clock reads the time limit or more. Putting the clock
  // back makes it false again, so the match can carry on.
  timeUp: boolean;
  // The most recent clock adjustment that still counts, for telling both
  // corners about it. "at" is on the caller's clock.
  clockSet: { id: string; fromMs: number; toMs: number; at: number | null } | null;
  phase: "regular" | "overtime" | "suddenDeath";
  // Sudden death, once the scorekeeper has started it. Null otherwise.
  suddenDeath: SuddenDeathState | null;
  // The clock reading at which the clock stops by itself: the time limit,
  // or in sudden death its own limit. Null when there is none.
  clockLimitMs: number | null;
  // Set when the rules say the match is over. The scorekeeper still has to
  // confirm it.
  finish: Outcome | null;
  // True while a medical hold is on. Scoring waits until it ends.
  onHold: boolean;
  // The final call under way for a fighter who is not at the ring, or null.
  // Only ever set before the match has started.
  call: CallState | null;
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
  // True once the match is under way: the clock has been started, or an
  // entry that still counts has been made (a hit, a penalty, a clock
  // adjustment, sudden death). An entry taken back by Undo does not count,
  // so a match whose every entry was taken back before the clock ever ran
  // is not started again (see the second pass in computeMatchState).
  started: boolean;
  // True once the clock has been started at least once in this match.
  clockStarted: boolean;
  // When the medical hold under way began, on the caller's clock, or null
  // when there is none or the time is not known.
  holdSince: number | null;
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

// What a recorded hit is worth under a rule set.
//   points    what a clean hit scores
//   priority  for comparing two hits, or null when only points were recorded
//   afterblow whether an afterblow can follow it
//   level     how much was recorded
export interface Resolved {
  points: number;
  priority: number | null;
  afterblow: boolean;
  level: "points" | "priority" | "detail";
  categoryId: string | null;
}

// Turns what was recorded into points, by way of the rule set: a target
// gives its category, and a category gives its points. Returns null when
// nothing usable was recorded.
export function resolveRecorded(rules: RuleSet, recorded: Recorded | null | undefined): Resolved | null {
  if (!recorded) return null;
  if (recorded.targetId !== undefined) {
    const target = rules.targets.find((item) => item.id === recorded.targetId);
    const category = target ? rules.categories.find((item) => item.id === target.category) : undefined;
    if (!category) return null;
    return { points: category.points, priority: category.priority, afterblow: category.afterblow, level: "detail", categoryId: category.id };
  }
  if (recorded.categoryId !== undefined) {
    const category = rules.categories.find((item) => item.id === recorded.categoryId);
    if (!category) return null;
    return { points: category.points, priority: category.priority, afterblow: category.afterblow, level: "priority", categoryId: category.id };
  }
  if (recorded.points !== undefined) {
    return { points: Math.max(0, recorded.points), priority: null, afterblow: true, level: "points", categoryId: null };
  }
  return null;
}

// The point values a scorekeeper recording points only can choose from: what
// a clean hit can score in each category.
export function pointChoices(rules: RuleSet): number[] {
  const values = new Set(rules.categories.map((category) => category.points).filter((value) => value > 0));
  return [...values].sort((a, b) => b - a);
}

// Every value a single fighter can be given for one exchange, used to check
// an entry that recorded points only.
export function awardablePoints(rules: RuleSet): number[] {
  const values = new Set<number>();
  const extras = rules.modifiers.map((modifier) => modifier.points);
  const bonusSets: number[] = [0, ...extras, extras.reduce((sum, value) => sum + value, 0)];
  for (const category of rules.categories) {
    for (const bonus of bonusSets) {
      values.add(category.points + bonus);
      if (rules.afterblow.mode === "deduct") values.add(category.points + bonus - rules.afterblow.deductPoints);
    }
  }
  if (rules.afterblow.mode === "priority") {
    values.add(rules.afterblow.higherPriorityPoints);
    values.add(rules.afterblow.equalPriorityPoints);
  }
  if (rules.doubles.mode === "priority") {
    values.add(rules.doubles.higherPriorityPoints);
    values.add(rules.doubles.equalPriorityPoints);
  }
  return [...values].filter((value) => value > 0).sort((a, b) => b - a);
}

// Points for two hits compared by priority. When the detail of the hits was
// not recorded, "higher" says whose hit the referee ranked higher.
function byPriority(
  first: { side: Side; priority: number | null },
  second: { side: Side; priority: number | null },
  higher: Side | "equal" | undefined,
  higherPoints: number,
  equalPoints: number,
): Points | null {
  let winner: Side | "equal";
  if (first.priority !== null && second.priority !== null) {
    winner = first.priority === second.priority ? "equal" : first.priority > second.priority ? first.side : second.side;
  } else if (higher !== undefined) {
    winner = higher;
  } else {
    return null;
  }
  if (winner === "equal") return { red: equalPoints, blue: equalPoints };
  return { red: winner === "red" ? higherPoints : 0, blue: winner === "blue" ? higherPoints : 0 };
}

// The rule set's sudden death settings. A rule set saved on a scorekeeper
// device by an older version of the app has none: no sudden death then.
export function suddenDeathRules(rules: RuleSet): RuleSet["suddenDeath"] {
  return rules.suddenDeath ?? { mode: "none", doublesLimit: null, timeLimitSeconds: null };
}

export function computeMatchState(rules: RuleSet, entries: readonly LogEntry[]): MatchState {
  const problems: string[] = [];
  const modifiers = new Map(rules.modifiers.map((m) => [m.id, m]));
  const penaltyTypes = new Map(rules.penalties.types.map((p) => [p.id, p]));
  const timeLimitMs = rules.end.timeLimitSeconds === null ? null : rules.end.timeLimitSeconds * 1000;
  const overtimeFromMs = rules.end.overtime ? rules.end.overtime.afterSeconds * 1000 : null;

  // Nothing after a confirmed result counts, unless the organiser reopens
  // the match. Then the result is set aside and the match carries on.
  const live: LogEntry[] = [];
  let resultEntry: ResultEntry | null = null;
  let ignoredAfterResult = false;
  for (const entry of entries) {
    if (resultEntry) {
      if (entry.kind === "reopen") resultEntry = null;
      else ignoredAfterResult = true;
    } else if (entry.kind === "result") {
      resultEntry = entry;
    } else if (entry.kind !== "reopen") {
      live.push(entry);
    }
  }
  if (ignoredAfterResult) problems.push("Entries made after the result was confirmed were ignored.");

  // First pass: find which entries were taken back by an undo.
  const voided = new Set<string>();
  const seenScoring = new Set<string>();
  for (const entry of live) {
    if (isScoringEntry(entry) || entry.kind === "clock_set" || entry.kind === "sudden_death_start") {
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
  // What the clock read at the latest entry. Everything about time comes
  // from the recorded starts, stops and adjustments, never from the time of
  // day, so replaying the record always gives the same answer.
  let readingMs = 0;
  let started = false;
  let clockStarted = false;
  let onHold = false;
  let holdSince: number | null = null;
  let call: CallState | null = null;
  let clockSet: MatchState["clockSet"] = null;
  // Entries the Undo button can take back, oldest first.
  const undoStack: string[] = [];
  const clockSetIds = new Set<string>();
  let overtimeWinner: Side | null = null;
  // Whether the scores were level at the moment time first ran out.
  let levelAtTimeUp: boolean | null = null;
  // Sudden death, and who won it, once it has begun.
  let suddenDeath: SuddenDeathState | null = null;
  let suddenDeathWinner: Side | null = null;
  const suddenDeathSeconds = suddenDeathRules(rules).timeLimitSeconds;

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
    // A gear check at the ring is about whether the match can start. It
    // never starts it, and it does not end a final call.
    if (entry.kind === "gear") continue;
    // A final call does not start the match or touch the clock.
    if (entry.kind === "call_start") {
      if (started) problems.push("A final call was made after the match had started. It was ignored.");
      else call = { id: entry.id, side: entry.side, at: entry.at ?? null };
      continue;
    }
    if (entry.kind === "call_end") {
      call = null;
      continue;
    }
    // Anything else entered means the fighter who was called has arrived.
    call = null;
    // The match is under way once the clock has run or an entry counts. An
    // undo, and an entry it took back, do not start it: a hit entered by
    // mistake before the clock was started, then undone, leaves the match
    // as it was, so a final call or a gear check can still be made. A clock
    // start or stop always counts, as the clock has run; so does a medical
    // hold, which is only offered once the match is under way.
    if (entry.kind !== "undo" && !voided.has(entry.id)) started = true;
    const skipped = entry.kind === "undo" || ((entry.kind === "clock_set" || entry.kind === "sudden_death_start") && voided.has(entry.id));
    if (!skipped) readingMs = entry.clockMs;

    if (entry.kind === "clock_start") {
      clockStarted = true;
      clock.running = true;
      clock.elapsedMs = entry.clockMs;
      clock.anchorAt = entry.at ?? null;
      // Once the clock is running again an adjustment can no longer be
      // taken back: later readings were measured from it.
      for (let index = undoStack.length - 1; index >= 0; index--) {
        if (clockSetIds.has(undoStack[index])) undoStack.splice(index, 1);
      }
    } else if (entry.kind === "clock_set") {
      if (!voided.has(entry.id)) {
        clock.elapsedMs = entry.clockMs;
        if (clock.running) clock.anchorAt = entry.at ?? null;
        clockSet = { id: entry.id, fromMs: entry.fromMs, toMs: entry.clockMs, at: entry.at ?? null };
        clockSetIds.add(entry.id);
        undoStack.push(entry.id);
      }
    } else if (entry.kind === "sudden_death_start") {
      if (voided.has(entry.id)) {
        // Taken back: the match is as it was before.
      } else if (suddenDeath) {
        problems.push("Sudden death was started twice. The second start was ignored.");
      } else {
        suddenDeath = {
          id: entry.id,
          fromMs: entry.clockMs,
          limitMs: suddenDeathSeconds === null ? null : entry.clockMs + suddenDeathSeconds * 1000,
          doubles: 0,
          exhausted: null,
        };
        undoStack.push(entry.id);
      }
    } else if (entry.kind === "undo") {
      const index = undoStack.indexOf(entry.undoesId);
      if (index !== -1) undoStack.splice(index, 1);
      if (clockSet && clockSet.id === entry.undoesId) clockSet = null;
    } else if (entry.kind === "clock_stop") {
      clock.running = false;
      clock.elapsedMs = entry.clockMs;
      clock.anchorAt = null;
    } else if (entry.kind === "hold_start") {
      if (!onHold) holdSince = entry.at ?? null;
      onHold = true;
      if (clock.running) {
        clock.running = false;
        clock.elapsedMs = entry.clockMs;
        clock.anchorAt = null;
      }
    } else if (entry.kind === "hold_end") {
      onHold = false;
      holdSince = null;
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
          const hit = resolveRecorded(rules, entry);
          if (!hit) {
            problems.push("A hit used a target or category this rule set does not have. It scored nothing.");
          } else {
            let value = hit.points;
            for (const modifierId of entry.modifiers ?? []) {
              const modifier = modifiers.get(modifierId);
              if (modifier) value += modifier.points;
              else problems.push(`A hit used the extra "${modifierId}", which this rule set does not have.`);
            }
            value = Math.max(0, value);
            const afterblow = hit.afterblow ? entry.afterblow : null;
            const mode = afterblow ? rules.afterblow.mode : "none";
            if (mode === "none") {
              wanted[entry.side] = value;
            } else if (mode === "deduct") {
              wanted[entry.side] = Math.max(0, value - rules.afterblow.deductPoints);
            } else if (mode === "full") {
              const answer = resolveRecorded(rules, afterblow);
              if (!answer) {
                problems.push("An afterblow did not say what it was worth. The exchange scored nothing.");
              } else {
                wanted[entry.side] = value;
                wanted[otherSide(entry.side)] = answer.points;
              }
            } else {
              const answer = resolveRecorded(rules, afterblow);
              const compared = byPriority(
                { side: entry.side, priority: hit.priority },
                { side: otherSide(entry.side), priority: answer ? answer.priority : null },
                afterblow?.higher,
                rules.afterblow.higherPriorityPoints,
                rules.afterblow.equalPriorityPoints,
              );
              if (!compared) problems.push("An afterblow did not say which hit was the higher priority. The exchange scored nothing.");
              else Object.assign(wanted, compared);
            }
          }
        } else if (entry.kind === "double") {
          doubles += 1;
          if (rules.doubles.mode === "priority") {
            const red = resolveRecorded(rules, entry.red);
            const blue = resolveRecorded(rules, entry.blue);
            const compared = byPriority(
              { side: "red", priority: red ? red.priority : null },
              { side: "blue", priority: blue ? blue.priority : null },
              entry.higher,
              rules.doubles.higherPriorityPoints,
              rules.doubles.equalPriorityPoints,
            );
            if (!compared) problems.push("A double did not say which hit was the higher priority. It scored nothing.");
            else Object.assign(wanted, compared);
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
            const reached = tally.byType[type.id] ?? 0;
            const stepIndex = Math.min(Math.max(entry.step ?? reached + 1, 1), type.steps.length) - 1;
            const step = type.steps[stepIndex];
            tally.byType[type.id] = Math.max(reached, stepIndex + 1);
            tally.calls += 1;
            tally.lastLabel = step.label;
            item.penalty = { step: stepIndex + 1, label: step.label, points: step.points, effect: step.effect };
            if (rules.penalties.pointsGoTo === "opponent") wanted[otherSide(entry.side)] = step.points;
            else wanted[entry.side] = -step.points;
            if (step.effect === "loseMatch") disqualified.add(entry.side);
          }
        }

        // In sudden death only a clean exchange counts: a hit with no
        // afterblow wins it. A double or an afterblow exchange scores
        // nothing. Ring-outs and penalties score as usual, and leave the
        // fighter ahead the winner. Once sudden death is decided or has run
        // its course, nothing more scores.
        let cleanHitBy: Side | null = null;
        if (suddenDeath) {
          const deciding = suddenDeathWinner === null && suddenDeath.exhausted === null;
          if (entry.kind === "double") {
            suddenDeath.doubles += 1;
            wanted.red = 0;
            wanted.blue = 0;
            const cap = suddenDeathRules(rules).doublesLimit;
            if (deciding && cap !== null && suddenDeath.doubles >= cap) suddenDeath.exhausted = "doubles";
          } else if (entry.kind === "hit") {
            const hit = resolveRecorded(rules, entry);
            const answered = Boolean(hit && hit.afterblow && entry.afterblow);
            wanted.red = 0;
            wanted.blue = 0;
            if (hit && !answered && deciding) {
              cleanHitBy = entry.side;
              const extra = (entry.modifiers ?? []).reduce((sum, id) => sum + (modifiers.get(id)?.points ?? 0), 0);
              wanted[entry.side] = Math.max(0, hit.points + extra);
            }
          }
          if (!deciding) {
            wanted.red = 0;
            wanted.blue = 0;
          }
        }

        item.award.red = change("red", wanted.red);
        item.award.blue = change("blue", wanted.blue);

        if (suddenDeath && suddenDeathWinner === null && suddenDeath.exhausted === null) {
          suddenDeathWinner = cleanHitBy ?? leaderOf(score);
        }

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
      if (!item.voided) undoStack.push(entry.id);
    }

    if (timeLimitMs !== null && readingMs >= timeLimitMs) {
      if (levelAtTimeUp === null) levelAtTimeUp = score.red === score.blue;
    } else {
      // The clock is short of the limit (perhaps it was put back).
      levelAtTimeUp = null;
    }
  }

  // In sudden death the time limit no longer applies: only sudden death's
  // own, when the rule set gives one.
  if (suddenDeath && suddenDeathWinner === null && suddenDeath.exhausted === null) {
    if (suddenDeath.limitMs !== null && readingMs >= suddenDeath.limitMs) suddenDeath.exhausted = "time";
  }
  const clockLimitMs = suddenDeath ? suddenDeath.limitMs : timeLimitMs;
  const timeUp = clockLimitMs !== null && readingMs >= clockLimitMs;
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
  } else if (suddenDeath) {
    // Sudden death decides, or the referee does once it has run its course.
    if (suddenDeathWinner !== null) finish = { reason: "suddenDeath", winner: suddenDeathWinner };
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
    if (suddenDeath) phase = "suddenDeath";
    else if (timeUp && rules.tie === "suddenDeath") phase = "suddenDeath";
    else if (overtimeFromMs !== null && readingMs >= overtimeFromMs) phase = "overtime";
  }

  const confirmed = resultEntry !== null;
  const counted = log.filter((item) => !item.voided);
  const last = counted.length ? counted[counted.length - 1] : null;

  return {
    score,
    doubles,
    penalties: tallies,
    clock,
    timeUp,
    clockSet,
    phase,
    suddenDeath,
    clockLimitMs,
    finish,
    onHold: onHold && !confirmed,
    holdSince: onHold && !confirmed ? holdSince : null,
    call: confirmed ? null : call,
    confirmed,
    result: resultEntry ? decideOutcome(rules, resultEntry, score, finish) : null,
    log,
    last,
    undoableId: !confirmed && undoStack.length ? undoStack[undoStack.length - 1] : null,
    started,
    clockStarted,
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
  if (ending === "refereeDecision" && (confirmation.winner === "red" || confirmation.winner === "blue")) {
    return { reason: "refereeDecision", winner: confirmation.winner };
  }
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

// When a final call runs out, on the same clock as the call's "at". Null when
// the rule set gives no set time, or the start of the call is not known.
export function callEndsAt(rules: RuleSet, call: CallState): number | null {
  if (call.at === null || rules.noShow.callSeconds === null) return null;
  return call.at + rules.noShow.callSeconds * 1000;
}

// What the clock reads at a given moment. "now" must be on the same clock as
// the "at" values the entries carried. The clock stops at "limit": pass the
// match's clockLimitMs (which knows about sudden death), or a rule set for
// its ordinary time limit.
export function clockReadingMs(clock: ClockState, now: number, limit: RuleSet | number | null): number {
  let reading = clock.elapsedMs;
  if (clock.running && clock.anchorAt !== null) {
    reading += Math.max(0, now - clock.anchorAt);
  }
  const limitMs =
    limit === null || typeof limit === "number" ? limit : limit.end.timeLimitSeconds === null ? null : limit.end.timeLimitSeconds * 1000;
  if (limitMs !== null) reading = Math.min(reading, limitMs);
  return Math.max(0, Math.floor(reading));
}

// Whether the scorekeeper may send this match to sudden death now, and if
// not, why not in plain words. "needsWinner" is true for a match that cannot
// end level (a bracket or tie-break match). "fromTheStart" is true for a
// tie-break match the organiser made a sudden death match: it may begin
// sudden death before anything else.
export function suddenDeathProblem(
  rules: RuleSet,
  state: MatchState,
  match: { needsWinner: boolean; fromTheStart: boolean },
): string | null {
  if (state.confirmed) return "This match already has a confirmed result.";
  if (state.suddenDeath) return "Sudden death has already started.";
  if (state.score.red !== state.score.blue) return "The scores are not level, so there is no sudden death.";
  if (match.fromTheStart) return null;
  if (!match.needsWinner) return "Only a match that needs a winner goes to sudden death. This one may end level.";
  if (suddenDeathRules(rules).mode !== "suddenDeath") return "This match's rule set has no sudden death.";
  if (state.finish && state.finish.winner !== "draw") return "The match is already over under the rules.";
  if (!state.timeUp) return "Sudden death only starts when time has run out with the scores level.";
  return null;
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

// Checks one recorded hit: exactly one level, and only things the rule set
// has. Returns a problem in plain words, or null.
function checkRecorded(rules: RuleSet, recorded: Recorded, what: string): string | null {
  const given = [recorded.points, recorded.categoryId, recorded.targetId].filter((value) => value !== undefined).length;
  if (given !== 1) return `${what} must be recorded as points, a category or a target: one of the three.`;
  if (recorded.targetId !== undefined && !rules.targets.some((item) => item.id === recorded.targetId)) {
    return "That target is not in this match's rule set.";
  }
  if (recorded.categoryId !== undefined && !rules.categories.some((item) => item.id === recorded.categoryId)) {
    return "That category is not in this match's rule set.";
  }
  if (recorded.points !== undefined && !awardablePoints(rules).includes(recorded.points)) {
    return `This match's rule set cannot award ${recorded.points} for one exchange.`;
  }
  return null;
}

const hasDetail = (recorded: Recorded | null | undefined) =>
  Boolean(recorded && (recorded.points !== undefined || recorded.categoryId !== undefined || recorded.targetId !== undefined));

// Checks that an entry only uses things the rule set has. Returns a problem
// in plain words, or null when the entry is fine.
export function checkEntryAgainstRules(rules: RuleSet, entry: LogEntry): string | null {
  if (entry.kind === "hit") {
    const problem = checkRecorded(rules, entry, "A hit");
    if (problem) return problem;
    for (const modifierId of entry.modifiers ?? []) {
      if (!rules.modifiers.some((m) => m.id === modifierId)) return "That extra is not in this match's rule set.";
    }
    if (entry.afterblow) {
      const hit = resolveRecorded(rules, entry);
      if (hit && !hit.afterblow) return "An afterblow cannot follow that action.";
      if (hasDetail(entry.afterblow)) {
        const afterProblem = checkRecorded(rules, entry.afterblow, "An afterblow");
        if (afterProblem) return afterProblem;
      }
      const answer = resolveRecorded(rules, entry.afterblow);
      if (rules.afterblow.mode === "full" && !answer) return "Under this rule set an afterblow scores, so it needs to say what it was.";
      if (rules.afterblow.mode === "priority") {
        const comparable = hit?.priority != null && answer?.priority != null;
        if (!comparable && entry.afterblow.higher === undefined) {
          return "The afterblow needs to say what it was, or which hit was the higher priority.";
        }
      }
    }
  } else if (entry.kind === "double") {
    for (const [recorded, what] of [
      [entry.red, "Red's hit in a double"],
      [entry.blue, "Blue's hit in a double"],
    ] as const) {
      if (hasDetail(recorded)) {
        const problem = checkRecorded(rules, recorded as Recorded, what);
        if (problem) return problem;
      }
    }
    if (rules.doubles.mode === "priority") {
      const red = resolveRecorded(rules, entry.red);
      const blue = resolveRecorded(rules, entry.blue);
      const comparable = red?.priority != null && blue?.priority != null;
      if (!comparable && entry.higher === undefined) {
        return "A double needs to say what each hit was, or which was the higher priority.";
      }
    }
  } else if (entry.kind === "penalty") {
    const type = rules.penalties.types.find((p) => p.id === entry.typeId);
    if (!type) {
      return "That penalty is not in this match's rule set.";
    }
    if (entry.step !== undefined && (!Number.isInteger(entry.step) || entry.step < 1 || entry.step > type.steps.length)) {
      return "That penalty step is not in this match's rule set.";
    }
  } else if (entry.kind === "clock_set") {
    const limit = rules.end.timeLimitSeconds;
    if (limit !== null && entry.clockMs > limit * 1000) return "The clock cannot be set past the time limit.";
  } else if (entry.kind === "result") {
    const ending = entry.ending ?? "rules";
    if (ending === "refereeDecision") {
      if (entry.winner !== "red" && entry.winner !== "blue") return "Enter which fighter the referee gave the match to.";
      return null;
    }
    if (ending !== "rules" && !entry.side) {
      return "The result needs to say which fighter it applies to.";
    }
    if (ending === "couldNotContinue" && rules.injury.winner === "refereeChooses" && !entry.winner) {
      return "Under this rule set the referee decides the result when a fighter cannot continue. Enter the referee's decision.";
    }
  }
  return null;
}
