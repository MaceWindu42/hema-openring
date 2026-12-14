import { describe, expect, it } from "vitest";
import { DEFAULT_RULESET as RULES } from "./bundled";
import { describeFinish, describeScored, formatClock, resultSavedText } from "./describe";
import {
  checkEntryAgainstRules,
  clockReadingMs,
  computeMatchState,
  previewEntry,
  type LogEntry,
  type Side,
} from "./score";
import { CAP_AND_DEDUCT, SUDDEN_DEATH } from "./test-rulesets";

// Small helpers that build entries with ids that count up.
let counter = 0;
const nextId = () => `e${++counter}`;
const hit = (side: Side, scoreId: string, extra: Partial<LogEntry> = {}): LogEntry =>
  ({ id: nextId(), kind: "hit", side, targetId: scoreId, clockMs: 10_000, ...extra }) as LogEntry;
const afterblow = (side: Side, scoreId: string, afterTarget: string | null, clockMs = 10_000): LogEntry => ({
  id: nextId(),
  kind: "hit",
  side,
  targetId: scoreId,
  afterblow: afterTarget ? { targetId: afterTarget } : {},
  clockMs,
});
const double = (redTargetId: string | null, blueTargetId: string | null): LogEntry => ({
  id: nextId(),
  kind: "double",
  red: redTargetId ? { targetId: redTargetId } : undefined,
  blue: blueTargetId ? { targetId: blueTargetId } : undefined,
  clockMs: 10_000,
});
const noExchange = (): LogEntry => ({ id: nextId(), kind: "no_exchange", clockMs: 10_000 });
const ringOut = (side: Side): LogEntry => ({ id: nextId(), kind: "ring_out", side, clockMs: 10_000 });
const penalty = (side: Side, typeId = "penalty"): LogEntry => ({ id: nextId(), kind: "penalty", side, typeId, clockMs: 10_000 });
const undo = (target: LogEntry): LogEntry => ({ id: nextId(), kind: "undo", undoesId: target.id, clockMs: 10_000 });
const start = (clockMs: number, at?: number): LogEntry => ({ id: nextId(), kind: "clock_start", clockMs, at });
const stop = (clockMs: number, at?: number): LogEntry => ({ id: nextId(), kind: "clock_stop", clockMs, at });
const result = (): LogEntry => ({ id: nextId(), kind: "result", clockMs: 10_000 });

describe("bundled rule set: hits", () => {
  it("starts level with nothing entered", () => {
    const state = computeMatchState(RULES, []);
    expect(state.score).toEqual({ red: 0, blue: 0 });
    expect(state.started).toBe(false);
    expect(state.finish).toBeNull();
    expect(state.undoableId).toBeNull();
    expect(state.last).toBeNull();
  });

  it.each(["head", "neck", "shoulders", "upper-arms", "chest-thrust"])("scores 3 for the high priority target %s", (target) => {
    expect(computeMatchState(RULES, [hit("red", target)]).score).toEqual({ red: 3, blue: 0 });
  });

  it.each(["hands", "lower-arms", "torso-cut", "hips", "legs"])("scores 1 for the low priority target %s", (target) => {
    expect(computeMatchState(RULES, [hit("blue", target)]).score).toEqual({ red: 0, blue: 1 });
  });

  it("scores 3 for a clean disarm", () => {
    expect(computeMatchState(RULES, [hit("blue", "disarm")]).score).toEqual({ red: 0, blue: 3 });
  });

  it("adds up a run of exchanges for both fighters", () => {
    const state = computeMatchState(RULES, [hit("red", "head"), hit("blue", "legs"), hit("red", "hands"), hit("blue", "neck")]);
    expect(state.score).toEqual({ red: 4, blue: 4 });
    expect(state.log).toHaveLength(4);
    expect(state.log[2].scoreAfter).toEqual({ red: 4, blue: 1 });
  });

  it("scores nothing for a no exchange but keeps it in the record", () => {
    const state = computeMatchState(RULES, [noExchange()]);
    expect(state.score).toEqual({ red: 0, blue: 0 });
    expect(state.log).toHaveLength(1);
    expect(state.started).toBe(true);
  });

  it("scores nothing and reports a problem for a target the rule set does not have", () => {
    const state = computeMatchState(RULES, [hit("red", "elbow")]);
    expect(state.score).toEqual({ red: 0, blue: 0 });
    expect(state.problems).toHaveLength(1);
  });

  it("does not change its inputs", () => {
    const entries = [hit("red", "head"), penalty("blue")];
    const copy = JSON.parse(JSON.stringify(entries));
    const rulesCopy = JSON.parse(JSON.stringify(RULES));
    computeMatchState(RULES, entries);
    expect(entries).toEqual(copy);
    expect(RULES).toEqual(rulesCopy);
  });

  it("gives the same answer every time for the same list", () => {
    const entries = [hit("red", "head"), afterblow("blue", "neck", "legs"), ringOut("red"), penalty("blue"), penalty("blue")];
    expect(computeMatchState(RULES, entries)).toEqual(computeMatchState(RULES, entries));
  });
});

