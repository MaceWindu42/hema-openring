// Ring stations and their settings, changed from the organiser desk.
//
// A ring station is a Raspberry Pi with the ready-made card. Its browser is
// an ordinary screen (a Device, admitted with the event code); this file is
// about the station's own program (openring-kiosk-helper), which asks the
// server every few seconds at POST /api/station/poll:
//
//   - the first time, with an id and a random key it made itself; the
//     server keeps the id and a hash of the key, and from then on only a
//     station with that key is answered as that station;
//   - with what it says about itself (its version, addresses, Wi-Fi
//     network, server address, screens and settings), shown on the desk's
//     Ring stations page;
//   - and it is answered with any change the organiser asked for there
//     ("settings", numbered by rev), which the station checks again and
//     applies as root (openring-kiosk-boot --apply-settings), writing it
//     into openring.txt on its SD card, which stays the record. The next
//     ask says it has the change ("got"), and later what came of it
//     ("result").
//
// A Wi-Fi password typed at the desk is never written to the data file:
// it is kept in memory only until the station says it has the change, and
// never sent back to the desk. If the server restarts first, the organiser
// types it again.
//
// The event code. A station's own settings screen asked for the code of
// the event it last joined, up to 0.4.0-test.6; from then on it asks for
// none (a station that cannot reach the server may not know the current
// code, and then nobody could fix its Wi-Fi). For those older stations the
// server still gives each station a salted hash of the event code
// (pbkdf2-sha256, so a short code is slow to guess from it), but only once
// the station has joined: when a screen admitted with the current code
// has been heard from at the station's address. Newer stations ignore it.
//
// Opening the station's settings screen from a page the server serves (the
// ring start page): such a page cannot reach the station's own helper,
// which only answers pages that are files on the station and know its
// token, and a page from the server cannot open a file on the station
// either. So the page asks the server (POST /api/station/open-settings),
// which marks every station at the page's own address, and the station
// sees the mark the next time it asks (within a few seconds) and opens its
// settings screen itself. A page can only do this for the address it is
// at, and nothing changes until someone at the station taps Save.
//
// Updates, restarts and diagnostics. The answer also names the ring
// station update this server holds (updateVersion), so a station on an
// older version checks for its update at once instead of at the next
// hour, and carries three requests from the organiser desk, each for one
// station and given once: updateNow (check for the update now; the station
// still waits while a match is running on its ring), restart (a safe
// restart, which the desk refuses while a match is running there unless
// the organiser chose "Restart anyway") and diagnostics (send a report to
// POST /api/station/diagnostics, kept in memory only). The station says
// what it can do ("can"), how its update is going ("update") and how long
// it has been running ("up"), all kept in memory only.
//
// Stations from before the poller (0.3.0) never ask here. The desk still
// lists them, from their hourly update asks (src/lib/server/updates.ts),
// and lists ring screens heard from at an address where no station
// reports (see listOtherStations).
import crypto from "node:crypto";
import type { Station } from "@/generated/prisma/client";
import { describeChange, stationLines, withoutPassword, type StationChange, type StoredChange } from "@/lib/station-settings";
import { compareVersions } from "@/lib/updates-view";
import { getTournament } from "./auth";
import type { Db } from "./db";
import { normaliseCode } from "./desk";
import { ringsOf } from "./devices";
import { HttpError } from "./http";
import { joinedAt, recentJoined } from "./presence";
import { stationBusy } from "./station-update";
import { listStations as listUpdateReports, plainAddress, readStationBundle } from "./updates";

// How often a station asks, in seconds.
export const POLL_SECONDS = 5;
// A station counts as connected while it has asked this recently.
const CONNECTED_MS = 20 * 1000;
// "last seen" is written to the data file at most this often.
const WRITE_SEEN_MS = 5 * 60 * 1000;
// A screen heard from this recently at a station's address counts as the
// station's own.
const JOINED_MS = 10 * 60 * 1000;
// A request to open the settings screen is forgotten after this long.
const OPEN_MS = 60 * 1000;
const MOST_STATIONS = 200;
export const CODE_ROUNDS = 100_000;
// How long a request from the desk waits for the station to collect it:
// an update (the station also finds a newer one by itself), a restart (a
// restart much later would surprise), and a diagnostics report.
const UPDATE_ASK_MS = 10 * 60 * 1000;
const RESTART_ASK_MS = 2 * 60 * 1000;
const DIAGNOSTICS_ASK_MS = 10 * 60 * 1000;
// "Restarted" shows on the desk for this long.
const RESTARTED_SHOWN_MS = 10 * 60 * 1000;
// The largest diagnostics report kept, and how long a station has to send
// it after collecting the request.
export const DIAGNOSTICS_MAX_BYTES = 256 * 1024;
const DIAGNOSTICS_SEND_MS = 2 * 60 * 1000;
// What a station's program can be asked to do, as it says in "can".
export const STATION_CAN = ["update-now", "restart", "diagnostics"] as const;
export type StationCan = (typeof STATION_CAN)[number];

