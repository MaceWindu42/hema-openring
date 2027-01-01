// Updates, on the OpenRing server stick: the desk's Updates tab and the
// ring stations' own updates.
//
// The app runs in a container, so it cannot update the server itself. The
// server's updater (openring-update, on the host) does that, and the app
// only talks to it through three folders the server shares with it:
//
//   /openring/requests         the one place the app may write: a file
//                              named "request" with one action from a fixed
//                              list. openring-update-request.path on the
//                              host picks it up, checks it and removes it.
//   /openring/update-status    read only: what the updater is doing and
//                              did (status.json), the server's version
//                              (server.json), the last look for a newer
//                              version (check.json, release.json) and the
//                              update files found on USB sticks (usb.json).
//   /openring/station-updates  read only: the ring station update the
//                              server holds (manifest, manifest.sig and
//                              kiosk.tar.gz), which ring stations fetch at
//                              /station-update/... and install themselves.
//
// Nothing in these folders is event data, and nothing here touches it.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { APP_VERSION } from "@/lib/app";
import { HttpError } from "./http";
import { dataDir } from "./paths";

export function requestsDir(): string {
  return process.env.OPENRING_REQUESTS_DIR || "/openring/requests";
}

export function statusDir(): string {
  return process.env.OPENRING_UPDATE_STATUS_DIR || "/openring/update-status";
}

export function stationUpdatesDir(): string {
  return process.env.OPENRING_STATION_UPDATES_DIR || "/openring/station-updates";
}

// What the desk may ask for. Nothing else ever reaches the server.
export const UPDATE_ACTIONS = ["check", "install", "usb-list", "usb-install", "back", "channel"] as const;
export type UpdateAction = (typeof UPDATE_ACTIONS)[number];

// Which versions the server's updater looks for: releases only (the first
// choice, for events), or test versions too (to try new features and send
// feedback). The updater keeps the choice on the server itself, so it and
// the desk both go by it.
export const UPDATE_CHANNELS = ["releases", "test"] as const;
export type UpdateChannel = (typeof UPDATE_CHANNELS)[number];

const VERSION = /^[A-Za-z0-9.+-]{1,40}$/;
const STATION_NAME = /^[A-Za-z0-9-]{1,63}$/;

function readText(file: string, maxBytes: number): string | null {
  try {
    // Only known when the app runs, so the build tool must not trace it.
    const stat = fs.statSync(/*turbopackIgnore: true*/ file);
    if (!stat.isFile() || stat.size > maxBytes) return null;
    return fs.readFileSync(/*turbopackIgnore: true*/ file, "utf8");
  } catch {
    return null;
  }
}

