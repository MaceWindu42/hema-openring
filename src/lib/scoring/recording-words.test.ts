import { describe, expect, it } from "vitest";
import { DEFAULT_RULESET, FIXED_AFTERBLOW_RULESET } from "./bundled";
import { recordingChoices, recordingWords, RECORDING_WORDS } from "./recording-words";
import { listRuleSetSettings } from "./ruleset-schema";

describe("the words for how much the scorekeeper records", () => {
  it("names each level in plain words, the same in the settings catalogue", () => {
    expect(RECORDING_WORDS.map((item) => [item.level, item.label])).toEqual([
      ["points", "Points only"],
      ["priority", "What the referee called"],
      ["detail", "Exactly where the hit landed"],
    ]);
    expect(recordingWords("points").explain).toBe("The scorekeeper taps who scored and how many points. Fastest.");
    expect(recordingWords("priority").explain).toContain("such as \"high\" or \"low\"");
    const setting = listRuleSetSettings().find((item) => item.key === "recording.level");
    expect(setting?.options?.map((option) => [option.value, option.label, option.description])).toEqual(
      RECORDING_WORDS.map((item) => [item.level, item.label, item.explain]),
    );
    for (const item of RECORDING_WORDS) expect(`${item.label} ${item.explain}`).not.toMatch(/[–—]/);
  });

  it("previews the scorekeeper's buttons from the priority targets rule set", () => {
    const [points, call, detail] = recordingChoices(DEFAULT_RULESET);
    expect(points.buttons).toEqual(["3 points", "1 point"]);
    expect(points.example).toBe("Red: 3 points");
    expect(call.buttons).toEqual(["High (3 points)", "Low (1 point)", "Disarm (3 points)"]);
    expect(call.example).toBe("Red: high priority, 3 points");
    expect(detail.buttons).toEqual(["Head", "Neck", "Shoulders", "Upper arms", "Chest (thrust)", "Hands"]);
    expect(detail.more).toBe(5);
    expect(detail.example).toBe("Red: hit to the head, 3 points");
    expect(detail.available).toBe(true);
  });

  it("previews the fixed afterblow rule set, and says when targets are missing", () => {
    const [, call, detail] = recordingChoices(FIXED_AFTERBLOW_RULESET);
    expect(call.buttons).toEqual(["Upper opening (3 points)", "Anywhere else (1 point)", "Disarm (3 points)"]);
    expect(detail.more).toBe(0);
    const none = recordingChoices({ ...FIXED_AFTERBLOW_RULESET, targets: [] });
    expect(none[2]).toMatchObject({ available: false, buttons: [], example: "" });
  });
});
