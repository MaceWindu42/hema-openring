// How a match can end other than by simply running its course: a fighter not
// appearing, a fighter who cannot continue, a disqualification. Also the
// medical hold that can lead to one of those.
import { describe, expect, it } from "vitest";
import { DEFAULT_RULESET } from "./bundled";
import { describeFinish } from "./describe";
import { parseRuleSet, type RuleSet } from "./ruleset-schema";
import { checkEntryAgainstRules, computeMatchState, decideOutcome, type LogEntry, type ResultEntry, type Side } from "./score";

let counter = 0;
const id = () => `x${++counter}`;
const hit = (side: Side, scoreId: string): LogEntry => ({ id: id(), kind: "hit", side, targetId: scoreId, clockMs: 20_000 });
const result = (extra: Partial<ResultEntry> = {}): LogEntry => ({ id: id(), kind: "result", clockMs: 30_000, ...extra });
const start = (clockMs: number, at?: number): LogEntry => ({ id: id(), kind: "clock_start", clockMs, at });
const hold = (kind: "hold_start" | "hold_end", clockMs: number): LogEntry => ({ id: id(), kind, clockMs });

function withInjuryRule(winner: RuleSet["injury"]["winner"]): RuleSet {
  const parsed = parseRuleSet({ ...JSON.parse(JSON.stringify(DEFAULT_RULESET)), injury: { winner } });
  if (!parsed.ok) throw new Error(parsed.problems.join(" "));
  return parsed.ruleSet;
}

const REFEREE = withInjuryRule("refereeChooses");
const CAN_CONTINUE = withInjuryRule("fighterWhoCanContinue");
const SCORE_STANDS = withInjuryRule("scoreAsItStood");

describe("a match that ran its course", () => {
  it("is won as the rule set decides: on a lead", () => {
    const state = computeMatchState(REFEREE, [hit("red", "head"), hit("red", "head"), hit("red", "legs"), result()]);
    expect(state.result).toEqual({ reason: "lead", winner: "red" });
  });

  it("is won as the rule set decides: on time", () => {
    const state = computeMatchState(REFEREE, [start(0), hit("blue", "legs"), { id: id(), kind: "clock_stop", clockMs: 120_000 }, result()]);
    expect(state.result).toEqual({ reason: "time", winner: "blue" });
  });

  it("treats an ending of 'rules' the same as no ending given", () => {
    const entries = [hit("red", "head"), hit("red", "head"), hit("red", "legs")];
    expect(computeMatchState(REFEREE, [...entries, result({ ending: "rules" })]).result).toEqual(
      computeMatchState(REFEREE, [...entries, result()]).result,
    );
  });
});

describe("forfeit: a fighter did not appear", () => {
  it("gives the win to the opponent", () => {
    expect(computeMatchState(REFEREE, [result({ ending: "forfeit", side: "red" })]).result).toEqual({
      reason: "forfeit",
      winner: "blue",
      side: "red",
    });
    expect(computeMatchState(REFEREE, [result({ ending: "forfeit", side: "blue" })]).result).toEqual({
      reason: "forfeit",
      winner: "red",
      side: "blue",
    });
  });

  it("leaves the score at nil nil and the match not started", () => {
    const state = computeMatchState(REFEREE, [result({ ending: "forfeit", side: "red" })]);
    expect(state.score).toEqual({ red: 0, blue: 0 });
    expect(state.started).toBe(false);
    expect(state.confirmed).toBe(true);
  });

  it("goes to the opponent whatever the score was", () => {
    const state = computeMatchState(REFEREE, [hit("red", "head"), result({ ending: "forfeit", side: "red" })]);
    expect(state.result?.winner).toBe("blue");
  });
});

describe("disqualification", () => {
  it("gives the win to the opponent when the referee disqualifies a fighter", () => {
    const state = computeMatchState(REFEREE, [hit("blue", "head"), result({ ending: "disqualified", side: "blue" })]);
    expect(state.result).toEqual({ reason: "disqualified", winner: "red", side: "blue" });
  });
});