describe("bundled rule set: afterblows and doubles", () => {
  it("gives the first hitter 1 when their target is the higher priority", () => {
    const state = computeMatchState(RULES, [afterblow("red", "head", "legs")]);
    expect(state.score).toEqual({ red: 1, blue: 0 });
  });

  it("gives the afterblow hitter 1 when the afterblow lands on the higher priority target", () => {
    const state = computeMatchState(RULES, [afterblow("red", "legs", "head")]);
    expect(state.score).toEqual({ red: 0, blue: 1 });
  });

  it.each([
    ["head", "neck"],
    ["legs", "hands"],
  ])("gives nothing when both hits are equal priority (%s against %s)", (first, second) => {
    const state = computeMatchState(RULES, [afterblow("blue", first, second)]);
    expect(state.score).toEqual({ red: 0, blue: 0 });
  });

  it("does not count an afterblow as a double", () => {
    expect(computeMatchState(RULES, [afterblow("red", "head", "legs")]).doubles).toBe(0);
  });

  it("scores a double by priority and counts it", () => {
    const state = computeMatchState(RULES, [double("legs", "head"), double("head", "head"), double("neck", "hips")]);
    expect(state.score).toEqual({ red: 1, blue: 1 });
    expect(state.doubles).toBe(3);
  });

  it("scores nothing for a double with a missing target and reports it", () => {
    const state = computeMatchState(RULES, [double("head", null)]);
    expect(state.score).toEqual({ red: 0, blue: 0 });
    expect(state.doubles).toBe(1);
    expect(state.problems).toHaveLength(1);
  });
});

describe("bundled rule set: ring-outs and penalties", () => {
  it("gives the opponent 1 for a ring-out", () => {
    expect(computeMatchState(RULES, [ringOut("red")]).score).toEqual({ red: 0, blue: 1 });
    expect(computeMatchState(RULES, [ringOut("blue")]).score).toEqual({ red: 1, blue: 0 });
  });

  it("escalates penalties: warning, then 1 point, then 3 points to the opponent", () => {
    const calls = [penalty("red"), penalty("red"), penalty("red")];
    const one = computeMatchState(RULES, calls.slice(0, 1));
    expect(one.score).toEqual({ red: 0, blue: 0 });
    expect(one.log[0].penalty).toMatchObject({ step: 1, label: "Warning", points: 0 });

    const two = computeMatchState(RULES, calls.slice(0, 2));
    expect(two.score).toEqual({ red: 0, blue: 1 });
    expect(two.log[1].penalty).toMatchObject({ step: 2, label: "1 point", points: 1 });

    const three = computeMatchState(RULES, calls);
    expect(three.score).toEqual({ red: 0, blue: 4 });
    expect(three.penalties.red).toMatchObject({ calls: 3, lastLabel: "3 points" });
    expect(three.penalties.blue.calls).toBe(0);
  });

  it("repeats the last step for a fourth penalty", () => {
    const state = computeMatchState(RULES, [penalty("red"), penalty("red"), penalty("red"), penalty("red")]);
    expect(state.score).toEqual({ red: 0, blue: 7 });
    expect(state.log[3].penalty).toMatchObject({ step: 3, points: 3 });
  });

  it("keeps a separate penalty count for each fighter", () => {
    const state = computeMatchState(RULES, [penalty("red"), penalty("blue"), penalty("blue")]);
    expect(state.score).toEqual({ red: 1, blue: 0 });
    expect(state.penalties.red.lastLabel).toBe("Warning");
    expect(state.penalties.blue.lastLabel).toBe("1 point");
  });
});

