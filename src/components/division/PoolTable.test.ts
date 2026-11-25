import { describe, expect, it } from "vitest";
import { numberText } from "./PoolTable";

describe("pool table numbers (m8)", () => {
  it("writes a negative number with a real minus sign", () => {
    expect(numberText("-2")).toBe("−2");
    expect(numberText(-1.5)).toBe("−1.5");
    expect(numberText("3")).toBe("3");
    expect(numberText(null)).toBe("");
  });
});