// ---- What a station says about itself -----------------------------------------

export interface StationStatus {
  addresses: { address: string; how: string }[];
  wifi: string;
  server: string;
  screens: string[];
  touchscreen: string;
  tvScreen: string;
  touchDevices: string[];
  settings: Record<string, string>;
}

export const STATUS_SETTINGS = ["screen", "screen_connector", "touchscreen", "touchscreen_rotation", "tv", "wifi_name", "wifi_country", "hostname"] as const;

// How the station's own update is going, as it says.
export const UPDATE_STATES = ["idle", "current", "waiting", "updating", "failed"] as const;
export interface StationUpdateState {
  state: (typeof UPDATE_STATES)[number];
  // The version it is updating to, waiting for, or failed to install.
  version: string;
  // For "failed": why, in the station's words.
  text: string;
}

export interface PollInput {
  id: string;
  key: string;
  name: string;
  version: string;
  status?: Partial<StationStatus>;
  got?: number;
  result?: { rev: string; ok: boolean; text: string };
  update?: { state: string; version?: string; text?: string };
  can?: string[];
  up?: number;
}

export interface PollAnswer {
  pollSeconds: number;
  settings: { rev: number; lines: Record<string, string> } | null;
  eventCode: string | null;
  openSettings: boolean;
  // The ring station update this server holds, or null.
  updateVersion: string | null;
  updateNow: boolean;
  restart: boolean;
  diagnostics: boolean;
}

const text = (value: unknown, max: number) => (typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f]/g, " ").slice(0, max) : "");

// Only what the desk shows, each part cut to size.
export function tidyStatus(status: Partial<StationStatus> | undefined): StationStatus {
  const list = (value: unknown, max: number, size: number) => (Array.isArray(value) ? value.slice(0, max).map((item) => text(item, size)).filter(Boolean) : []);
  const settings: Record<string, string> = {};
  for (const key of STATUS_SETTINGS) {
    const value = text(status?.settings?.[key], 64);
    if (value) settings[key] = value;
  }
  return {
    addresses: (Array.isArray(status?.addresses) ? status.addresses : [])
      .slice(0, 8)
      .map((item) => ({ address: text(item?.address, 64), how: text(item?.how, 80) }))
      .filter((item) => item.address),
    wifi: text(status?.wifi, 64),
    server: text(status?.server, 200),
    screens: list(status?.screens, 8, 32),
    touchscreen: text(status?.touchscreen, 32),
    tvScreen: text(status?.tvScreen, 32),
    touchDevices: list(status?.touchDevices, 8, 80),
    settings,
  };
}

function readStatus(json: string): StationStatus {
  try {
    return tidyStatus(JSON.parse(json) as Partial<StationStatus>);
  } catch {
    return tidyStatus(undefined);
  }
}

export interface StationResult {
  // The desk change's number, or the station's own name for a change made
  // on the station itself.
  rev: string;
  ok: boolean;
  text: string;
  at: number;
  fromDesk: boolean;
}

function readResult(json: string): StationResult | null {
  try {
    const value = JSON.parse(json) as Partial<StationResult>;
    if (typeof value.rev !== "string" || typeof value.text !== "string") return null;
    return { rev: value.rev, ok: value.ok === true, text: value.text, at: Number(value.at) || 0, fromDesk: value.fromDesk === true };
  } catch {
    return null;
  }
}

function readWanted(json: string): StoredChange | null {
  if (!json) return null;
  try {
    return JSON.parse(json) as StoredChange;
  } catch {
    return null;
  }
}

// ---- Kept in memory only ----------------------------------------------------------

// A request from the desk: when it was made, by whom, and when the station
// collected it.
interface Asked {
  at: number;
  by: string;
  collectedAt: number | null;
}

