// The match clock: adjustments the referee asks for, what happens when time
// runs out, and the organiser reopening a confirmed result. Everything about
// time comes from the recorded entries, so replaying a record always gives
// the same clock and the same match state.
import { describe, expect, it } from "vitest";
import { DEFAULT_RULESET as RULES } from "./bundled";
import { checkEntryAgainstRules, clockReadingMs, computeMatchState, type LogEntry, type Side } from "./score";
import { SUDDEN_DEATH } from "./test-rulesets";

let counter = 0;
const id = () => `c${++counter}`;
const start = (clockMs: number, at?: number): LogEntry => ({ id: id(), kind: "clock_start", clockMs, at });
const stop = (clockMs: number, at?: number): LogEntry => ({ id: id(), kind: "clock_stop", clockMs, at });
const set = (fromMs: number, clockMs: number, at?: number): LogEntry => ({ id: id(), kind: "clock_set", fromMs, clockMs, at });
const hit = (side: Side, categoryId: string, clockMs: number): LogEntry => ({ id: id(), kind: "hit", side, categoryId, clockMs });
const undo = (target: LogEntry, clockMs = 0): LogEntry => ({ id: id(), kind: "undo", undoesId: target.id, clockMs });
const result = (clockMs = 0): LogEntry => ({ id: id(), kind: "result", clockMs });
const reopen = (clockMs = 0): LogEntry => ({ id: id(), kind: "reopen", clockMs });

describe("adjusting the clock", () => {
  it("sets the clock to an exact reading while it is stopped", () => {
    const state = computeMatchState(RULES, [start(0, 1_000), stop(50_000, 51_000), set(50_000, 42_000, 60_000)]);
    expect(state.clock).toEqual({ running: false, elapsedMs: 42_000, anchorAt: null });
    expect(state.clockSet).toMatchObject({ fromMs: 50_000, toMs: 42_000, at: 60_000 });
    expect(clockReadingMs(state.clock, 999_999, RULES)).toBe(42_000);
  });

  it("carries on from the new reading when the clock is started again", () => {
    const state = computeMatchState(RULES, [start(0, 1_000), stop(50_000, 51_000), set(50_000, 42_000, 60_000), start(42_000, 70_000)]);
    expect(clockReadingMs(state.clock, 75_000, RULES)).toBe(47_000);
  });

  it("is kept in the record with the reading before and after", () => {
    const adjustment = set(50_000, 42_000);
    const entries = [start(0), stop(50_000), adjustment];
    computeMatchState(RULES, entries);
    expect(entries[2]).toEqual(adjustment);
    expect(adjustment).toMatchObject({ kind: "clock_set", fromMs: 50_000, clockMs: 42_000 });
  });

  it("can be undone like the last exchange, which puts the clock back", () => {
    const adjustment = set(50_000, 42_000);
    const before = computeMatchState(RULES, [start(0), stop(50_000), adjustment]);
    expect(before.undoableId).toBe(adjustment.id);
    const after = computeMatchState(RULES, [start(0), stop(50_000), adjustment, undo(adjustment, 42_000)]);
    expect(after.clock.elapsedMs).toBe(50_000);
    expect(after.clockSet).toBeNull();
  });

  it("offers the exchange before it for undo once the adjustment has been undone", () => {
    const first = hit("red", "high", 10_000);
    const adjustment = set(50_000, 42_000);
    const state = computeMatchState(RULES, [start(0), first, stop(50_000), adjustment, undo(adjustment)]);
    expect(state.undoableId).toBe(first.id);
    expect(state.score).toEqual({ red: 3, blue: 0 });
  });

  it("can no longer be undone once the clock has been started from it", () => {
    const first = hit("red", "high", 10_000);
    const adjustment = set(50_000, 42_000);
    const state = computeMatchState(RULES, [start(0), first, stop(50_000), adjustment, start(42_000)]);
    expect(state.undoableId).toBe(first.id);
  });

  it("cannot be set past the time limit", () => {
    expect(checkEntryAgainstRules(RULES, set(0, 130_000))).toMatch(/past the time limit/);
    expect(checkEntryAgainstRules(RULES, set(0, 120_000))).toBeNull();
  });
});

