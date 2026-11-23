// Sudden death for a match that needs a winner: started by an entry in the
// record, decided by the first clean exchange, undoable, and with an
// optional doubles limit and time limit after which the referee decides.
import { describe, expect, it } from "vitest";
import { DEFAULT_RULESET as RULES, FIXED_AFTERBLOW_RULESET } from "./bundled";
import { describeFinish } from "./describe";
import { parseRuleSet, type RuleSet } from "./ruleset-schema";
import { checkEntryAgainstRules, clockReadingMs, computeMatchState, decideOutcome, suddenDeathProblem, type LogEntry, type Side } from "./score";

let counter = 0;
const nextId = () => `sd${++counter}`;
const start = (clockMs: number, at?: number): LogEntry => ({ id: nextId(), kind: "clock_start", clockMs, at });
const stop = (clockMs: number): LogEntry => ({ id: nextId(), kind: "clock_stop", clockMs });
const hit = (side: Side, categoryId: string, clockMs: number, afterblow?: object): LogEntry =>
  ({ id: nextId(), kind: "hit", side, categoryId, clockMs, ...(afterblow ? { afterblow } : {}) }) as LogEntry;
const double = (clockMs: number): LogEntry => ({ id: nextId(), kind: "double", higher: "equal", clockMs });
const suddenDeath = (clockMs: number): LogEntry => ({ id: nextId(), kind: "sudden_death_start", clockMs });
const undo = (target: LogEntry, clockMs: number): LogEntry => ({ id: nextId(), kind: "undo", undoesId: target.id, clockMs });
const penalty = (side: Side, clockMs: number): LogEntry => ({ id: nextId(), kind: "penalty", side, typeId: "penalty", clockMs });

// Level at 1 each when the 120 seconds run out.
const levelAtTime = (): LogEntry[] => [start(0), hit("red", "low", 10_000), hit("blue", "low", 20_000), stop(120_000)];
const BRACKET = { needsWinner: true, fromTheStart: false };

function withSuddenDeath(extra: Partial<RuleSet["suddenDeath"]>): RuleSet {
  const parsed = parseRuleSet({ ...RULES, suddenDeath: { ...RULES.suddenDeath, ...extra } });
  if (!parsed.ok) throw new Error(parsed.problems.join(" "));
  return parsed.ruleSet;
}

describe("the setting", () => {
  it("is sudden death in both bundled rule sets, with no doubles limit and no time limit", () => {
    for (const rules of [RULES, FIXED_AFTERBLOW_RULESET]) {
      expect(rules.suddenDeath).toEqual({ mode: "suddenDeath", doublesLimit: null, timeLimitSeconds: null });
    }
  });

  it("is off for a rule set file saved before it existed, which keeps the old behaviour", () => {
    const { suddenDeath: _removed, ...older } = RULES;
    void _removed;
    const parsed = parseRuleSet({ ...older, formatVersion: 2 });
    expect(parsed.ok && parsed.ruleSet.suddenDeath).toEqual({ mode: "none", doublesLimit: null, timeLimitSeconds: null });
  });

  it("is off for a rule set a scorekeeper device saved under an older version, which has no such setting at all", () => {
    const { suddenDeath: _removed, ...saved } = RULES;
    void _removed;
    const older = saved as RuleSet;
    const state = computeMatchState(older, levelAtTime());
    expect(state.finish).toEqual({ reason: "time", winner: "draw" });
    expect(suddenDeathProblem(older, state, BRACKET)).toMatch(/no sudden death/);
    expect(computeMatchState(older, [...levelAtTime(), double(121_000)]).doubles).toBe(1);
  });

  it("refuses sudden death with no time limit to run out", () => {
    const parsed = parseRuleSet({ ...RULES, end: { ...RULES.end, timeLimitSeconds: null } });
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.problems.join(" ")).toMatch(/needs a time limit/);
  });
});