interface Memory {
  seen: Map<string, number>;
  passwords: Map<string, { rev: number; password: string }>;
  open: Map<string, number>;
  // "station id|event code" to the hash it gave: a quick way to tell the
  // code is still the one hashed, without working the hash out again.
  codes: Map<string, string>;
  updateNow: Map<string, Asked>;
  restart: Map<string, Asked & { restartedAt: number | null }>;
  diagnosticsAsked: Map<string, Asked>;
  diagnostics: Map<string, { text: string; at: number; bytes: number; cut: boolean }>;
  // What the station last said about its update, what it can do, and how
  // long it had been running.
  reports: Map<string, { update: StationUpdateState | null; can: StationCan[]; up: number | null; at: number }>;
}

const holder = globalThis as unknown as { __openringStationMemory?: Memory };

function memory(): Memory {
  holder.__openringStationMemory ??= {
    seen: new Map(),
    passwords: new Map(),
    open: new Map(),
    codes: new Map(),
    updateNow: new Map(),
    restart: new Map(),
    diagnosticsAsked: new Map(),
    diagnostics: new Map(),
    reports: new Map(),
  };
  return holder.__openringStationMemory;
}

// The ring station update this server holds, read at most every few
// seconds (every station asks every 5 seconds).
let bundleCache: { at: number; version: string | null } | null = null;
export function offeredStationVersion(now = Date.now()): string | null {
  if (!bundleCache || now - bundleCache.at > 5000 || now < bundleCache.at) bundleCache = { at: now, version: readStationBundle()?.version ?? null };
  return bundleCache.version;
}

// Forgets everything kept in memory. For tests, and as a server restart.
export function forgetStationMemory(): void {
  holder.__openringStationMemory = undefined;
  bundleCache = null;
}

function tidyUpdate(update: PollInput["update"]): StationUpdateState | null {
  if (!update || !(UPDATE_STATES as readonly string[]).includes(update.state)) return null;
  const version = typeof update.version === "string" && /^[A-Za-z0-9.+-]{1,40}$/.test(update.version) ? update.version : "";
  return { state: update.state as StationUpdateState["state"], version, text: text(update.text, 300) };
}

function seenAt(station: Station): number {
  return Math.max(station.lastSeenAt.getTime(), memory().seen.get(station.id) ?? 0);
}

// ---- The event code's hash -------------------------------------------------------

export function hashCode(code: string, salt: string, rounds = CODE_ROUNDS): string {
  const hash = crypto.pbkdf2Sync(normaliseCode(code), Buffer.from(salt, "hex"), rounds, 32, "sha256").toString("hex");
  return `pbkdf2-sha256$${rounds}$${salt}$${hash}`;
}

export function codeMatches(code: string, stored: string): boolean {
  const [kind, rounds, salt, hash] = stored.split("$");
  if (kind !== "pbkdf2-sha256" || !/^[0-9]+$/.test(rounds ?? "") || !/^[0-9a-f]{32}$/.test(salt ?? "") || !/^[0-9a-f]{64}$/.test(hash ?? "")) return false;
  const again = hashCode(code, salt, Number(rounds)).split("$")[3];
  return crypto.timingSafeEqual(Buffer.from(again, "hex"), Buffer.from(hash, "hex"));
}

// The hash to give this station, or null: only while its stored one is for
// the event's current code.
function currentCodeHash(station: { id: string; codeEpoch: number; codeHash: string }, eventCode: string, codeEpoch: number): string | null {
  if (!station.codeHash || station.codeEpoch !== codeEpoch) return null;
  const key = `${station.id}|${eventCode}`;
  const known = memory().codes.get(key);
  if (known === station.codeHash) return station.codeHash;
  if (!codeMatches(eventCode, station.codeHash)) return null;
  memory().codes.set(key, station.codeHash);
  return station.codeHash;
}

// ---- The station asks ---------------------------------------------------------------

const keyHashOf = (key: string) => crypto.createHash("sha256").update(key).digest("hex");

function sameKey(key: string, keyHash: string): boolean {
  const given = Buffer.from(keyHashOf(key), "hex");
  const kept = Buffer.from(keyHash, "hex");
  return given.length === kept.length && crypto.timingSafeEqual(given, kept);
}