describe("bundled rule set: undo", () => {
  it("takes back the last exchange without removing it from the record", () => {
    const first = hit("red", "head");
    const second = hit("blue", "head");
    const state = computeMatchState(RULES, [first, second, undo(second)]);
    expect(state.score).toEqual({ red: 3, blue: 0 });
    expect(state.log).toHaveLength(2);
    expect(state.log[1].voided).toBe(true);
    expect(state.log[1].award).toEqual({ red: 0, blue: 0 });
    expect(state.last?.entry.id).toBe(first.id);
    expect(state.undoableId).toBe(first.id);
  });

  it("can undo twice in a row, working backwards", () => {
    const first = hit("red", "head");
    const second = hit("blue", "legs");
    const state = computeMatchState(RULES, [first, second, undo(second), undo(first)]);
    expect(state.score).toEqual({ red: 0, blue: 0 });
    expect(state.undoableId).toBeNull();
  });

  it("puts the penalty ladder back a step when a penalty is undone", () => {
    const warning = penalty("red");
    const onePoint = penalty("red");
    const state = computeMatchState(RULES, [warning, onePoint, undo(onePoint), penalty("red")]);
    expect(state.score).toEqual({ red: 0, blue: 1 });
    expect(state.penalties.red.calls).toBe(2);
    expect(state.log[2].penalty).toMatchObject({ step: 2, points: 1 });
  });

  it("does not count an undone double", () => {
    const both = double("head", "legs");
    const state = computeMatchState(RULES, [both, undo(both)]);
    expect(state.doubles).toBe(0);
    expect(state.score).toEqual({ red: 0, blue: 0 });
  });

  it("ignores an undo for an entry that is not there, and a second undo of the same entry", () => {
    const first = hit("red", "head");
    const stray: LogEntry = { id: nextId(), kind: "undo", undoesId: "nothing", clockMs: 0 };
    const state = computeMatchState(RULES, [first, stray, undo(first), undo(first)]);
    expect(state.score).toEqual({ red: 0, blue: 0 });
    expect(state.problems).toHaveLength(2);
  });

  it("reopens a match that had reached its end", () => {
    const entries = [hit("red", "head"), hit("red", "head")];
    const winning = hit("red", "legs");
    expect(computeMatchState(RULES, [...entries, winning]).finish).toEqual({ reason: "lead", winner: "red" });
    expect(computeMatchState(RULES, [...entries, winning, undo(winning)]).finish).toBeNull();
  });
});