describe("going to sudden death", () => {
  it("is offered only when time is up, the scores are level and the match needs a winner", () => {
    const level = computeMatchState(RULES, levelAtTime());
    expect(level.finish).toEqual({ reason: "time", winner: "draw" });
    expect(suddenDeathProblem(RULES, level, BRACKET)).toBeNull();
    expect(suddenDeathProblem(RULES, level, { needsWinner: false, fromTheStart: false })).toMatch(/may end level/);
    const early = computeMatchState(RULES, [start(0), stop(60_000)]);
    expect(suddenDeathProblem(RULES, early, BRACKET)).toMatch(/time has run out/);
    const ahead = computeMatchState(RULES, [...levelAtTime(), hit("red", "low", 120_000)]);
    expect(suddenDeathProblem(RULES, ahead, BRACKET)).toMatch(/not level/);
    const off = withSuddenDeath({ mode: "none" });
    expect(suddenDeathProblem(off, computeMatchState(off, levelAtTime()), BRACKET)).toMatch(/no sudden death/);
  });

  it("is offered from the start for a tie-break made a sudden death match", () => {
    expect(suddenDeathProblem(RULES, computeMatchState(RULES, []), { needsWinner: true, fromTheStart: true })).toBeNull();
  });

  it("takes away the time result, lifts the time limit and says sudden death", () => {
    const state = computeMatchState(RULES, [...levelAtTime(), suddenDeath(120_000)]);
    expect(state.finish).toBeNull();
    expect(state.phase).toBe("suddenDeath");
    expect(state.timeUp).toBe(false);
    expect(state.clockLimitMs).toBeNull();
    expect(state.suddenDeath).toMatchObject({ fromMs: 120_000, limitMs: null, doubles: 0, exhausted: null });
    expect(suddenDeathProblem(RULES, state, BRACKET)).toMatch(/already started/);
  });

  it("lets the clock run past the time limit, counting from where sudden death began", () => {
    const state = computeMatchState(RULES, [...levelAtTime(), suddenDeath(120_000), start(120_000, 1_000)]);
    expect(clockReadingMs(state.clock, 31_000, state.clockLimitMs)).toBe(150_000);
    // The ordinary limit still stops the clock outside sudden death.
    expect(clockReadingMs(state.clock, 31_000, RULES)).toBe(120_000);
  });
});

describe("in sudden death", () => {
  const into = () => [...levelAtTime(), suddenDeath(120_000), start(120_000)];

  it("the first clean hit wins, with its points", () => {
    const state = computeMatchState(RULES, [...into(), hit("blue", "high", 125_000)]);
    expect(state.finish).toEqual({ reason: "suddenDeath", winner: "blue" });
    expect(state.score).toEqual({ red: 1, blue: 4 });
    expect(describeFinish(RULES, state.finish!, { red: "Rowan Pike", blue: "Ines Carvalho" })).toBe("Ines Carvalho (Blue) wins in sudden death");
  });

  it("a double scores nothing and does not end it, even under a rule set that scores doubles", () => {
    const state = computeMatchState(RULES, [...into(), { ...double(125_000), higher: "red" } as LogEntry]);
    expect(state.finish).toBeNull();
    expect(state.score).toEqual({ red: 1, blue: 1 });
    expect(state.suddenDeath?.doubles).toBe(1);
    expect(state.doubles).toBe(1);
  });

  it("an afterblow exchange scores nothing and does not end it", () => {
    const state = computeMatchState(RULES, [...into(), hit("red", "high", 125_000, { higher: "red" })]);
    expect(state.finish).toBeNull();
    expect(state.score).toEqual({ red: 1, blue: 1 });
    expect(state.log[state.log.length - 1].award).toEqual({ red: 0, blue: 0 });
  });

  it("a disarm, which cannot be answered, is clean even if an afterblow was entered", () => {
    const state = computeMatchState(RULES, [...into(), hit("red", "disarm", 125_000, { higher: "blue" })]);
    expect(state.finish).toEqual({ reason: "suddenDeath", winner: "red" });
  });

  it("a penalty point decides it for the fighter it puts ahead", () => {
    const warned = computeMatchState(RULES, [...into(), penalty("red", 125_000)]);
    expect(warned.finish).toBeNull();
    const state = computeMatchState(RULES, [...into(), penalty("red", 125_000), penalty("red", 126_000)]);
    expect(state.finish).toEqual({ reason: "suddenDeath", winner: "blue" });
  });

  it("nothing after the deciding hit changes the winner", () => {
    const state = computeMatchState(RULES, [...into(), hit("blue", "low", 125_000), hit("red", "high", 126_000)]);
    expect(state.finish).toEqual({ reason: "suddenDeath", winner: "blue" });
    expect(state.score).toEqual({ red: 1, blue: 2 });
  });

  it("an undo of the deciding hit puts the match back in sudden death", () => {
    const deciding = hit("blue", "low", 125_000);
    const state = computeMatchState(RULES, [...into(), deciding, undo(deciding, 125_000)]);
    expect(state.finish).toBeNull();
    expect(state.phase).toBe("suddenDeath");
  });

  it("an undo of sudden death itself goes back to level at time", () => {
    const entries = [...levelAtTime(), suddenDeath(120_000)];
    const before = computeMatchState(RULES, entries);
    expect(before.undoableId).toBe(entries[entries.length - 1].id);
    const state = computeMatchState(RULES, [...entries, undo(entries[entries.length - 1], 120_000)]);
    expect(state.suddenDeath).toBeNull();
    expect(state.finish).toEqual({ reason: "time", winner: "draw" });
    expect(suddenDeathProblem(RULES, state, BRACKET)).toBeNull();
  });

  it("a second start is ignored and said so", () => {
    const state = computeMatchState(RULES, [...into(), suddenDeath(121_000)]);
    expect(state.suddenDeath?.fromMs).toBe(120_000);
    expect(state.problems.join(" ")).toMatch(/started twice/);
  });

  it("a tie-break fought as sudden death from the start counts its clock from zero", () => {
    const state = computeMatchState(RULES, [suddenDeath(0), start(0, 0)]);
    expect(state.phase).toBe("suddenDeath");
    expect(clockReadingMs(state.clock, 200_000, state.clockLimitMs)).toBe(200_000);
    expect(computeMatchState(RULES, [suddenDeath(0), start(0), hit("red", "low", 3_000)]).finish).toEqual({ reason: "suddenDeath", winner: "red" });
  });
});