export async function stationPoll(db: Db, input: PollInput, fromAddress: string, now = Date.now()): Promise<PollAnswer> {
  if (!/^[0-9a-f]{32}$/.test(input.id) || !/^[0-9a-f]{64}$/.test(input.key)) throw new HttpError(400, "Refused.");
  const address = plainAddress(fromAddress);
  const name = /^[A-Za-z0-9-]{1,63}$/.test(input.name) ? input.name : "";
  const version = /^[A-Za-z0-9.+-]{1,40}$/.test(input.version) ? input.version : "";
  const status = JSON.stringify(tidyStatus(input.status));

  let station = await db.station.findUnique({ where: { id: input.id } });
  if (station && !sameKey(input.key, station.keyHash)) throw new HttpError(403, "Refused.");
  if (!station) {
    if ((await db.station.count()) >= MOST_STATIONS) {
      // Room for a new one: forget the station not heard from for longest,
      // if that was over a day ago.
      const oldest = await db.station.findFirst({ orderBy: { lastSeenAt: "asc" } });
      if (!oldest || now - seenAt(oldest) < 24 * 60 * 60 * 1000) throw new HttpError(429, "This server knows too many ring stations.");
      await db.station.delete({ where: { id: oldest.id } });
    }
    station = await db.station.create({
      data: { id: input.id, keyHash: keyHashOf(input.key), name, address, version, status, firstSeenAt: new Date(now), lastSeenAt: new Date(now) },
    });
  }
  memory().seen.set(station.id, now);

  const data: Partial<Station> = {};
  if (station.name !== name) data.name = name;
  if (station.address !== address) data.address = address;
  if (station.version !== version) data.version = version;
  if (station.status !== status) data.status = status;
  if (now - station.lastSeenAt.getTime() > WRITE_SEEN_MS) data.lastSeenAt = new Date(now);

  // The station has the change: the password is no longer needed here.
  if (input.got !== undefined && Number.isInteger(input.got) && input.got >= station.wantedRev && station.wantedRev > station.gotRev) {
    data.gotRev = station.wantedRev;
    memory().passwords.delete(station.id);
  }
  if (input.result) {
    const said: StationResult = {
      rev: text(input.result.rev, 40),
      ok: input.result.ok === true,
      text: text(input.result.text, 300),
      at: now,
      fromDesk: /^[0-9]+$/.test(input.result.rev) && Number(input.result.rev) <= station.wantedRev && Number(input.result.rev) > 0,
    };
    const before = readResult(station.result);
    if (!before || before.rev !== said.rev || before.ok !== said.ok || before.text !== said.text) data.result = JSON.stringify(said);
  }

  // The event code, once a screen admitted with it is heard from here.
  const tournament = await getTournament(db);
  let eventCode: string | null = null;
  if (tournament) {
    const joined = joinedAt(address);
    eventCode = currentCodeHash(station, tournament.eventCode, tournament.codeEpoch);
    if (!eventCode && joined && joined.epoch === tournament.codeEpoch && now - joined.at < JOINED_MS) {
      eventCode = hashCode(tournament.eventCode, crypto.randomBytes(16).toString("hex"));
      data.codeEpoch = tournament.codeEpoch;
      data.codeHash = eventCode;
      memory().codes.set(`${station.id}|${tournament.eventCode}`, eventCode);
    }
  }

  // The change the organiser asked for, until the station has it.
  let settings: PollAnswer["settings"] = null;
  const wantedRev = station.wantedRev;
  const gotRev = data.gotRev ?? station.gotRev;
  if (wantedRev > gotRev) {
    const wanted = readWanted(station.wanted);
    const password = memory().passwords.get(station.id);
    if (wanted?.wifi && (!password || password.rev !== wantedRev)) {
      // The server restarted before the station collected the password.
      const rest: StoredChange = { ...wanted };
      delete rest.wifi;
      data.wanted = JSON.stringify(rest);
      data.result = JSON.stringify({
        rev: String(wantedRev),
        ok: false,
        text: "The new Wi-Fi was not sent: the server restarted before the station collected it. Type the Wi-Fi again.",
        at: now,
        fromDesk: true,
      } satisfies StationResult);
      if (Object.keys(rest).length === 0) data.gotRev = wantedRev;
      else settings = { rev: wantedRev, lines: stationLines(rest) };
    } else if (wanted) {
      settings = { rev: wantedRev, lines: stationLines(wanted, password?.password) };
    }
  }

  if (Object.keys(data).length > 0) await db.station.update({ where: { id: station.id }, data });

  // A page at this address asked for the settings screen.
  const asked = memory().open.get(station.id);
  const openSettings = asked !== undefined && now - asked < OPEN_MS;
  if (asked !== undefined) memory().open.delete(station.id);

  // What the station says about its update, what it can do, and how long
  // it has been running. Kept in memory only: it says it again in seconds.
  const up = typeof input.up === "number" && Number.isFinite(input.up) && input.up >= 0 ? input.up : null;
  const can = Array.isArray(input.can) ? STATION_CAN.filter((item) => input.can?.includes(item)) : [];
  memory().reports.set(station.id, { update: tidyUpdate(input.update), can, up, at: now });

  // The desk's requests, each given once.
  const collect = (map: Map<string, Asked>, withinMs: number): boolean => {
    const request = map.get(station.id);
    if (!request || request.collectedAt !== null) return false;
    if (now - request.at >= withinMs) {
      map.delete(station.id);
      return false;
    }
    request.collectedAt = now;
    return true;
  };
  const updateNow = collect(memory().updateNow, UPDATE_ASK_MS);
  const diagnostics = collect(memory().diagnosticsAsked, DIAGNOSTICS_ASK_MS);
  // A station that has been running for less time than since it collected
  // the restart has restarted.
  const restartAsked = memory().restart.get(station.id);
  if (restartAsked?.collectedAt && !restartAsked.restartedAt && up !== null && up * 1000 < now - restartAsked.collectedAt) restartAsked.restartedAt = now;
  const restart = collect(memory().restart, RESTART_ASK_MS);

  return { pollSeconds: POLL_SECONDS, settings, eventCode, openSettings, updateVersion: offeredStationVersion(now), updateNow, restart, diagnostics };
}