describe("bundled rule set: how a match ends", () => {
  it("is not over at a 6 point lead", () => {
    expect(computeMatchState(RULES, [hit("red", "head"), hit("red", "head")]).finish).toBeNull();
  });

  it("ends when one fighter leads by 7", () => {
    const state = computeMatchState(RULES, [hit("blue", "head"), hit("blue", "head"), hit("blue", "hands")]);
    expect(state.finish).toEqual({ reason: "lead", winner: "blue" });
  });

  it("goes by the lead, not the total", () => {
    const state = computeMatchState(RULES, [hit("red", "head"), hit("red", "head"), hit("blue", "head"), hit("red", "head")]);
    expect(state.score).toEqual({ red: 9, blue: 3 });
    expect(state.finish).toBeNull();
  });

  it("ends at 120 seconds with the leader winning", () => {
    const state = computeMatchState(RULES, [start(0), hit("red", "legs", { clockMs: 30_000 }), stop(120_000)]);
    expect(state.timeUp).toBe(true);
    expect(state.finish).toEqual({ reason: "time", winner: "red" });
  });

  it("is not over at 119 seconds", () => {
    const state = computeMatchState(RULES, [start(0), hit("red", "legs", { clockMs: 30_000 }), stop(119_000)]);
    expect(state.timeUp).toBe(false);
    expect(state.finish).toBeNull();
  });

  it("is a draw when time runs out with the scores level", () => {
    const state = computeMatchState(RULES, [start(0), hit("red", "legs"), hit("blue", "legs"), stop(120_000)]);
    expect(state.finish).toEqual({ reason: "time", winner: "draw" });
  });

  it("counts an exchange entered after the bell towards the result", () => {
    const state = computeMatchState(RULES, [
      start(0),
      hit("red", "legs", { clockMs: 50_000 }),
      stop(120_000),
      hit("blue", "head", { clockMs: 120_000 }),
    ]);
    expect(state.finish).toEqual({ reason: "time", winner: "blue" });
  });

  it("records the confirmed result and ignores anything after it", () => {
    const state = computeMatchState(RULES, [
      hit("red", "head"),
      hit("red", "head"),
      hit("red", "legs"),
      result(),
      hit("blue", "head"),
    ]);
    expect(state.confirmed).toBe(true);
    expect(state.result).toEqual({ reason: "lead", winner: "red" });
    expect(state.score).toEqual({ red: 7, blue: 0 });
    expect(state.undoableId).toBeNull();
    expect(state.problems).toHaveLength(1);
  });

  it("records a match that was finished early as won by the leader, or drawn", () => {
    expect(computeMatchState(RULES, [hit("blue", "legs"), result()]).result).toEqual({ reason: "endedEarly", winner: "blue" });
    expect(computeMatchState(RULES, [result()]).result).toEqual({ reason: "endedEarly", winner: "draw" });
  });
});

describe("clock", () => {
  it("follows starts and stops", () => {
    const running = computeMatchState(RULES, [start(0, 1_000)]);
    expect(running.clock).toEqual({ running: true, elapsedMs: 0, anchorAt: 1_000 });
    expect(clockReadingMs(running.clock, 6_500, RULES)).toBe(5_500);

    const stopped = computeMatchState(RULES, [start(0, 1_000), stop(20_000, 21_000)]);
    expect(stopped.clock).toEqual({ running: false, elapsedMs: 20_000, anchorAt: null });
    expect(clockReadingMs(stopped.clock, 99_000, RULES)).toBe(20_000);

    const again = computeMatchState(RULES, [start(0, 1_000), stop(20_000, 21_000), start(20_000, 50_000)]);
    expect(clockReadingMs(again.clock, 55_000, RULES)).toBe(25_000);
  });

  it("never reads past the time limit, even if nobody stops it", () => {
    const state = computeMatchState(RULES, [start(0, 0)]);
    expect(clockReadingMs(state.clock, 10 * 60_000, RULES)).toBe(120_000);
  });

  it("never runs backwards if the two clocks disagree", () => {
    const state = computeMatchState(RULES, [start(5_000, 10_000)]);
    expect(clockReadingMs(state.clock, 9_000, RULES)).toBe(5_000);
  });

  it("formats readings as minutes and seconds", () => {
    expect(formatClock(0)).toBe("0:00");
    expect(formatClock(65_400)).toBe("1:05");
    expect(formatClock(120_000)).toBe("2:00");
  });
});

