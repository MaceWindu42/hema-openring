// A ring station's settings: what each one means in plain words, and the
// rules a change must follow. The same rules as openring.txt on the
// station's SD card, which stays the record of a station's settings: the
// desk checks a change here, the server checks it again before storing it,
// and the station checks it twice more (openring-kiosk-helper, then
// openring-kiosk-boot as root) before it uses it.
//
// Shared by the desk's Ring stations page and the server. No database here.

export const SCREEN_MODELS = [
  {
    value: "waveshare-10.1",
    label: "Waveshare 10.1 inch",
    detail: "The Waveshare 10.1-DSI-TOUCH-A, 1280 by 800 on its side.",
    rotation: "right",
  },
  {
    value: "rpi-touch-2-7",
    label: "Raspberry Pi Touch Display 2",
    detail: "The 7 inch Touch Display 2, 1280 by 720 on its side.",
    rotation: "right",
  },
  {
    value: "rpi-touch-7",
    label: "Original Raspberry Pi 7 inch, or a copy",
    detail: "The first Raspberry Pi 7 inch display, 800 by 480, and copies of it such as Hosyond's. Landscape already.",
    rotation: "normal",
  },
  {
    value: "auto",
    label: "Let the Pi find it",
    detail: "The Pi looks for an official Raspberry Pi screen by itself. It never finds the Waveshare.",
    rotation: "right",
  },
] as const;

export type ScreenModel = (typeof SCREEN_MODELS)[number]["value"];

export const ROTATIONS = [
  { value: "right", label: "Turned right" },
  { value: "left", label: "Turned left" },
  { value: "normal", label: "As it comes" },
  { value: "inverted", label: "Upside down" },
] as const;

export type Rotation = (typeof ROTATIONS)[number]["value"];

// What each setting is, for the desk and the station's own screen. Every
// term is explained, because the people changing these are volunteers.
export const SETTING_HELP = {
  wifi: "The wireless network the station joins to reach the server. Its name is exactly as phones list it, capitals and spaces included.",
  wifiPassword: "The network's password, 8 to 63 characters. It is sent to the station once and never shown again, here or anywhere.",
  wifiCountry: "The country you are in, as two letters (GB, US, DE, AU). The Wi-Fi uses only the channels allowed there.",
  server: "Where the station finds the OpenRing server. Usually http://openring.local:3400. If stations cannot find it by that name, use the number on the server's own screen, for example 192.168.1.10.",
  screen: "Which touchscreen is fitted. After a change the station restarts once by itself to load it, about a minute.",
  screenConnector: "Which socket on a Raspberry Pi 5 the touchscreen's flat ribbon cable is in: 1 is marked CAM/DISP 1 (the usual one), 0 is CAM/DISP 0. A Pi 4 has only one, so leave it at 1.",
  touchscreen: "Which screen shows the scorekeeper page and takes taps. Find it by itself (auto), a screen by its name (DSI-1 is the ribbon cable socket, HDMI-A-1 and HDMI-A-2 are the HDMI sockets), or none, so the TV shows the scorekeeper page or the overview.",
  rotation: "Which way round the touchscreen picture is. The Waveshare and the Touch Display 2 are upright by nature and are turned right (or left if upside down). The original 7 inch display needs As it comes.",
  tv: "Whether a TV plugged into the station shows the scoreboard. Off leaves the TV dark, for a station whose TV is used for something else. A station with no touchscreen still uses its TV.",
  hostname: "The station's name on the network, for example ring1. Letters, numbers and dashes.",
} as const;

// A change asked for at the desk. Only the settings given change.
export interface StationChange {
  wifi?: { name: string; password: string; country?: string };
  server?: string;
  screen?: ScreenModel;
  screenConnector?: "0" | "1";
  touchscreen?: string;
  rotation?: Rotation;
  tv?: "on" | "off";
  hostname?: string;
}

// The change as it is kept on the server and shown at the desk: never the
// Wi-Fi password.
export type StoredChange = Omit<StationChange, "wifi"> & { wifi?: { name: string; country?: string } };

export class SettingProblem extends Error {}

