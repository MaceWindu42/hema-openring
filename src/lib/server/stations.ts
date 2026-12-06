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
// The event code. A station's own settings screen asks for the code of the
// event it last joined. So that it can check it with no server, the
// server gives each station a salted hash of the event code
// (pbkdf2-sha256, so a short code is slow to guess from it), but only once
// the station has joined: when a screen admitted with the current code
// has been heard from at the station's address. The station keeps the
// last one it was given.
//
// Opening the station's settings screen from a page the server serves (the
// ring start page): such a page cannot reach the station's own helper,
// which only answers pages that are files on the station and know its
// token, and a page from the server cannot open a file on the station
// either. So the page asks the server (POST /api/station/open-settings),
// which marks every station at the page's own address, and the station
// sees the mark the next time it asks (within a few seconds) and opens its
// settings screen itself. A page can only do this for the address it is
// at, and the settings screen still asks for the event code before
// anything changes.
import crypto from "node:crypto";
import type { Station } from "@/generated/prisma/client";
import { describeChange, stationLines, withoutPassword, type StationChange, type StoredChange } from "@/lib/station-settings";
import { getTournament } from "./auth";
import type { Db } from "./db";
import { normaliseCode } from "./desk";
import { ringsOf } from "./devices";
import { HttpError } from "./http";
import { joinedAt } from "./presence";
import { plainAddress } from "./updates";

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

export interface PollInput {
  id: string;
  key: string;
  name: string;
  version: string;
  status?: Partial<StationStatus>;
  got?: number;
  result?: { rev: string; ok: boolean; text: string };
}

export interface PollAnswer {
  pollSeconds: number;
  settings: { rev: number; lines: Record<string, string> } | null;
  eventCode: string | null;
  openSettings: boolean;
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

interface Memory {
  seen: Map<string, number>;
  passwords: Map<string, { rev: number; password: string }>;
  open: Map<string, number>;
  // "station id|event code" to the hash it gave: a quick way to tell the
  // code is still the one hashed, without working the hash out again.
  codes: Map<string, string>;
}

const holder = globalThis as unknown as { __openringStationMemory?: Memory };

function memory(): Memory {
  holder.__openringStationMemory ??= { seen: new Map(), passwords: new Map(), open: new Map(), codes: new Map() };
  return holder.__openringStationMemory;
}

// Forgets everything kept in memory. For tests, and as a server restart.
export function forgetStationMemory(): void {
  holder.__openringStationMemory = undefined;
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

  return { pollSeconds: POLL_SECONDS, settings, eventCode, openSettings };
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
}

export async function listStations(db: Db, now = Date.now()): Promise<DeskStation[]> {
  const [stations, tournament] = await Promise.all([db.station.findMany({ orderBy: [{ name: "asc" }, { firstSeenAt: "asc" }] }), getTournament(db)]);
  const list: DeskStation[] = [];
  for (const station of stations) {
    const joined = joinedAt(station.address);
    let screen: DeskStation["screen"] = null;
    if (joined && tournament && joined.epoch === tournament.codeEpoch) {
      const device = await db.device.findUnique({ where: { id: joined.deviceId } });
      if (device) screen = { label: device.label, role: device.role, rings: device.role === "ring" ? await ringsOf(db, device.id) : [] };
    }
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
    });
  }
  return list;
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
}
