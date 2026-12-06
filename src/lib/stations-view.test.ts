// What the desk's Ring stations page says about a station.
import { describe, expect, it } from "vitest";
import { tidyStatus } from "./server/stations";
import { agoText, ringWords, settingsNow, settingsWords, touchscreenChoices } from "./stations-view";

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