function readJsonFile(file: string, maxBytes = 64 * 1024): Record<string, unknown> | null {
  const text = readText(file, maxBytes);
  if (text === null) return null;
  try {
    const value: unknown = JSON.parse(text);
    return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

const str = (value: unknown, max = 400): string => (typeof value === "string" ? value.slice(0, max) : "");
const bool = (value: unknown): boolean => value === true;

// ---- What the updater says ---------------------------------------------------

export interface ServerInfo {
  version: string;
  previous: string;
  appImage: string;
  caddyImage: string;
  stationVersion: string;
  // "releases" or "test"; "" from an updater too old to offer the choice.
  channel: UpdateChannel | "";
}

export interface CheckInfo {
  checked: string;
  online: boolean;
  current: string;
  latest: string;
  available: boolean;
  message: string;
  // From the release page, when the look found one.
  notes: string;
  releaseName: string;
  releaseUrl: string;
}

export interface UpdateStatus {
  id: string;
  action: string;
  // "working", "done" or "failed".
  state: string;
  step: string;
  started: string;
  updated: string;
  log: string;
}

export interface UsbFile {
  id: number;
  name: string;
  version: string;
  size: string;
}

export interface StationBundle {
  version: string;
  built: string;
}

export interface StationReport {
  name: string;
  address: string;
  version: string;
  seenAt: number;
}

export interface UpdatesView {
  // False when this is not the server stick (the folders are not there):
  // then the tab only explains how to update.
  available: boolean;
  appVersion: string;
  server: ServerInfo | null;
  check: CheckInfo | null;
  status: UpdateStatus | null;
  usb: { looked: string; files: UsbFile[] } | null;
  // A request the server has not picked up yet.
  waiting: boolean;
  stationBundle: StationBundle | null;
  stations: StationReport[];
}

export function updatesAvailable(): boolean {
  try {
    return fs.statSync(/*turbopackIgnore: true*/ requestsDir()).isDirectory() && fs.statSync(/*turbopackIgnore: true*/ statusDir()).isDirectory();
  } catch {
    return false;
  }
}

export function readServerInfo(): ServerInfo | null {
  const data = readJsonFile(path.join(statusDir(), "server.json"));
  if (!data) return null;
  return {
    version: str(data.version, 40),
    previous: str(data.previous, 40),
    appImage: str(data.appImage, 120),
    caddyImage: str(data.caddyImage, 120),
    stationVersion: str(data.stationVersion, 40),
    channel: data.channel === "releases" || data.channel === "test" ? data.channel : "",
  };
}

export function readCheck(): CheckInfo | null {
  const data = readJsonFile(path.join(statusDir(), "check.json"));
  if (!data) return null;
  const release = data.online === true && str(data.latest) ? readJsonFile(path.join(statusDir(), "release.json"), 2_000_000) : null;
  const url = str(release?.html_url, 300);
  return {
    checked: str(data.checked, 40),
    online: bool(data.online),
    current: str(data.current, 40),
    latest: str(data.latest, 40),
    available: bool(data.available),
    message: str(data.message),
    notes: str(release?.body, 6000),
    releaseName: str(release?.name, 200),
    // Only a link to the project's own release pages.
    releaseUrl: url.startsWith("https://github.com/") ? url : "",
  };
}

export function readStatus(): UpdateStatus | null {
  const data = readJsonFile(path.join(statusDir(), "status.json"));
  if (!data) return null;
  return {
    id: str(data.id, 40),
    action: str(data.action, 40),
    state: str(data.state, 20),
    step: str(data.step, 600),
    started: str(data.started, 40),
    updated: str(data.updated, 40),
    log: str(data.log, 4000),
  };
}

export function readUsb(): { looked: string; files: UsbFile[] } | null {
  const data = readJsonFile(path.join(statusDir(), "usb.json"));
  if (!data) return null;
  const files = Array.isArray(data.files) ? data.files : [];
  return {
    looked: str(data.looked, 40),
    files: files
      .filter((item): item is Record<string, unknown> => !!item && typeof item === "object")
      .map((item) => ({ id: Number(item.id), name: str(item.name, 200), version: str(item.version, 40), size: str(item.size, 20) }))
      .filter((item) => Number.isInteger(item.id) && item.id >= 1 && item.id <= 99)
      .slice(0, 50),
  };
}

// ---- The ring station update the server holds ------------------------------------

export function stationFile(name: "manifest" | "manifest.sig" | "kiosk.tar.gz"): string {
  // The folder is outside the app, so the build must not trace it: it would
  // pack the whole project into the server.
  return path.join(/* turbopackIgnore: true */ stationUpdatesDir(), name);
}

// A field of the manifest ("version 0.2.0"): the first word after the key.
export function manifestField(manifest: string, key: string): string {
  for (const line of manifest.split("\n")) {
    const [first, second] = line.trim().split(/\s+/);
    if (first === key) return second ?? "";
  }
  return "";
}

export function readStationBundle(): StationBundle | null {
  const manifest = readText(stationFile("manifest"), 16 * 1024);
  if (manifest === null || !manifest.startsWith("openring-update 1\n") || manifestField(manifest, "kind") !== "ring-station") return null;
  const version = manifestField(manifest, "version");
  if (!VERSION.test(version)) return null;
  return { version, built: manifestField(manifest, "built").slice(0, 40) };
}

// ---- Requests to the updater ---------------------------------------------------------

// How long a "working" status counts as still working without news.
const STALE_MS = 2 * 60 * 60 * 1000;

export function requestWaiting(): boolean {
  try {
    fs.lstatSync(/*turbopackIgnore: true*/ path.join(requestsDir(), "request"));
    return true;
  } catch {
    return false;
  }
}

// Leaves a request for the server's updater, and answers its id. Refused
// while the updater is busy with another. A USB install names one of the
// files the server found (file); a channel request names the choice.
export function requestUpdate(action: UpdateAction, extra: { file?: number; channel?: UpdateChannel } = {}, now = Date.now()): string {
  const { file, channel } = extra;
  if (!UPDATE_ACTIONS.includes(action)) throw new HttpError(400, "The server does not do that.");
  if (!updatesAvailable()) {
    throw new HttpError(409, "Updates from the desk only work on the OpenRing server stick.");
  }
  if (requestWaiting()) throw new HttpError(409, "The server has not started on the last request yet. Wait a moment.");
  const status = readStatus();
  if (status?.state === "working") {
    const updated = Date.parse(status.updated);
    if (Number.isFinite(updated) && now - updated < STALE_MS) {
      throw new HttpError(409, "The server is still busy with an update. Wait for it to finish.");
    }
  }
  let line = "";
  if (action === "usb-install") {
    if (file === undefined || !Number.isInteger(file) || file < 1 || file > 99) {
      throw new HttpError(400, "Choose one of the files found on the USB stick.");
    }
    line = `file=${file}\n`;
  }
  if (action === "channel") {
    if (!channel || !UPDATE_CHANNELS.includes(channel)) throw new HttpError(400, "Choose releases only or test versions too.");
    line = `channel=${channel}\n`;
  }
  const id = crypto.randomBytes(8).toString("hex");
  const temporary = path.join(requestsDir(), `.request-${id}`);
  try {
    fs.writeFileSync(/*turbopackIgnore: true*/ temporary, `action=${action}\nid=${id}\n${line}`, { mode: 0o644 });
    fs.renameSync(/*turbopackIgnore: true*/ temporary, path.join(requestsDir(), "request"));
  } catch {
    fs.rmSync(/*turbopackIgnore: true*/ temporary, { force: true });
    throw new HttpError(500, "The request could not be passed to the server. Restart the server and try again.");
  }
  return id;
}

// ---- Ring stations and their versions ----------------------------------------------

// Which version each ring station has, as it said when it last asked for
// its update (at its start and once an hour). Kept in memory and in a
// small file beside the data file (not in it), so the desk still knows
// after the server restarts.
interface StationStore {
  loaded: boolean;
  stations: Map<string, StationReport>;
  // Which rings were scored from each address, and when: for "is a match
  // running on this station?". In memory only.
  rings: Map<string, Map<number, number>>;
}

const holder = globalThis as unknown as { __openringStations?: StationStore };

function store(): StationStore {
  holder.__openringStations ??= { loaded: false, stations: new Map(), rings: new Map() };
  return holder.__openringStations;
}

function stationsFile(): string {
  return path.join(dataDir(), "station-versions.json");
}

function loadStations(): void {
  const keep = store();
  if (keep.loaded) return;
  keep.loaded = true;
  const text = readText(stationsFile(), 256 * 1024);
  if (!text) return;
  try {
    const list: unknown = JSON.parse(text);
    if (!Array.isArray(list)) return;
    for (const item of list.slice(0, 200)) {
      if (!item || typeof item !== "object") continue;
      const report = item as Record<string, unknown>;
      const name = str(report.name, 63);
      const version = str(report.version, 40);
      const address = str(report.address, 64);
      const seenAt = Number(report.seenAt);
      if (STATION_NAME.test(name) && VERSION.test(version) && Number.isFinite(seenAt)) {
        keep.stations.set(`${name}|${address}`, { name, address, version, seenAt });
      }
    }
  } catch {
    // A damaged file is replaced at the next report.
  }
}

function saveStations(): void {
  const list = [...store().stations.values()];
  const temporary = `${stationsFile()}.new`;
  try {
    fs.mkdirSync(path.dirname(stationsFile()), { recursive: true });
    fs.writeFileSync(/*turbopackIgnore: true*/ temporary, JSON.stringify(list));
    fs.renameSync(/*turbopackIgnore: true*/ temporary, stationsFile());
  } catch {
    // Only the desk's list of station versions is affected.
  }
}

// "::ffff:192.168.1.20" and "192.168.1.20" are the same station.
export function plainAddress(address: string): string {
  const trimmed = address.trim().toLowerCase();
  return trimmed.startsWith("::ffff:") && trimmed.includes(".") ? trimmed.slice(7) : trimmed.slice(0, 64);
}

export function noteStation(input: { name: string; version: string; address: string }, now = Date.now()): void {
  if (!STATION_NAME.test(input.name) || !VERSION.test(input.version)) return;
  loadStations();
  const address = plainAddress(input.address);
  const stations = store().stations;
  const key = `${input.name}|${address}`;
  const before = stations.get(key);
  stations.set(key, { name: input.name, address, version: input.version, seenAt: now });
  // At most 200, the oldest forgotten first.
  if (stations.size > 200) {
    const oldest = [...stations.entries()].sort((a, b) => a[1].seenAt - b[1].seenAt)[0];
    if (oldest) stations.delete(oldest[0]);
  }
  // Written when something changed, or once an hour for the time.
  if (!before || before.version !== input.version || now - before.seenAt > 50 * 60 * 1000) saveStations();
}

export function listStations(): StationReport[] {
  loadStations();
  return [...store().stations.values()].sort((a, b) => a.name.localeCompare(b.name) || a.address.localeCompare(b.address));
}

// Forgets everything. For tests.
export function forgetStations(): void {
  holder.__openringStations = undefined;
}

// A scorekeeper screen at this address asked about this ring.
export function noteRingAddress(address: string, ringNumber: number, now = Date.now()): void {
  const key = plainAddress(address);
  if (!key || key === "unknown") return;
  const rings = store().rings;
  let seen = rings.get(key);
  if (!seen) {
    if (rings.size > 500) rings.clear();
    seen = new Map();
    rings.set(key, seen);
  }
  seen.set(ringNumber, now);
}

// The rings scored from this address in the last few minutes.
export function ringsAtAddress(address: string, now = Date.now(), withinMs = 3 * 60 * 1000): number[] {
  const seen = store().rings.get(plainAddress(address));
  if (!seen) return [];
  return [...seen.entries()].filter(([, at]) => now - at <= withinMs).map(([ring]) => ring);
}

export function readUpdatesView(): UpdatesView {
  return {
    available: updatesAvailable(),
    appVersion: APP_VERSION,
    server: readServerInfo(),
    check: readCheck(),
    status: readStatus(),
    usb: readUsb(),
    waiting: requestWaiting(),
    stationBundle: readStationBundle(),
    stations: listStations(),
  };
}