// ---- A page on the station ----------------------------------------------------------

// The stations heard from at this address lately: a page served to a ring
// station's browser comes from the same address as the station's program.
async function stationsAt(db: Db, fromAddress: string, now: number): Promise<Station[]> {
  const address = plainAddress(fromAddress);
  if (!address || address === "unknown") return [];
  const stations = await db.station.findMany({ where: { address } });
  return stations.filter((station) => now - seenAt(station) < 2 * 60 * 1000);
}

export async function isStationAddress(db: Db, fromAddress: string, now = Date.now()): Promise<boolean> {
  return (await stationsAt(db, fromAddress, now)).length > 0;
}

// Asks the station at this address to open its settings screen.
export async function askToOpenSettings(db: Db, fromAddress: string, now = Date.now()): Promise<number> {
  const stations = await stationsAt(db, fromAddress, now);
  if (stations.length === 0) throw new HttpError(404, "This screen is not a ring station, so it has no station settings.");
  for (const station of stations) memory().open.set(station.id, now);
  return POLL_SECONDS;
}

// ---- The desk ------------------------------------------------------------------------

export interface DeskStation {
  id: string;
  name: string;
  address: string;
  version: string;
  firstSeenAt: number;
  lastSeenAt: number;
  connected: boolean;
  status: StationStatus;
  // The screen heard from at the station's address, and what it is.
  screen: { label: string; role: string; rings: number[] } | null;
  // Whether the station has been given the current event code.
  hasEventCode: boolean;
  // A change asked for and not collected yet, in plain words.
  waiting: { rev: number; words: string[]; at: number; by: string } | null;
  // The last change asked for at the desk, in plain words.
  lastChange: { rev: number; words: string[]; at: number; by: string } | null;
  result: StationResult | null;
  // What the station's program can be asked to do from the desk: nothing
  // for one from before these requests.
  can: StationCan[];
  // How its update is going, as it last said.
  update: StationUpdateState | null;
  // Requests from the desk, and whether the station has collected them.
  updateAsked: { at: number; collected: boolean } | null;
  restart: { at: number; collected: boolean; restartedAt: number | null } | null;
  diagnostics: { askedAt: number | null; collected: boolean; at: number | null; bytes: number } | null;
}

// The screen heard from at an address, and what it is.
async function screenAt(db: Db, address: string, codeEpoch: number | null): Promise<DeskStation["screen"]> {
  const joined = joinedAt(address);
  if (!joined || codeEpoch === null || joined.epoch !== codeEpoch) return null;
  const device = await db.device.findUnique({ where: { id: joined.deviceId } });
  if (!device) return null;
  return { label: device.label, role: device.role, rings: device.role === "ring" ? await ringsOf(db, device.id) : [] };
}