describe("a fighter could not continue", () => {
  const blueAhead = [hit("blue", "head"), hit("red", "legs")];

  it("referee decides: uses the winner the referee gave", () => {
    for (const winner of ["red", "blue", "draw"] as const) {
      const state = computeMatchState(REFEREE, [...blueAhead, result({ ending: "couldNotContinue", side: "blue", winner })]);
      expect(state.result).toEqual({ reason: "couldNotContinue", winner, side: "blue" });
    }
  });

  it("the fighter who can continue: the other fighter wins, whatever the score", () => {
    const state = computeMatchState(CAN_CONTINUE, [...blueAhead, result({ ending: "couldNotContinue", side: "blue" })]);
    expect(state.result).toEqual({ reason: "couldNotContinue", winner: "red", side: "blue" });
    // A choice sent by mistake does not override the rule set.
    const ignored = computeMatchState(CAN_CONTINUE, [...blueAhead, result({ ending: "couldNotContinue", side: "blue", winner: "blue" })]);
    expect(ignored.result?.winner).toBe("red");
  });

  it("the score as it stood: whoever was ahead wins", () => {
    const state = computeMatchState(SCORE_STANDS, [...blueAhead, result({ ending: "couldNotContinue", side: "blue" })]);
    expect(state.result).toEqual({ reason: "couldNotContinue", winner: "blue", side: "blue" });
  });

  it("the score as it stood: level scores are a draw", () => {
    const state = computeMatchState(SCORE_STANDS, [hit("red", "legs"), hit("blue", "legs"), result({ ending: "couldNotContinue", side: "red" })]);
    expect(state.result).toEqual({ reason: "couldNotContinue", winner: "draw", side: "red" });
  });

  it("can be worked out without a full match record", () => {
    expect(decideOutcome(CAN_CONTINUE, { ending: "couldNotContinue", side: "red" }, { red: 5, blue: 0 }, null)).toEqual({
      reason: "couldNotContinue",
      winner: "blue",
      side: "red",
    });
  });
});

describe("checking a result before it is stored", () => {
  it("needs to know which fighter a forfeit or an injury stop applies to", () => {
    expect(checkEntryAgainstRules(REFEREE, result({ ending: "forfeit" }))).not.toBeNull();
    expect(checkEntryAgainstRules(REFEREE, result({ ending: "forfeit", side: "red" }))).toBeNull();
    expect(checkEntryAgainstRules(REFEREE, result())).toBeNull();
  });

  it("needs the referee's decision when the rule set says the referee decides", () => {
    expect(checkEntryAgainstRules(REFEREE, result({ ending: "couldNotContinue", side: "red" }))).not.toBeNull();
    expect(checkEntryAgainstRules(REFEREE, result({ ending: "couldNotContinue", side: "red", winner: "draw" }))).toBeNull();
    expect(checkEntryAgainstRules(CAN_CONTINUE, result({ ending: "couldNotContinue", side: "red" }))).toBeNull();
  });
});

describe("medical hold", () => {
  it("stops the clock and marks the match as on hold", () => {
    const state = computeMatchState(REFEREE, [start(0, 1_000), hold("hold_start", 42_000)]);
    expect(state.onHold).toBe(true);
    expect(state.clock).toEqual({ running: false, elapsedMs: 42_000, anchorAt: null });
  });

  it("ends the hold without starting the clock again", () => {
    const state = computeMatchState(REFEREE, [start(0, 1_000), hold("hold_start", 42_000), hold("hold_end", 42_000)]);
    expect(state.onHold).toBe(false);
    expect(state.clock.running).toBe(false);
    const resumed = computeMatchState(REFEREE, [start(0, 1_000), hold("hold_start", 42_000), hold("hold_end", 42_000), start(42_000, 90_000)]);
    expect(resumed.clock).toEqual({ running: true, elapsedMs: 42_000, anchorAt: 90_000 });
  });

  it("is over once the result is confirmed", () => {
    const state = computeMatchState(REFEREE, [hold("hold_start", 10_000), result({ ending: "couldNotContinue", side: "red", winner: "blue" })]);
    expect(state.onHold).toBe(false);
    expect(state.result?.reason).toBe("couldNotContinue");
  });
});

describe("how the endings are worded", () => {
  const names = { red: "Aldous Venn", blue: "Marit Solberg" };

  it("says won by forfeit", () => {
    expect(describeFinish(REFEREE, { reason: "forfeit", winner: "blue", side: "red" }, names)).toBe("Marit Solberg (Blue) won by forfeit");
  });

  it("says the match ended because a fighter could not continue, and who won", () => {
    expect(describeFinish(REFEREE, { reason: "couldNotContinue", winner: "blue", side: "red" }, names)).toBe(
      "Match ended: Aldous Venn (Red) could not continue. Marit Solberg (Blue) wins",
    );
    expect(describeFinish(REFEREE, { reason: "couldNotContinue", winner: "draw", side: "red" })).toBe(
      "Match ended: Red could not continue. The match is a draw",
    );
  });

  it("says who was disqualified", () => {
    expect(describeFinish(REFEREE, { reason: "disqualified", winner: "red", side: "blue" })).toBe("Red wins. Blue was disqualified");
  });
});