describe("when sudden death runs its course", () => {
  it("stops at its doubles limit and leaves the referee to decide", () => {
    const rules = withSuddenDeath({ doublesLimit: 2 });
    const entries = [...levelAtTime(), suddenDeath(120_000), double(121_000), double(122_000)];
    const state = computeMatchState(rules, entries);
    expect(state.suddenDeath?.exhausted).toBe("doubles");
    expect(state.finish).toBeNull();
    // A hit after that does not decide it.
    expect(computeMatchState(rules, [...entries, hit("red", "high", 123_000)]).finish).toBeNull();
    const decision = { id: nextId(), kind: "result", ending: "refereeDecision", winner: "blue", clockMs: 122_000 } as LogEntry;
    expect(checkEntryAgainstRules(rules, decision)).toBeNull();
    const confirmed = computeMatchState(rules, [...entries, decision]);
    expect(confirmed.result).toEqual({ reason: "refereeDecision", winner: "blue" });
    expect(describeFinish(rules, confirmed.result!, { red: "Rowan Pike", blue: "Ines Carvalho" })).toBe(
      "Ines Carvalho (Blue) wins on the referee's decision after sudden death",
    );
  });

  it("stops when its own time runs out, and the clock stops there", () => {
    const rules = withSuddenDeath({ timeLimitSeconds: 30 });
    const going = computeMatchState(rules, [...levelAtTime(), suddenDeath(120_000), start(120_000, 0)]);
    expect(going.clockLimitMs).toBe(150_000);
    expect(clockReadingMs(going.clock, 60_000, going.clockLimitMs)).toBe(150_000);
    const state = computeMatchState(rules, [...levelAtTime(), suddenDeath(120_000), start(120_000), stop(150_000)]);
    expect(state.suddenDeath?.exhausted).toBe("time");
    expect(state.timeUp).toBe(true);
  });

  it("refuses a referee's decision that names no winner", () => {
    expect(checkEntryAgainstRules(RULES, { id: nextId(), kind: "result", ending: "refereeDecision", clockMs: 0 } as LogEntry)).toMatch(/which fighter/);
    expect(decideOutcome(RULES, { ending: "refereeDecision", winner: "red" }, { red: 1, blue: 1 }, null)).toEqual({ reason: "refereeDecision", winner: "red" });
  });
});