describe("a second rule set: cap of 7 with the afterblow taken off", () => {
  it("takes 1 off the first hit for an afterblow, whatever the afterblow hit", () => {
    expect(computeMatchState(CAP_AND_DEDUCT, [afterblow("red", "upper", null)]).score).toEqual({ red: 2, blue: 0 });
    expect(computeMatchState(CAP_AND_DEDUCT, [afterblow("red", "other", null)]).score).toEqual({ red: 0, blue: 0 });
    // The same entry under the bundled rule set scores by priority instead.
    expect(computeMatchState(RULES, [afterblow("red", "head", "legs")]).score).toEqual({ red: 1, blue: 0 });
  });

  it("ends at the points cap, not on a lead", () => {
    const entries = [hit("red", "upper"), hit("blue", "upper"), hit("red", "upper")];
    expect(computeMatchState(CAP_AND_DEDUCT, entries).finish).toBeNull();
    const state = computeMatchState(CAP_AND_DEDUCT, [...entries, hit("red", "other")]);
    expect(state.score).toEqual({ red: 7, blue: 3 });
    expect(state.finish).toEqual({ reason: "cap", winner: "red" });
  });

  it("does not end on a 7 point lead rule it does not have, and has no time limit", () => {
    const state = computeMatchState(CAP_AND_DEDUCT, [start(0), hit("red", "upper"), stop(500_000)]);
    expect(state.timeUp).toBe(false);
    expect(state.finish).toBeNull();
  });

  it("adds the bonus for a bound action", () => {
    const state = computeMatchState(CAP_AND_DEDUCT, [hit("blue", "other", { modifiers: ["bound"] } as Partial<LogEntry>)]);
    expect(state.score).toEqual({ red: 0, blue: 2 });
  });

  it("scores doubles as nothing and ends the match as a double loss at the limit", () => {
    const two = [double(null, null), double(null, null)];
    expect(computeMatchState(CAP_AND_DEDUCT, two).finish).toBeNull();
    const state = computeMatchState(CAP_AND_DEDUCT, [...two, double(null, null)]);
    expect(state.score).toEqual({ red: 0, blue: 0 });
    expect(state.finish).toEqual({ reason: "doubleLimit", winner: "doubleLoss" });
  });

  it("takes a ring-out off the fighter, but not below zero", () => {
    expect(computeMatchState(CAP_AND_DEDUCT, [ringOut("red")]).score).toEqual({ red: 0, blue: 0 });
    expect(computeMatchState(CAP_AND_DEDUCT, [hit("red", "upper"), ringOut("red")]).score).toEqual({ red: 2, blue: 0 });
  });

  it("charges 1 point for every white card with no escalation", () => {
    const state = computeMatchState(CAP_AND_DEDUCT, [penalty("red", "white"), penalty("red", "white"), penalty("red", "white")]);
    expect(state.score).toEqual({ red: 0, blue: 3 });
  });

  it("keeps separate ladders for different kinds of card, and a black card loses the match", () => {
    const entries = [penalty("blue", "white"), penalty("blue", "safety"), penalty("blue", "safety")];
    const state = computeMatchState(CAP_AND_DEDUCT, entries);
    expect(state.score).toEqual({ red: 4, blue: 0 });
    expect(state.finish).toBeNull();
    const out = computeMatchState(CAP_AND_DEDUCT, [...entries, penalty("blue", "safety")]);
    expect(out.finish).toEqual({ reason: "disqualified", winner: "red", side: "blue" });
  });

  it("in overtime the leader wins on their next point", () => {
    const early = [hit("red", "upper", { clockMs: 20_000 })];
    // Before overtime, another point for the leader does not end it.
    expect(computeMatchState(CAP_AND_DEDUCT, [...early, hit("red", "other", { clockMs: 60_000 })]).finish).toBeNull();
    // In overtime, a point for the fighter behind does not end it.
    const behind = computeMatchState(CAP_AND_DEDUCT, [...early, hit("blue", "other", { clockMs: 95_000 })]);
    expect(behind.finish).toBeNull();
    expect(behind.phase).toBe("overtime");
    // In overtime, the leader's next point does.
    const state = computeMatchState(CAP_AND_DEDUCT, [...early, hit("red", "other", { clockMs: 95_000 })]);
    expect(state.finish).toEqual({ reason: "overtime", winner: "red" });
  });
});