const PLAIN_ADDRESS = "That does not look like a server address. Type its number, for example 192.168.1.10 or 192.168.1.10:3400.";
const ADDRESS = /^(?:([A-Za-z]+):\/\/)?(\[[0-9A-Fa-f:.]+\]|[A-Za-z0-9.-]+)(?::([0-9]{1,5}))?(\/[A-Za-z0-9._~/-]*)?$/;
const HOST_NAME = /^(?=.{1,253}$)[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*$/;

// The server address as http://HOST:PORT, filling in http:// and :3400:
// the same rules as the station's own (normalise in openring-kiosk-helper).
export function normaliseServerAddress(text: string): string {
  const tidy = text.trim();
  if (!tidy) throw new SettingProblem("Type the server's address.");
  const match = ADDRESS.exec(tidy);
  if (!match) throw new SettingProblem(PLAIN_ADDRESS);
  const scheme = (match[1] ?? "http").toLowerCase();
  if (scheme !== "http" && scheme !== "https") throw new SettingProblem("The address must start with http:// or https://, or with the server's number.");
  const host = match[2].toLowerCase();
  if (host.startsWith("[")) {
    try {
      new URL(`http://${host}/`);
    } catch {
      throw new SettingProblem(PLAIN_ADDRESS);
    }
  } else if (/^[0-9.]+$/.test(host)) {
    const parts = host.split(".");
    if (parts.length !== 4 || parts.some((part) => part === "" || Number(part) > 255 || (part.length > 1 && part.startsWith("0")))) {
      throw new SettingProblem("That number is not a whole address. It has four parts, for example 192.168.1.10.");
    }
  } else if (!HOST_NAME.test(host)) {
    throw new SettingProblem(PLAIN_ADDRESS);
  }
  let port = match[3];
  if (port !== undefined) {
    if (Number(port) < 1 || Number(port) > 65535) throw new SettingProblem("The number after the colon is the port, usually 3400.");
    port = String(Number(port));
  } else if (scheme === "http") {
    port = "3400";
  }
  return `${scheme}://${host}${port ? `:${port}` : ""}`;
}

const CONTROL = /[\u0000-\u001f\u007f]/;

// A Wi-Fi name: what phones list, at most 32 bytes. No spaces at either
// end, because openring.txt trims them.
export function checkWifiName(name: string): string {
  if (!name) throw new SettingProblem("Type the Wi-Fi network's name.");
  if (CONTROL.test(name)) throw new SettingProblem("The Wi-Fi name has a character that cannot be used.");
  if (name !== name.trim()) throw new SettingProblem("The Wi-Fi name cannot start or end with a space.");
  if (new TextEncoder().encode(name).length > 32) throw new SettingProblem("A Wi-Fi name is at most 32 letters long.");
  return name;
}

// A WPA password: 8 to 63 ordinary characters, no spaces at either end.
export function checkWifiPassword(password: string): string {
  if (password.length < 8 || password.length > 63) throw new SettingProblem("A Wi-Fi password is 8 to 63 characters long.");
  if (!/^[ -~]+$/.test(password)) throw new SettingProblem("The Wi-Fi password can only hold letters, numbers, spaces and the usual symbols.");
  if (password !== password.trim()) throw new SettingProblem("The Wi-Fi password cannot start or end with a space.");
  return password;
}

export function checkWifiCountry(country: string): string {
  const tidy = country.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(tidy)) throw new SettingProblem("The country is two letters, for example GB, US, DE or AU.");
  return tidy;
}