describe("running out of time", () => {
  const atTheBell = [start(0, 1_000), hit("red", "low", 30_000), stop(120_000, 121_000)];

  it("says time is up and who is ahead, without making the match final", () => {
    const state = computeMatchState(RULES, atTheBell);
    expect(state.timeUp).toBe(true);
    expect(state.finish).toEqual({ reason: "time", winner: "red" });
    expect(state.confirmed).toBe(false);
    expect(state.result).toBeNull();
  });

  it("reopens the match when the clock is put back after time expired", () => {
    const state = computeMatchState(RULES, [...atTheBell, set(120_000, 108_000, 130_000)]);
    expect(state.timeUp).toBe(false);
    expect(state.finish).toBeNull();
    expect(state.clock.elapsedMs).toBe(108_000);
    expect(state.score).toEqual({ red: 1, blue: 0 });
  });

  it("lets the match carry on to the bell a second time", () => {
    const state = computeMatchState(RULES, [
      ...atTheBell,
      set(120_000, 108_000),
      start(108_000),
      hit("blue", "high", 115_000),
      stop(120_000),
    ]);
    expect(state.timeUp).toBe(true);
    expect(state.finish).toEqual({ reason: "time", winner: "blue" });
  });

  it("is over again if the adjustment is undone", () => {
    const adjustment = set(120_000, 108_000);
    const state = computeMatchState(RULES, [...atTheBell, adjustment, undo(adjustment, 108_000)]);
    expect(state.timeUp).toBe(true);
    expect(state.finish).toEqual({ reason: "time", winner: "red" });
  });

  it("forgets that the scores were level at the bell once the clock is put back", () => {
    // Sudden death rule set: level at the bell, clock put back, red scores
    // in normal time, then time runs out: an ordinary win on time.
    const state = computeMatchState(SUDDEN_DEATH, [
      start(0),
      stop(90_000),
      set(90_000, 80_000),
      start(80_000),
      { id: id(), kind: "hit", side: "red", categoryId: "shallow", clockMs: 85_000 },
      stop(90_000),
    ]);
    expect(state.finish).toEqual({ reason: "time", winner: "red" });
  });
});

describe("replaying the record", () => {
  const record: LogEntry[] = [
    start(0, 1_000_000),
    hit("red", "high", 12_000),
    stop(40_000, 1_040_000),
    set(40_000, 35_000, 1_050_000),
    start(35_000, 1_060_000),
    hit("blue", "low", 61_000),
    stop(120_000, 1_145_000),
    set(120_000, 115_000, 1_150_000),
    start(115_000, 1_160_000),
    stop(120_000, 1_165_000),
  ];

  it("gives the same clock and the same match state every time", () => {
    const first = computeMatchState(RULES, record);
    const again = computeMatchState(RULES, JSON.parse(JSON.stringify(record)));
    expect(again).toEqual(first);
    expect(first.clock).toEqual({ running: false, elapsedMs: 120_000, anchorAt: null });
    expect(first.timeUp).toBe(true);
  });

  it("does not depend on the time of day: only on the entries", () => {
    // The same record shifted by a year of wall-clock time.
    const shifted = record.map((entry) => ({ ...entry, at: entry.at === undefined ? undefined : entry.at + 31_536_000_000 }));
    const original = computeMatchState(RULES, record);
    const later = computeMatchState(RULES, shifted);
    expect(later.clock.elapsedMs).toBe(original.clock.elapsedMs);
    expect(later.timeUp).toBe(original.timeUp);
    expect(later.finish).toEqual(original.finish);
    expect(later.score).toEqual(original.score);
  });

  it("gives the same answer part way through as it did at the time", () => {
    const partWay = computeMatchState(RULES, record.slice(0, 7));
    expect(partWay.timeUp).toBe(true);
    expect(computeMatchState(RULES, record.slice(0, 8)).timeUp).toBe(false);
  });
});

describe("reopening a confirmed result", () => {
  const finished = [start(0), hit("red", "low", 30_000), stop(120_000), result(120_000)];

  it("is final for the scorekeeper once confirmed", () => {
    const state = computeMatchState(RULES, finished);
    expect(state.confirmed).toBe(true);
    expect(state.undoableId).toBeNull();
    expect(state.result).toEqual({ reason: "time", winner: "red" });
  });

  it("carries on from where it was when the organiser reopens it", () => {
    const state = computeMatchState(RULES, [...finished, reopen(120_000)]);
    expect(state.confirmed).toBe(false);
    expect(state.result).toBeNull();
    expect(state.score).toEqual({ red: 1, blue: 0 });
    expect(state.timeUp).toBe(true);
  });

  it("can then have the clock put back, more exchanges, and a new result", () => {
    const state = computeMatchState(RULES, [
      ...finished,
      reopen(120_000),
      set(120_000, 110_000),
      start(110_000),
      hit("blue", "high", 118_000),
      stop(120_000),
      result(120_000),
    ]);
    expect(state.confirmed).toBe(true);
    expect(state.score).toEqual({ red: 1, blue: 3 });
    expect(state.result).toEqual({ reason: "time", winner: "blue" });
  });

  it("ignores a reopen when there is no confirmed result", () => {
    const state = computeMatchState(RULES, [start(0), reopen(0), hit("red", "high", 5_000)]);
    expect(state.score).toEqual({ red: 3, blue: 0 });
    expect(state.confirmed).toBe(false);
  });
});
