import { describe, expect, it } from "vitest";
import { tidyTime } from "./time-text";

describe("a time typed by hand (M18, m32)", () => {
  it("becomes a 24-hour HH:MM", () => {
    expect(tidyTime("930")).toBe("09:30");
    expect(tidyTime("9:30")).toBe("09:30");
    expect(tidyTime("9.30")).toBe("09:30");
    expect(tidyTime("0930")).toBe("09:30");
    expect(tidyTime("14")).toBe("14:00");
    expect(tidyTime(" 23:59 ")).toBe("23:59");
  });

  it("leaves an empty field empty and anything else as typed", () => {
    expect(tidyTime("")).toBe("");
    expect(tidyTime("25:00")).toBe("25:00");
    expect(tidyTime("noon")).toBe("noon");
  });
});
