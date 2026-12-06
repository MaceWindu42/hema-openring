// What the desk's Ring stations page says about a station.
import { describe, expect, it } from "vitest";
import { tidyStatus } from "./server/stations";
import type { DeskStation } from "./server/stations";
import { agoText, otherWords, restartWords, ringWords, settingsNow, settingsWords, touchscreenChoices, updateAllCount, updateWords } from "./stations-view";

describe("the Ring stations page's words", () => {
  it("says how long ago, in plain words", () => {
    const now = 1_000_000_000;
    expect(agoText(now - 3_000, now)).toBe("just now");
    expect(agoText(now - 25_000, now)).toBe("25 seconds ago");
    expect(agoText(now - 60_000, now)).toBe("a minute ago");
    expect(agoText(now - 5 * 60_000, now)).toBe("5 minutes ago");
    expect(agoText(now - 3 * 3600_000, now)).toBe("3 hours ago");
    expect(agoText(now - 3 * 86400_000, now)).toBe("3 days ago");
  });

  it("names the station's ring from its screen", () => {
    expect(ringWords({ connected: true, screen: { label: "Screen 1", role: "ring", rings: [2] } })).toBe("Ring 2");
    expect(ringWords({ connected: true, screen: { label: "Screen 1", role: "ring", rings: [1, 3] } })).toBe("Rings 1 and 3");
    expect(ringWords({ connected: true, screen: { label: "Screen 1", role: "overview", rings: [] } })).toBe("Overview screen");
    expect(ringWords({ connected: true, screen: { label: "Screen 1", role: "none", rings: [] } })).toBe("Has not chosen a ring yet");
    expect(ringWords({ connected: true, screen: null })).toMatch(/not entered this event's code/);
    expect(ringWords({ connected: false, screen: null })).toMatch(/not connected/);
  });

  it("fills in openring.txt's defaults for what a station did not say", () => {
    const status = tidyStatus({ screens: ["DSI-1", "HDMI-A-1"], settings: { screen: "rpi-touch-7", touchscreen_rotation: "normal" } });
    expect(settingsNow(status)).toMatchObject({ screen: "rpi-touch-7", screenConnector: "1", touchscreen: "auto", rotation: "normal", tv: "on" });
    expect(settingsWords(status).map((item) => item.value)).toContain("Original Raspberry Pi 7 inch, or a copy");
    expect(touchscreenChoices(status, "auto").map((item) => item.value)).toEqual(["auto", "DSI-1", "HDMI-A-1", "none"]);
    // A screen named in openring.txt but not plugged in now is still offered.
    expect(touchscreenChoices(status, "HDMI-A-2").map((item) => item.value)).toEqual(["auto", "DSI-1", "HDMI-A-1", "HDMI-A-2", "none"]);
  });
});

type UpdateFields = Pick<DeskStation, "version" | "connected" | "can" | "update" | "updateAsked">;
const able = (extra: Partial<UpdateFields> = {}): UpdateFields => ({ version: "0.4.0", connected: true, can: ["update-now", "restart", "diagnostics"], update: null, updateAsked: null, ...extra });

describe("a station's update, in plain words", () => {
  it("up to date, newer, or nothing to update to", () => {
    expect(updateWords(able({ version: "0.4.1" }), "0.4.1")).toMatchObject({ label: "Up to date", tone: "good", canUpdateNow: false });
    expect(updateWords(able({ version: "0.4.2" }), "0.4.1")).toMatchObject({ label: "Newer than the server's", canUpdateNow: false });
    expect(updateWords(able(), null)).toMatchObject({ label: "No update here", canUpdateNow: false });
    // A test version comes before its release.
    expect(updateWords(able({ version: "0.4.1-test.3" }), "0.4.1")).toMatchObject({ label: "Behind", canUpdateNow: true });
  });

  it("behind: updating, waiting for its match, asked, failed with the reason", () => {
    expect(updateWords(able(), "0.4.1")).toMatchObject({ label: "Behind", canUpdateNow: true, text: expect.stringContaining("within a minute or two") });
    expect(updateWords(able({ update: { state: "updating", version: "0.4.1", text: "" } }), "0.4.1")).toMatchObject({ label: "Updating", canUpdateNow: false });
    expect(updateWords(able({ update: { state: "waiting", version: "0.4.1", text: "" } }), "0.4.1")).toMatchObject({
      label: "Waiting for its match to end",
      text: "A match is running on its ring. It updates to 0.4.1 as soon as the match ends.",
    });
    expect(updateWords(able({ updateAsked: { at: 1, collected: false } }), "0.4.1")).toMatchObject({ label: "Update asked", canUpdateNow: false });
    const failed = updateWords(able({ update: { state: "failed", version: "0.4.1", text: "The station could not fetch it from the server whole." } }), "0.4.1");
    expect(failed).toMatchObject({ label: "Update failed", canUpdateNow: true, tone: "warn" });
    expect(failed.text).toBe("The update to 0.4.1 did not work: The station could not fetch it from the server whole. It tries again by itself later; Update now tries again sooner.");
  });

  it("a station that does not poll for requests, or is not connected, is told to restart or waits", () => {
    expect(updateWords(able({ can: [] }), "0.4.1")).toMatchObject({ canUpdateNow: false, text: expect.stringContaining("restart it (switch it off and on)") });
    expect(updateWords(able({ connected: false }), "0.4.1")).toMatchObject({ canUpdateNow: false, text: expect.stringContaining("when it is connected again") });
  });

  it("Update all stations counts the stations behind, and those it can ask", () => {
    const list = [able(), able({ version: "0.4.1" }), able({ can: [] }), able({ connected: false })];
    expect(updateAllCount(list, "0.4.1")).toEqual({ behind: 3, askable: 1 });
    expect(updateAllCount(list, null)).toEqual({ behind: 0, askable: 0 });
  });

  it("a restart, step by step", () => {
    const now = 1_000_000_000;
    expect(restartWords(null, now)).toBeNull();
    expect(restartWords({ at: now, collected: false, restartedAt: null }, now)).toMatch(/within 5 seconds/);
    expect(restartWords({ at: now, collected: true, restartedAt: null }, now)).toMatch(/about a minute/);
    expect(restartWords({ at: now - 90_000, collected: true, restartedAt: now - 30_000 }, now)).toBe("Restarted 30 seconds ago.");
  });

  it("a station from before 0.4.0, and a ring screen that is not a station", () => {
    const old = { kind: "old" as const, key: "k", name: "ring1", address: "10.0.0.30", version: "0.3.0", seenAt: 0, connected: true, screen: null };
    expect(otherWords(old, "0.4.0")).toBe(
      "This station runs 0.3.0, which cannot be managed from here. Restart it (switch it off and on) when no match is running on its ring, and it updates itself; then its settings appear here.",
    );
    expect(otherWords(old, null)).toMatch(/update the server first/);
    expect(otherWords({ ...old, kind: "screen", version: "" }, "0.4.0")).toMatch(/laptop or tablet browser/);
  });
});
