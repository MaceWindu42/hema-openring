import { describe, expect, it } from "vitest";
import { MATCH_STATE_TONE, matchStateOf } from "./match-state-tone";

describe("match state tones", () => {
  it("gives a medical hold the info colour and sudden death the accent", () => {
    expect(MATCH_STATE_TONE.medicalHold).toBe("info");
    expect(MATCH_STATE_TONE.gearCheck).toBe("info");
    expect(MATCH_STATE_TONE.suddenDeath).toBe("accent");
    expect(MATCH_STATE_TONE.finalCall).toBe("accent");
    expect(MATCH_STATE_TONE.notConnected).toBe("warn");
  });

  it("picks the most important state of a match", () => {
    expect(matchStateOf({ onHold: true, phase: "suddenDeath" })).toBe("medicalHold");
    expect(matchStateOf({ finishText: "Red wins", phase: "suddenDeath" })).toBe("toConfirm");
    expect(matchStateOf({ phase: "suddenDeath" })).toBe("suddenDeath");
    expect(matchStateOf({ phase: "regular", timeUp: true })).toBe("timeUp");
    expect(matchStateOf({ phase: "regular" })).toBeNull();
  });
});
