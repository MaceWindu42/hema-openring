// The final call for a fighter who is not at the ring, as the scoring
// function sees it. The call is part of the match record, so every screen
// works out the same state from the same list, and it survives a reload.
import { describe, expect, it } from "vitest";
import { DEFAULT_RULESET } from "./bundled";
import type { RuleSet } from "./ruleset-schema";
import { callEndsAt, computeMatchState, isCallEntry, type LogEntry } from "./score";

const rules = DEFAULT_RULESET;
const noSetTime: RuleSet = { ...DEFAULT_RULESET, noShow: { callSeconds: null } };

let counter = 0;
const entry = (kind: string, extra: object = {}): LogEntry => ({ id: `call-test-${++counter}`, kind, clockMs: 0, ...extra }) as LogEntry;

describe("the final call", () => {
  it("is not under way in a match nobody has touched", () => {
    expect(computeMatchState(rules, []).call).toBeNull();
  });

  it("starts for the fighter named, without starting the match", () => {
    const state = computeMatchState(rules, [entry("call_start", { side: "blue", at: 50_000 })]);
    expect(state.call).toMatchObject({ side: "blue", at: 50_000 });
    // The match has not started: nobody is "in a live match" because of a call.
    expect(state.started).toBe(false);
    expect(state.clock).toEqual({ running: false, elapsedMs: 0, anchorAt: null });
    expect(state.score).toEqual({ red: 0, blue: 0 });
    expect(state.undoableId).toBeNull();
    expect(state.problems).toEqual([]);
  });

  it("runs for the length the rule set gives", () => {
    const state = computeMatchState(rules, [entry("call_start", { side: "red", at: 50_000 })]);
    expect(rules.noShow.callSeconds).toBe(60);
    expect(callEndsAt(rules, state.call!)).toBe(110_000);
  });

  it("has no end when the rule set gives no set time", () => {
    const state = computeMatchState(noSetTime, [entry("call_start", { side: "red", at: 50_000 })]);
    expect(state.call).not.toBeNull();
    expect(callEndsAt(noSetTime, state.call!)).toBeNull();
  });

  it("is cancelled when the fighter arrives", () => {
    const state = computeMatchState(rules, [entry("call_start", { side: "red", at: 1 }), entry("call_end", { at: 2 })]);
    expect(state.call).toBeNull();
    expect(state.started).toBe(false);
  });

  it("can be made again after it was cancelled, and the later call is the one that counts", () => {
    const state = computeMatchState(rules, [
      entry("call_start", { side: "red", at: 1_000 }),
      entry("call_end", { at: 2_000 }),
      entry("call_start", { side: "blue", at: 9_000 }),
    ]);
    expect(state.call).toMatchObject({ side: "blue", at: 9_000 });
  });

  it("ends by itself when the match starts", () => {
    const state = computeMatchState(rules, [entry("call_start", { side: "red", at: 1_000 }), entry("clock_start", { at: 5_000 })]);
    expect(state.call).toBeNull();
    expect(state.started).toBe(true);
  });

  it("is never a result: running out leaves the match undecided until the scorekeeper confirms", () => {
    // However long ago the call was made, nothing here ends the match.
    const state = computeMatchState(rules, [entry("call_start", { side: "red", at: 0 })]);
    expect(state.confirmed).toBe(false);
    expect(state.finish).toBeNull();
    expect(state.result).toBeNull();
  });

  it("becomes a forfeit only when the scorekeeper confirms one", () => {
    const state = computeMatchState(rules, [entry("call_start", { side: "red", at: 0 }), entry("result", { ending: "forfeit", side: "red" })]);
    expect(state.confirmed).toBe(true);
    expect(state.result).toEqual({ reason: "forfeit", winner: "blue", side: "red" });
    expect(state.call).toBeNull();
    expect(state.started).toBe(false);
  });

  it("is ignored, with a note, if it is made after the match has started", () => {
    const state = computeMatchState(rules, [entry("clock_start", { at: 1 }), entry("call_start", { side: "red", at: 2 })]);
    expect(state.call).toBeNull();
    expect(state.problems).toHaveLength(1);
  });

  it("gives the same answer every time the same record is replayed, as after a page reload", () => {
    const record = [entry("call_start", { side: "blue", at: 77_000 })];
    const saved = JSON.parse(JSON.stringify(record)) as LogEntry[];
    expect(computeMatchState(rules, saved).call).toEqual(computeMatchState(rules, record).call);
  });

  it("knows a call entry from any other", () => {
    expect(isCallEntry({ kind: "call_start" })).toBe(true);
    expect(isCallEntry({ kind: "call_end" })).toBe(true);
    expect(isCallEntry({ kind: "clock_start" })).toBe(false);
  });
});