export function checkHostname(name: string): string {
  const tidy = name.trim();
  if (!/^[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/.test(tidy)) {
    throw new SettingProblem("The station's name can only hold letters, numbers and dashes (not at either end), for example ring1.");
  }
  return tidy;
}

// auto, none, or a screen's name such as DSI-1 or HDMI-A-2.
export function checkTouchscreen(value: string): string {
  const tidy = value.trim();
  if (tidy === "auto" || tidy === "none") return tidy;
  if (!/^[A-Za-z0-9-]{1,32}$/.test(tidy)) throw new SettingProblem("Choose auto, none, or a screen's name such as DSI-1.");
  return tidy;
}

const MODEL_VALUES: readonly string[] = SCREEN_MODELS.map((model) => model.value);
const ROTATION_VALUES: readonly string[] = ROTATIONS.map((rotation) => rotation.value);

// Checks a change from the desk and gives it back tidied. Throws a
// SettingProblem with a sentence for the screen.
export function checkStationChange(input: StationChange): StationChange {
  const out: StationChange = {};
  if (input.wifi) {
    out.wifi = {
      name: checkWifiName(input.wifi.name),
      password: checkWifiPassword(input.wifi.password),
      ...(input.wifi.country ? { country: checkWifiCountry(input.wifi.country) } : {}),
    };
  }
  if (input.server !== undefined) out.server = normaliseServerAddress(input.server);
  if (input.screen !== undefined) {
    if (!MODEL_VALUES.includes(input.screen)) throw new SettingProblem("Choose one of the touchscreens listed.");
    out.screen = input.screen;
  }
  if (input.screenConnector !== undefined) {
    if (input.screenConnector !== "0" && input.screenConnector !== "1") throw new SettingProblem("The connector is 1 or 0.");
    out.screenConnector = input.screenConnector;
  }
  if (input.touchscreen !== undefined) out.touchscreen = checkTouchscreen(input.touchscreen);
  if (input.rotation !== undefined) {
    if (!ROTATION_VALUES.includes(input.rotation)) throw new SettingProblem("Choose one of the four ways round.");
    out.rotation = input.rotation;
  }
  if (input.tv !== undefined) {
    if (input.tv !== "on" && input.tv !== "off") throw new SettingProblem("The TV is on or off.");
    out.tv = input.tv;
  }
  if (input.hostname !== undefined) out.hostname = checkHostname(input.hostname);
  if (Object.keys(out).length === 0) throw new SettingProblem("Nothing was changed.");
  return out;
}

// The change without its password, as kept on the server.
export function withoutPassword(change: StationChange): StoredChange {
  const { wifi, ...rest } = change;
  return wifi ? { ...rest, wifi: { name: wifi.name, ...(wifi.country ? { country: wifi.country } : {}) } } : rest;
}

// The settings as the station names them (the lines of openring.txt).
export function stationLines(change: StoredChange, wifiPassword?: string): Record<string, string> {
  const lines: Record<string, string> = {};
  if (change.wifi && wifiPassword) {
    lines.wifi_name = change.wifi.name;
    lines.wifi_password = wifiPassword;
    if (change.wifi.country) lines.wifi_country = change.wifi.country;
  }
  if (change.server) lines.server = change.server;
  if (change.screen) lines.screen = change.screen;
  if (change.screenConnector) lines.screen_connector = change.screenConnector;
  if (change.touchscreen) lines.touchscreen = change.touchscreen;
  if (change.rotation) lines.touchscreen_rotation = change.rotation;
  if (change.tv) lines.tv = change.tv;
  if (change.hostname) lines.hostname = change.hostname;
  return lines;
}

export function screenLabel(value: string): string {
  return SCREEN_MODELS.find((model) => model.value === value)?.label ?? value;
}

export function rotationLabel(value: string): string {
  return ROTATIONS.find((rotation) => rotation.value === value)?.label ?? value;
}

// A change in plain words, for the desk: "Wi-Fi: Hall network (GB),
// touchscreen turned right".
export function describeChange(change: StoredChange): string[] {
  const words: string[] = [];
  if (change.wifi) words.push(`Wi-Fi: ${change.wifi.name}${change.wifi.country ? ` (${change.wifi.country})` : ""}`);
  if (change.server) words.push(`Server address: ${change.server}`);
  if (change.screen) words.push(`Touchscreen: ${screenLabel(change.screen)}`);
  if (change.screenConnector) words.push(`Ribbon cable socket: ${change.screenConnector}`);
  if (change.touchscreen) words.push(`Scorekeeper screen: ${change.touchscreen === "auto" ? "found by itself" : change.touchscreen === "none" ? "none, use the TV" : change.touchscreen}`);
  if (change.rotation) words.push(`Picture: ${rotationLabel(change.rotation).toLowerCase()}`);
  if (change.tv) words.push(`TV: ${change.tv === "on" ? "shows the scoreboard" : "off"}`);
  if (change.hostname) words.push(`Name: ${change.hostname}`);
  return words;
}
