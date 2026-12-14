import { describe, expect, it } from "vitest";
import { CLOCK_TAP_GUARD_MS, clockTapCounts } from "./clock-tap";

describe("clockTapCounts", () => {
  it("counts the first tap", () => {
    expect(clockTapCounts(null, 1000)).toBe(true);
  });

  it("ignores a second tap of a quick double tap", () => {
    expect(clockTapCounts(1000, 1080)).toBe(false);
    expect(clockTapCounts(1000, 1000 + CLOCK_TAP_GUARD_MS - 1)).toBe(false);
  });

  it("counts a tap once the guard has passed", () => {
    expect(clockTapCounts(1000, 1000 + CLOCK_TAP_GUARD_MS)).toBe(true);
    expect(clockTapCounts(1000, 5000)).toBe(true);
  });

  it("counts a tap when the clock went backwards", () => {
    expect(clockTapCounts(5000, 1000)).toBe(true);
  });
});