describe("a third rule set: sudden death, both score on an afterblow", () => {
  it("scores both hits on an afterblow", () => {
    expect(computeMatchState(SUDDEN_DEATH, [afterblow("red", "deep", "shallow")]).score).toEqual({ red: 3, blue: 1 });
  });

  it("goes to sudden death when time runs out level, and the next point wins", () => {
    const level = [start(0), hit("red", "deep"), hit("blue", "deep"), stop(90_000)];
    const tied = computeMatchState(SUDDEN_DEATH, level);
    expect(tied.timeUp).toBe(true);
    expect(tied.finish).toBeNull();
    expect(tied.phase).toBe("suddenDeath");
    const state = computeMatchState(SUDDEN_DEATH, [...level, hit("blue", "shallow", { clockMs: 90_000 })]);
    expect(state.finish).toEqual({ reason: "suddenDeath", winner: "blue" });
  });

  it("ends on time, not sudden death, when someone is ahead at the bell", () => {
    const state = computeMatchState(SUDDEN_DEATH, [start(0), hit("red", "deep"), stop(90_000)]);
    expect(state.finish).toEqual({ reason: "time", winner: "red" });
  });

  it("lets a score go below zero when the rule set has no lowest score", () => {
    expect(computeMatchState(SUDDEN_DEATH, [penalty("red", "card")]).score).toEqual({ red: -1, blue: 0 });
  });

  it("ends at its own cap of 9", () => {
    const state = computeMatchState(SUDDEN_DEATH, [hit("red", "deep"), hit("red", "deep"), hit("red", "deep")]);
    expect(state.finish).toEqual({ reason: "cap", winner: "red" });
  });
});

describe("preview and wording", () => {
  it("previews what an entry would award without changing the list", () => {
    const entries = [hit("red", "head")];
    const candidate = hit("blue", "legs");
    const preview = previewEntry(RULES, entries, candidate as never);
    expect(preview.before.score).toEqual({ red: 3, blue: 0 });
    expect(preview.after.score).toEqual({ red: 3, blue: 1 });
    expect(preview.scored.award).toEqual({ red: 0, blue: 1 });
    expect(entries).toHaveLength(1);
  });

  it("words exchanges plainly", () => {
    const words = (entries: LogEntry[]) => {
      const state = computeMatchState(RULES, entries);
      return describeScored(RULES, state.log[state.log.length - 1]);
    };
    expect(words([hit("red", "head")])).toBe("Red: hit to the head, 3 points");
    expect(words([hit("blue", "torso-cut")])).toBe("Blue: cut to the torso, 1 point");
    expect(words([hit("blue", "disarm")])).toBe("Blue: clean disarm, 3 points");
    expect(words([afterblow("red", "head", "legs")])).toBe("Red: hit to the head. Afterblow by Blue: hit to the leg. 1 point to Red");
    expect(words([afterblow("red", "head", "neck")])).toBe("Red: hit to the head. Afterblow by Blue: hit to the neck. No points");
    expect(words([double("legs", "head")])).toBe("Double: Red hit to the leg, Blue hit to the head. 1 point to Blue");
    expect(words([noExchange()])).toBe("No exchange");
    expect(words([ringOut("blue")])).toBe("Blue stepped out of the ring. 1 point to Red");
    expect(words([penalty("red")])).toBe("Penalty against Red: warning");
    expect(words([penalty("red"), penalty("red")])).toBe("Penalty against Red: 1 point to Blue");
  });

  it("words the end of a match plainly", () => {
    expect(describeFinish(RULES, { reason: "lead", winner: "red" })).toBe("Red wins by a 7 point lead");
    expect(describeFinish(RULES, { reason: "time", winner: "draw" })).toBe("Time is up. The match is a draw");
    expect(describeFinish(RULES, { reason: "time", winner: "blue" }, { red: "A", blue: "B" })).toBe("Time is up. B (Blue) wins");
  });

  it("never uses a long dash in its wording", () => {
    const state = computeMatchState(RULES, [hit("red", "head"), afterblow("blue", "legs", "head"), double("head", "legs"), ringOut("red"), penalty("blue")]);
    // Built from character codes so that this file holds no long dash itself.
    const longDash = new RegExp(`[${String.fromCharCode(0x2014)}${String.fromCharCode(0x2013)}]`);
    for (const item of state.log) expect(describeScored(RULES, item)).not.toMatch(longDash);
  });
});

