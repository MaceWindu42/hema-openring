// What the desk's Ring stations page says about each station, worked out
// from what the station reported (see src/lib/server/stations.ts). Kept
// apart from the page so it can be tested.
import type { DeskStation, OtherStation, StationStatus } from "./server/stations";
import { rotationLabel, screenLabel } from "./station-settings";
import { compareVersions } from "./updates-view";

export type Tone = "good" | "warn" | "info" | "neutral";

// A station's update, in plain words: a short label for its badge, a
// sentence, and whether Update now may be offered.
export function updateWords(
  station: Pick<DeskStation, "version" | "connected" | "can" | "update" | "updateAsked">,
  offered: string | null,
): { tone: Tone; label: string; text: string; canUpdateNow: boolean } {
  const none = { canUpdateNow: false };
  if (!offered) return { ...none, tone: "neutral", label: "No update here", text: "This server holds no ring station update, so the station keeps the version it has." };
  if (!station.version) return { ...none, tone: "neutral", label: "Version not known", text: "The station has not said which version it has." };
  const order = compareVersions(station.version, offered);
  if (order === 0) return { ...none, tone: "good", label: "Up to date", text: `Has ${offered}, the ring station update this server holds.` };
  if (order > 0) return { ...none, tone: "neutral", label: "Newer than the server's", text: `Has ${station.version}, newer than this server's ${offered}. It keeps it.` };
  const behind = `Has ${station.version}; this server offers ${offered}.`;
  if (!station.connected) return { ...none, tone: "warn", label: "Behind", text: `${behind} It updates when it is connected again.` };
  if (!station.can.includes("update-now")) {
    return {
      ...none,
      tone: "warn",
      label: "Behind",
      text: `${behind} This station's version cannot be asked to update from here: restart it (switch it off and on) when no match is running on its ring, and it updates itself. Otherwise it updates within the hour.`,
    };
  }
  const update = station.update;
  if (update?.state === "updating") {
    return { ...none, tone: "info", label: "Updating", text: `Updating to ${update.version || offered} now. Its screen says "Updating this station", and it comes back in about a minute.` };
  }
  if (update?.state === "waiting") {
    return { ...none, tone: "info", label: "Waiting for its match to end", text: `A match is running on its ring. It updates to ${update.version || offered} as soon as the match ends.` };
  }
  if (station.updateAsked && !station.updateAsked.collected) {
    return { ...none, tone: "info", label: "Update asked", text: "Asked to update. The station hears it within 5 seconds." };
  }
  if (update?.state === "failed") {
    return {
      canUpdateNow: true,
      tone: "warn",
      label: "Update failed",
      text: `The update to ${update.version || offered} did not work${update.text ? `: ${update.text.replace(/[.\s]+$/, "")}` : ""}. It tries again by itself later; Update now tries again sooner.`,
    };
  }
  return { canUpdateNow: true, tone: "warn", label: "Behind", text: `${behind} It updates by itself within a minute or two, when no match is running on its ring.` };
}

// How many stations Update all stations would ask, and how many are
// behind in all (some too old to be asked, or not connected).
export function updateAllCount(stations: Pick<DeskStation, "version" | "connected" | "can" | "update" | "updateAsked">[], offered: string | null): { behind: number; askable: number } {
  if (!offered) return { behind: 0, askable: 0 };
  const behind = stations.filter((station) => station.version && compareVersions(station.version, offered) < 0);
  return { behind: behind.length, askable: behind.filter((station) => station.connected && station.can.includes("update-now")).length };
}

// A restart asked for at the desk, in plain words, or null.
export function restartWords(restart: DeskStation["restart"], now: number): string | null {
  if (!restart) return null;
  if (restart.restartedAt) return `Restarted ${agoText(restart.restartedAt, now)}.`;
  if (restart.collected) return "Restarting. It comes back in about a minute.";
  return "Restart asked. The station restarts within 5 seconds.";
}

// A station that does not report here, or a ring screen at an address with
// no station, in plain words.
export function otherWords(other: OtherStation, offered: string | null): string {
  if (other.kind === "screen") {
    return "A scorekeeper screen with no ring station program reporting from its address: a laptop or tablet browser, or a ring station that has not asked this server for its update yet (restart it to make it ask).";
  }
  const update = offered ? "and it updates itself; then its settings appear here." : "and it updates itself once this server holds a ring station update (update the server first); then its settings appear here.";
  return `This station runs ${other.version}, which cannot be managed from here. Restart it (switch it off and on) when no match is running on its ring, ${update}`;
}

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
