// The plain parts of the agreement that need a test of their own: a
// waiting match's rough time, which is sent again only when it moves by
// five minutes or more and is never later than the plan.
import { describe, expect, it } from "vitest";
import { ESTIMATE_STEP_MS, steadyEstimate } from "./contract";

const MIN = 60_000;
const T = Date.UTC(2026, 11, 5, 10, 0, 0);

describe("a rough time sent to the website", () => {
  it("is rounded down to five minutes the first time", () => {
    expect(ESTIMATE_STEP_MS).toBe(5 * MIN);
    expect(steadyEstimate(T + 4 * MIN + 59_000, null)).toBe(T);
    expect(steadyEstimate(T + 5 * MIN, null)).toBe(T + 5 * MIN);
  });

  it("stays as it was while the plan drifts later by less than ten minutes", () => {
    expect(steadyEstimate(T + 5 * MIN + 10_000, T)).toBe(T);
    expect(steadyEstimate(T + 9 * MIN + 59_000, T)).toBe(T);
    expect(steadyEstimate(T + 10 * MIN, T)).toBe(T + 10 * MIN);
  });

  it("moves at once, and by five minutes or more, when the plan is earlier than what was sent", () => {
    expect(steadyEstimate(T - 1_000, T)).toBe(T - 5 * MIN);
    expect(steadyEstimate(T - 12 * MIN, T)).toBe(T - 15 * MIN);
  });
});