describe("checking an entry against a rule set", () => {
  it("accepts entries that use the rule set's own targets", () => {
    expect(checkEntryAgainstRules(RULES, hit("red", "head"))).toBeNull();
    expect(checkEntryAgainstRules(RULES, hit("red", "disarm"))).toBeNull();
    expect(checkEntryAgainstRules(RULES, afterblow("red", "head", "legs"))).toBeNull();
    expect(checkEntryAgainstRules(RULES, double("head", "legs"))).toBeNull();
    expect(checkEntryAgainstRules(RULES, penalty("red"))).toBeNull();
    expect(checkEntryAgainstRules(CAP_AND_DEDUCT, afterblow("red", "upper", null))).toBeNull();
    expect(checkEntryAgainstRules(CAP_AND_DEDUCT, double(null, null))).toBeNull();
  });

  it("refuses entries that use anything else", () => {
    expect(checkEntryAgainstRules(RULES, hit("red", "elbow"))).not.toBeNull();
    expect(checkEntryAgainstRules(RULES, afterblow("red", "head", null))).not.toBeNull();
    expect(checkEntryAgainstRules(RULES, afterblow("red", "disarm", "legs"))).not.toBeNull();
    expect(checkEntryAgainstRules(RULES, double("head", null))).not.toBeNull();
    expect(checkEntryAgainstRules(RULES, penalty("red", "white"))).not.toBeNull();
    expect(checkEntryAgainstRules(RULES, hit("red", "head", { modifiers: ["bound"] } as Partial<LogEntry>))).not.toBeNull();
  });
});

describe("when a match counts as started", () => {
  const call = (side: Side): LogEntry => ({ id: nextId(), kind: "call_start", side, clockMs: 0 });
  const hold = (kind: "hold_start" | "hold_end", at?: number): LogEntry => ({ id: nextId(), kind, clockMs: 30_000, at });
  const setClock = (fromMs: number, clockMs: number): LogEntry => ({ id: nextId(), kind: "clock_set", fromMs, clockMs });

  it("is not started again when the only entry is taken back before the clock ran", () => {
    const mistake = hit("red", "head", { clockMs: 0 });
    const state = computeMatchState(RULES, [mistake, undo(mistake)]);
    expect(state.started).toBe(false);
    expect(state.clockStarted).toBe(false);
    expect(state.score).toEqual({ red: 0, blue: 0 });
  });

  it("is not started again when every entry is taken back, so a final call can be made", () => {
    const first = hit("red", "head", { clockMs: 0 });
    const second = penalty("blue");
    const state = computeMatchState(RULES, [first, second, undo(second), undo(first), call("blue")]);
    expect(state.started).toBe(false);
    expect(state.call?.side).toBe("blue");
    expect(state.problems).toEqual([]);
  });

  it("stays started once the clock has run, even with everything taken back", () => {
    const mistake = hit("red", "head");
    const state = computeMatchState(RULES, [start(0), stop(5_000), mistake, undo(mistake)]);
    expect(state.started).toBe(true);
    expect(state.clockStarted).toBe(true);
  });

  it("stays started while one entry still counts", () => {
    const kept = hit("red", "head", { clockMs: 0 });
    const taken = hit("blue", "legs", { clockMs: 0 });
    expect(computeMatchState(RULES, [kept, taken, undo(taken)]).started).toBe(true);
  });

  it("counts a clock adjustment until it is taken back", () => {
    const adjusted = setClock(0, 30_000);
    expect(computeMatchState(RULES, [adjusted]).started).toBe(true);
    expect(computeMatchState(RULES, [adjusted, undo(adjusted)]).started).toBe(false);
    expect(computeMatchState(RULES, [adjusted]).clockStarted).toBe(false);
  });

  it("ends a final call when something is entered, and does not bring it back on undo", () => {
    const mistake = hit("red", "head", { clockMs: 0 });
    const state = computeMatchState(RULES, [call("red"), mistake, undo(mistake)]);
    expect(state.call).toBeNull();
    expect(state.started).toBe(false);
  });

  it("knows when a medical hold began, and forgets it when the hold ends", () => {
    const on = computeMatchState(RULES, [start(0, 1_000), hold("hold_start", 50_000)]);
    expect(on.onHold).toBe(true);
    expect(on.holdSince).toBe(50_000);
    const again = computeMatchState(RULES, [start(0, 1_000), hold("hold_start", 50_000), hold("hold_start", 60_000)]);
    expect(again.holdSince).toBe(50_000);
    const off = computeMatchState(RULES, [start(0, 1_000), hold("hold_start", 50_000), hold("hold_end", 80_000)]);
    expect(off.onHold).toBe(false);
    expect(off.holdSince).toBeNull();
  });
});