// The desk's requests for a station, as the page shows them. Ones not
// collected in time are forgotten.
function requestsFor(stationId: string, now: number): Pick<DeskStation, "updateAsked" | "restart" | "diagnostics"> {
  const keep = memory();
  const update = keep.updateNow.get(stationId);
  if (update && (update.collectedAt === null ? now - update.at >= UPDATE_ASK_MS : now - update.collectedAt >= UPDATE_ASK_MS)) keep.updateNow.delete(stationId);
  const restart = keep.restart.get(stationId);
  if (restart) {
    const over = restart.collectedAt === null ? now - restart.at >= RESTART_ASK_MS : now - (restart.restartedAt ?? restart.collectedAt) >= RESTARTED_SHOWN_MS;
    if (over) keep.restart.delete(stationId);
  }
  const asked = keep.diagnosticsAsked.get(stationId);
  if (asked && asked.collectedAt === null && now - asked.at >= DIAGNOSTICS_ASK_MS) keep.diagnosticsAsked.delete(stationId);
  const updateNow = keep.updateNow.get(stationId);
  const restartNow = keep.restart.get(stationId);
  const askedNow = keep.diagnosticsAsked.get(stationId);
  const report = keep.diagnostics.get(stationId);
  return {
    updateAsked: updateNow ? { at: updateNow.at, collected: updateNow.collectedAt !== null } : null,
    restart: restartNow ? { at: restartNow.at, collected: restartNow.collectedAt !== null, restartedAt: restartNow.restartedAt } : null,
    diagnostics:
      askedNow || report
        ? { askedAt: askedNow?.at ?? null, collected: askedNow ? askedNow.collectedAt !== null : false, at: report?.at ?? null, bytes: report?.bytes ?? 0 }
        : null,
  };
}

export async function listStations(db: Db, now = Date.now()): Promise<DeskStation[]> {
  const [stations, tournament] = await Promise.all([db.station.findMany({ orderBy: [{ name: "asc" }, { firstSeenAt: "asc" }] }), getTournament(db)]);
  const list: DeskStation[] = [];
  for (const station of stations) {
    const screen = await screenAt(db, station.address, tournament?.codeEpoch ?? null);
    const report = memory().reports.get(station.id);
    const wanted = readWanted(station.wanted);
    const change = wanted && station.wantedRev > 0 ? { rev: station.wantedRev, words: describeChange(wanted), at: station.wantedAt?.getTime() ?? 0, by: station.wantedBy } : null;
    list.push({
      id: station.id,
      name: station.name,
      address: station.address,
      version: station.version,
      firstSeenAt: station.firstSeenAt.getTime(),
      lastSeenAt: seenAt(station),
      connected: now - seenAt(station) < CONNECTED_MS,
      status: readStatus(station.status),
      screen,
      hasEventCode: tournament !== null && station.codeHash !== "" && station.codeEpoch === tournament.codeEpoch,
      waiting: station.wantedRev > station.gotRev ? change : null,
      lastChange: change,
      result: readResult(station.result),
      can: report?.can ?? [],
      update: report?.update ?? null,
      ...requestsFor(station.id, now),
    });
  }
  return list;
}

// ---- Stations that do not report here, and other ring screens ------------------------

export interface OtherStation {
  // "old": a ring station from before the poller (0.3.0), known only from
  // its update asks. "screen": a ring screen heard from at an address where
  // no ring station reports (a laptop or a tablet, or a station that has
  // not asked this server for its update yet).
  kind: "old" | "screen";
  key: string;
  name: string;
  address: string;
  version: string;
  seenAt: number;
  // Whether a screen at its address has been heard from in the last two
  // minutes.
  connected: boolean;
  screen: DeskStation["screen"];
}

// Every ring station and ring screen the server knows of that is not in
// the list above: merged by address and name, so a station is shown once.
export async function listOtherStations(db: Db, polling: Pick<DeskStation, "name" | "address">[], now = Date.now()): Promise<OtherStation[]> {
  const tournament = await getTournament(db);
  const epoch = tournament?.codeEpoch ?? null;
  const addresses = new Set(polling.map((station) => station.address).filter(Boolean));
  const names = new Set(polling.map((station) => station.name.toLowerCase()).filter(Boolean));
  const recent = recentJoined(now);
  const liveAt = (address: string) => recent.find((seen) => seen.address === address);
  const others: OtherStation[] = [];
  // Newest report first, so a station that moved address is shown once, at
  // its latest one.
  const reports = [...listUpdateReports()].sort((a, b) => b.seenAt - a.seenAt);
  for (const report of reports) {
    if (addresses.has(report.address) || names.has(report.name.toLowerCase())) continue;
    addresses.add(report.address);
    names.add(report.name.toLowerCase());
    const live = liveAt(report.address);
    others.push({
      kind: "old",
      key: `old-${report.name}-${report.address}`,
      name: report.name,
      address: report.address,
      version: report.version,
      seenAt: Math.max(report.seenAt, live?.at ?? 0),
      connected: live !== undefined,
      screen: await screenAt(db, report.address, epoch),
    });
  }
  for (const seen of recent) {
    if (addresses.has(seen.address) || seen.epoch !== epoch) continue;
    const screen = await screenAt(db, seen.address, epoch);
    // Scorekeeper screens only: overview screens and phones are not ring
    // stations.
    if (!screen || screen.role !== "ring") continue;
    addresses.add(seen.address);
    others.push({ kind: "screen", key: `screen-${seen.address}`, name: screen.label, address: seen.address, version: "", seenAt: seen.at, connected: true, screen });
  }
  return others;
}

