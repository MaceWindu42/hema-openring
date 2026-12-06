// What the desk's Ring stations page says about each station, worked out
// from what the station reported (see src/lib/server/stations.ts). Kept
// apart from the page so it can be tested.
import type { DeskStation, StationStatus } from "./server/stations";
import { rotationLabel, screenLabel } from "./station-settings";

// "12 seconds ago", "3 minutes ago", "2 hours ago", "4 days ago".
export function agoText(at: number, now: number): string {
  const seconds = Math.max(0, Math.round((now - at) / 1000));
  if (seconds < 10) return "just now";
  if (seconds < 60) return `${seconds} seconds ago`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return minutes === 1 ? "a minute ago" : `${minutes} minutes ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return hours === 1 ? "an hour ago" : `${hours} hours ago`;
  return `${Math.round(hours / 24)} days ago`;
}

// Which ring the station is, from the screen heard from at its address.
export function ringWords(station: Pick<DeskStation, "screen" | "connected">): string {
  const screen = station.screen;
  if (!screen) return station.connected ? "Its screen has not entered this event's code yet" : "Not known while it is not connected";
  if (screen.role === "ring") {
    const rings = screen.rings;
    if (rings.length === 0) return "Has not chosen a ring yet";
    return rings.length === 1 ? `Ring ${rings[0]}` : `Rings ${rings.slice(0, -1).join(", ")} and ${rings[rings.length - 1]}`;
  }
  if (screen.role === "overview") return "Overview screen";
  return "Has not chosen a ring yet";
}

// The station's settings as it reported them, with openring.txt's
// defaults for anything it did not say.
export function settingsNow(status: StationStatus) {
  const settings = status.settings;
  return {
    screen: settings.screen || "waveshare-10.1",
    screenConnector: settings.screen_connector === "0" ? "0" : "1",
    touchscreen: settings.touchscreen || "auto",
    rotation: settings.touchscreen_rotation || "right",
    tv: settings.tv === "off" ? "off" : "on",
    wifiName: settings.wifi_name || "",
    wifiCountry: settings.wifi_country || "",
    hostname: settings.hostname || "",
  } as const;
}

// The settings in plain words, one line each.
export function settingsWords(status: StationStatus): { term: string; value: string }[] {
  const now = settingsNow(status);
  return [
    { term: "Touchscreen", value: screenLabel(now.screen) },
    { term: "Ribbon cable socket", value: now.screenConnector === "0" ? "0 (CAM/DISP 0)" : "1 (CAM/DISP 1, or DISPLAY on a Pi 4)" },
    { term: "Scorekeeper screen", value: now.touchscreen === "auto" ? "Found by itself" : now.touchscreen === "none" ? "None: the TV shows the scorekeeper page" : now.touchscreen },
    { term: "Picture", value: rotationLabel(now.rotation) },
    { term: "TV", value: now.tv === "off" ? "Off" : "Shows the scoreboard when plugged in" },
  ];
}

// The choices for "which screen is the touchscreen": found by itself,
// each screen the station has, and none.
export function touchscreenChoices(status: StationStatus, current: string): { value: string; label: string }[] {
  const names = [...new Set([...status.screens, ...(current !== "auto" && current !== "none" ? [current] : [])])];
  return [
    { value: "auto", label: "Find it by itself (a DSI screen with touch)" },
    ...names.map((name) => ({ value: name, label: `${name}${name.startsWith("DSI") ? " (ribbon cable)" : name.startsWith("HDMI") ? " (HDMI socket)" : ""}` })),
    { value: "none", label: "None: show the scorekeeper page on the TV" },
  ];
}
