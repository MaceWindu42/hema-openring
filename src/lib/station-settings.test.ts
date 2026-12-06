// The rules a ring station's settings follow, the same as openring.txt's.
import { describe, expect, it } from "vitest";
import {
  SCREEN_MODELS,
  SETTING_HELP,
  SettingProblem,
  checkStationChange,
  checkWifiName,
  checkWifiPassword,
  describeChange,
  normaliseServerAddress,
  stationLines,
  withoutPassword,
} from "./station-settings";

describe("the server address", () => {
  it("is tidied the way the station tidies it", () => {
    expect(normaliseServerAddress("192.168.1.10")).toBe("http://192.168.1.10:3400");
    expect(normaliseServerAddress(" 192.168.1.10:3400 ")).toBe("http://192.168.1.10:3400");
    expect(normaliseServerAddress("http://192.168.1.10:3400/start")).toBe("http://192.168.1.10:3400");
    expect(normaliseServerAddress("HTTP://OpenRing.local")).toBe("http://openring.local:3400");
    expect(normaliseServerAddress("https://scores.example.org")).toBe("https://scores.example.org");
    expect(normaliseServerAddress("[fd00::5]:3400")).toBe("http://[fd00::5]:3400");
  });

  it("refuses what is not an address, with a reason", () => {
    for (const bad of ["", "192.168.10", "300.1.1.1", "192.168.1.10:99999", "ftp://192.168.1.10", "http://a b", "192.168.1.10;reboot", "http://user@192.168.1.10", '"><script>', "-bad-.local"]) {
      expect(() => normaliseServerAddress(bad), bad).toThrow(SettingProblem);
    }
  });
});

describe("Wi-Fi", () => {
  it("takes a name as phones list it, and refuses what openring.txt cannot hold", () => {
    expect(checkWifiName("Hall network 5G")).toBe("Hall network 5G");
    expect(checkWifiName("Café = \"club\"")).toBe("Café = \"club\"");
    expect(() => checkWifiName("")).toThrow(SettingProblem);
    expect(() => checkWifiName(" leading")).toThrow(/space/);
    expect(() => checkWifiName("two\nlines")).toThrow(SettingProblem);
    expect(() => checkWifiName("x".repeat(33))).toThrow(/32/);
    // 32 bytes, not 32 letters: an accented letter takes two.
    expect(() => checkWifiName("é".repeat(17))).toThrow(/32/);
  });

  it("takes a WPA password of 8 to 63 ordinary characters", () => {
    expect(checkWifiPassword("longsword-2026!")).toBe("longsword-2026!");
    expect(() => checkWifiPassword("short")).toThrow(/8 to 63/);
    expect(() => checkWifiPassword("x".repeat(64))).toThrow(/8 to 63/);
    expect(() => checkWifiPassword("pässword1")).toThrow(SettingProblem);
    expect(() => checkWifiPassword("password\n1")).toThrow(SettingProblem);
    expect(() => checkWifiPassword(" password1")).toThrow(/space/);
  });
});

describe("a change", () => {
  it("is checked and tidied, setting by setting", () => {
    expect(
      checkStationChange({
        wifi: { name: "Hall", password: "a good password", country: "gb" },
        server: "192.168.1.10",
        screen: "rpi-touch-7",
        screenConnector: "0",
        touchscreen: "DSI-1",
        rotation: "normal",
        tv: "off",
        hostname: "ring3",
      }),
    ).toEqual({
      wifi: { name: "Hall", password: "a good password", country: "GB" },
      server: "http://192.168.1.10:3400",
      screen: "rpi-touch-7",
      screenConnector: "0",
      touchscreen: "DSI-1",
      rotation: "normal",
      tv: "off",
      hostname: "ring3",
    });
  });

  it("refuses anything outside the list", () => {
    expect(() => checkStationChange({})).toThrow(/Nothing/);
    expect(() => checkStationChange({ screen: "hdmi-only" as never })).toThrow(SettingProblem);
    expect(() => checkStationChange({ screenConnector: "2" as never })).toThrow(SettingProblem);
    expect(() => checkStationChange({ rotation: "sideways" as never })).toThrow(SettingProblem);
    expect(() => checkStationChange({ tv: "maybe" as never })).toThrow(SettingProblem);
    expect(() => checkStationChange({ touchscreen: "DSI-1; reboot" })).toThrow(SettingProblem);
    expect(() => checkStationChange({ hostname: "ring 1" })).toThrow(SettingProblem);
    expect(() => checkStationChange({ hostname: "-ring1" })).toThrow(SettingProblem);
    expect(() => checkStationChange({ wifi: { name: "Hall", password: "a good password", country: "GBR" } })).toThrow(/two letters/);
  });

  it("is kept without its password, and given to the station in openring.txt's words", () => {
    const change = checkStationChange({ wifi: { name: "Hall", password: "a good password", country: "GB" }, rotation: "normal", tv: "off" });
    const stored = withoutPassword(change);
    expect(JSON.stringify(stored)).not.toContain("a good password");
    expect(stationLines(stored, "a good password")).toEqual({
      wifi_name: "Hall",
      wifi_password: "a good password",
      wifi_country: "GB",
      touchscreen_rotation: "normal",
      tv: "off",
    });
    // No password, no Wi-Fi: a network is never half changed.
    expect(stationLines(stored)).toEqual({ touchscreen_rotation: "normal", tv: "off" });
    expect(describeChange(stored)).toEqual(["Wi-Fi: Hall (GB)", "Picture: as it comes", "TV: off"]);
  });

  it("explains every setting in plain words, with no long dashes", () => {
    expect(JSON.stringify({ SETTING_HELP, SCREEN_MODELS })).not.toMatch(/[\u2013\u2014]/);
    for (const words of Object.values(SETTING_HELP)) expect(words.length).toBeGreaterThan(30);
  });

  it("names every touchscreen the station knows, each with the way round it needs", () => {
    expect(SCREEN_MODELS.map((model) => model.value)).toEqual(["waveshare-10.1", "rpi-touch-2-7", "rpi-touch-7", "auto"]);
    expect(SCREEN_MODELS.find((model) => model.value === "rpi-touch-7")?.rotation).toBe("normal");
  });
});