// ---- Updates, restarts and diagnostics from the desk ---------------------------------

async function findStation(db: Db, stationId: string): Promise<Station> {
  const station = await db.station.findUnique({ where: { id: stationId } });
  if (!station) throw new HttpError(404, "That ring station is not known here any more. Reload the page.");
  return station;
}

function canDo(stationId: string, what: StationCan): boolean {
  return memory().reports.get(stationId)?.can.includes(what) ?? false;
}

const TOO_OLD = "This station's version cannot be asked to do that from here. Restart it (switch it off and on) when no match is running on its ring, and it updates itself from this server.";

// Asks one station, or every station on an older version than this
// server's ring station update, to look for its update now. The station
// still waits while a match is running on its ring. Returns how many were
// asked.
export async function askToUpdate(db: Db, stationId: string | null, by: string, now = Date.now()): Promise<number> {
  const offered = offeredStationVersion(now);
  if (!offered) throw new HttpError(409, "This server holds no ring station update, so there is nothing to update to. Update the server first.");
  const stations = stationId ? [await findStation(db, stationId)] : await db.station.findMany();
  const behind = stations.filter((station) => station.version && compareVersions(station.version, offered) < 0);
  if (stationId && behind.length === 0) throw new HttpError(409, `That station already has ${offered} or newer.`);
  const able = behind.filter((station) => canDo(station.id, "update-now"));
  if (stationId && able.length === 0) throw new HttpError(409, TOO_OLD);
  if (able.length === 0) throw new HttpError(409, "No station can be asked from here: each one is up to date, or too old to be asked. Restart an older station to update it.");
  for (const station of able) memory().updateNow.set(station.id, { at: now, by: by.slice(0, 60), collectedAt: null });
  return able.length;
}

// Asks a station to restart. Not while a match is running on its ring,
// unless the organiser chose "Restart anyway": then nothing is asked, and
// the answer is the sentence the desk shows beside "Restart anyway" (an
// ordinary answer, not an error, as the desk expects it).
export const RESTART_BUSY = "A match is running on this station's ring. Restarting it now stops the scorekeeper page for about a minute.";
export async function askToRestart(db: Db, stationId: string, by: string, anyway: boolean, now = Date.now()): Promise<{ refused: string | null }> {
  const station = await findStation(db, stationId);
  if (!canDo(station.id, "restart")) throw new HttpError(409, TOO_OLD.replace("and it updates itself from this server.", "by hand."));
  if (!anyway && (await stationBusy(station.address))) return { refused: RESTART_BUSY };
  memory().restart.set(station.id, { at: now, by: by.slice(0, 60), collectedAt: null, restartedAt: null });
  return { refused: null };
}

// Asks a station for a diagnostics report, which it sends within a few
// seconds. Kept in memory only.
export async function askForDiagnostics(db: Db, stationId: string, by: string, now = Date.now()): Promise<void> {
  const station = await findStation(db, stationId);
  if (!canDo(station.id, "diagnostics")) throw new HttpError(409, "This station's version cannot send diagnostics. Update it first.");
  memory().diagnosticsAsked.set(station.id, { at: now, by: by.slice(0, 60), collectedAt: null });
}

// Takes passwords and secrets out of a diagnostics report, and cuts it to
// DIAGNOSTICS_MAX_BYTES. The station does the same before sending; this is
// done again so nothing slips through. keyHash is the SHA-256 of the
// station's key: any 64-letter hex word that hashes to it is the key.
export function redactDiagnostics(raw: string, keyHash = ""): { text: string; cut: boolean } {
  let text = raw.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "");
  // A value after a password-like name anywhere on a line (also after a
  // log line's time, which has colons of its own): "wifi_password=...",
  // "psk: ...".
  text = text.replace(/([A-Za-z0-9_.-]*(password|passwd|passphrase|psk|secret|token)[A-Za-z0-9_.-]*[ \t]*[=:][ \t]*)([^\n]*)$/gim, (_line, name: string, _word, value: string) =>
    value.trim() === "" || value.trim() === "(saved)" ? `${name}${value}` : `${name}(removed)`,
  );
  // The event code's hash.
  text = text.replace(/pbkdf2-sha256\$[0-9]+\$[0-9a-f]+\$[0-9a-f]+/gi, "(removed)");
  if (keyHash) {
    text = text.replace(/\b[0-9a-f]{64}\b/g, (word) => (crypto.createHash("sha256").update(word).digest("hex") === keyHash ? "(removed)" : word));
  }
  const bytes = Buffer.byteLength(text, "utf8");
  if (bytes <= DIAGNOSTICS_MAX_BYTES) return { text, cut: false };
  const note = "\n\n(The report was cut short here: it was longer than 256 KB.)\n";
  const room = DIAGNOSTICS_MAX_BYTES - Buffer.byteLength(note, "utf8");
  // Cut on a whole character.
  const kept = Buffer.from(text, "utf8").subarray(0, room).toString("utf8").replace(/�$/, "");
  return { text: kept + note, cut: true };
}

