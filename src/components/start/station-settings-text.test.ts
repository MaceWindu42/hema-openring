import { describe, expect, it } from "vitest";
import { ApiError, NO_ANSWER } from "@/lib/client/api";
import { OPEN_SETTINGS_OFFLINE, openSettingsProblem } from "./station-settings-text";

describe("openSettingsProblem", () => {
  it("points at the station's own corner button when the server did not answer", () => {
    expect(openSettingsProblem(new ApiError(NO_ANSWER, 0, true))).toBe(OPEN_SETTINGS_OFFLINE);
    expect(OPEN_SETTINGS_OFFLINE).toContain("top right corner");
  });

  it("passes on what the server said when it did answer", () => {
    expect(openSettingsProblem(new ApiError("Only a ring station can ask for this.", 403, false))).toBe("Only a ring station can ask for this.");
  });

  it("says something plain for anything else", () => {
    expect(openSettingsProblem(new Error("boom"))).toBe("That did not work. Try again.");
  });
});