describe("a penalty at a chosen step", () => {
  const at = (side: Side, step: number): LogEntry => ({ id: nextId(), kind: "penalty", side, typeId: "penalty", step, clockMs: 10_000 });

  it("gives a later step straight away for a serious foul", () => {
    const state = computeMatchState(RULES, [at("red", 3)]);
    expect(state.score).toEqual({ red: 0, blue: 3 });
    expect(state.log[0].penalty).toMatchObject({ step: 3, label: "3 points" });
  });

  it("goes on from the highest step given", () => {
    const state = computeMatchState(RULES, [at("red", 2), penalty("red")]);
    expect(state.log[1].penalty).toMatchObject({ step: 3, points: 3 });
    expect(state.penalties.red.byType.penalty).toBe(3);
  });

  it("can give an earlier step without moving the ladder back", () => {
    const state = computeMatchState(RULES, [penalty("red"), penalty("red"), at("red", 1), penalty("red")]);
    expect(state.log[2].penalty).toMatchObject({ step: 1, label: "Warning" });
    expect(state.log[3].penalty).toMatchObject({ step: 3 });
  });

  it("refuses a step the ladder does not have", () => {
    expect(checkEntryAgainstRules(RULES, at("red", 3))).toBeNull();
    expect(checkEntryAgainstRules(RULES, at("red", 4))).not.toBeNull();
    expect(checkEntryAgainstRules(RULES, at("red", 0))).not.toBeNull();
  });
});

describe("the line that says a result was saved", () => {
  const names = { red: "Rowan Pike", blue: "Ines Varga" };
  it("names the winner and the score, winner first", () => {
    expect(resultSavedText({ winner: "blue", reason: "time" }, names, { red: 1, blue: 3 })).toBe("Result saved: Ines Varga won 3 to 1");
    expect(resultSavedText({ winner: "red", reason: "forfeit" }, names, { red: 0, blue: 0 })).toBe("Result saved: Rowan Pike won by forfeit");
  });
  it("says a draw and a double loss plainly", () => {
    expect(resultSavedText({ winner: "draw", reason: "time" }, names, { red: 2, blue: 2 })).toBe("Result saved: a draw, 2 to 2");
    expect(resultSavedText({ winner: "doubleLoss", reason: "doubleLimit" }, names, { red: 4, blue: 4 })).toBe("Result saved: both fighters lost, 4 to 4");
  });
});