// A station sends the report it was asked for. Only a station that has
// collected a request, with its own key, and only once per request.
export async function saveDiagnostics(db: Db, input: { id: string; key: string; text: string }, now = Date.now()): Promise<void> {
  if (!/^[0-9a-f]{32}$/.test(input.id) || !/^[0-9a-f]{64}$/.test(input.key)) throw new HttpError(400, "Refused.");
  const station = await db.station.findUnique({ where: { id: input.id } });
  if (!station || !sameKey(input.key, station.keyHash)) throw new HttpError(403, "Refused.");
  const asked = memory().diagnosticsAsked.get(station.id);
  if (!asked || asked.collectedAt === null || now - asked.collectedAt > DIAGNOSTICS_SEND_MS) throw new HttpError(409, "No diagnostics were asked for.");
  memory().diagnosticsAsked.delete(station.id);
  const { text, cut } = redactDiagnostics(input.text, station.keyHash);
  memory().diagnostics.set(station.id, { text, at: now, bytes: Buffer.byteLength(text, "utf8"), cut });
}

// The last diagnostics report from a station, for the desk.
export async function readDiagnostics(db: Db, stationId: string): Promise<{ name: string; text: string; at: number; cut: boolean }> {
  const station = await findStation(db, stationId);
  const report = memory().diagnostics.get(station.id);
  if (!report) throw new HttpError(404, "This station has not sent diagnostics since this server started.");
  return { name: station.name, text: report.text, at: report.at, cut: report.cut };
}

// The organiser asks for a change. A change not collected yet is added to
// rather than replaced, so nothing asked for earlier is lost.
export async function changeStation(db: Db, stationId: string, change: StationChange, by: string, now = Date.now()): Promise<void> {
  const station = await db.station.findUnique({ where: { id: stationId } });
  if (!station) throw new HttpError(404, "That ring station is not known here any more. Reload the page.");
  const waiting = station.wantedRev > station.gotRev ? readWanted(station.wanted) : null;
  const stored: StoredChange = { ...(waiting ?? {}), ...withoutPassword(change) };
  // A Wi-Fi change waiting without its password (lost in a restart) is not
  // kept: it could not be sent.
  const keptPassword = memory().passwords.get(stationId);
  if (!change.wifi && stored.wifi && (!keptPassword || keptPassword.rev !== station.wantedRev)) delete stored.wifi;
  const rev = station.wantedRev + 1;
  await db.station.update({
    where: { id: stationId },
    data: { wanted: JSON.stringify(stored), wantedRev: rev, wantedAt: new Date(now), wantedBy: by.slice(0, 60) },
  });
  if (change.wifi) memory().passwords.set(stationId, { rev, password: change.wifi.password });
  else if (keptPassword && stored.wifi) memory().passwords.set(stationId, { rev, password: keptPassword.password });
}

// Takes back a change the station has not collected yet.
export async function cancelChange(db: Db, stationId: string): Promise<void> {
  const station = await db.station.findUnique({ where: { id: stationId } });
  if (!station) throw new HttpError(404, "That ring station is not known here any more. Reload the page.");
  if (station.wantedRev <= station.gotRev) throw new HttpError(409, "The station has already collected that change.");
  await db.station.update({ where: { id: stationId }, data: { gotRev: station.wantedRev, wanted: "" } });
  memory().passwords.delete(stationId);
}

// Forgets a station, for one that is gone for good. If it asks again, it
// comes back as new.
export async function forgetStation(db: Db, stationId: string): Promise<void> {
  await db.station.deleteMany({ where: { id: stationId } });
  memory().passwords.delete(stationId);
  memory().seen.delete(stationId);
  memory().open.delete(stationId);
  for (const map of [memory().updateNow, memory().restart, memory().diagnosticsAsked, memory().diagnostics, memory().reports]) map.delete(stationId);
}
