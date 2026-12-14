// Putting a backup back from the desk (Settings, Backup, Restore from a
// backup), with no commands at the server.
//
// Two steps. First the organiser uploads the file: it is written straight
// to a temporary file in the data folder (never held in memory whole),
// checked, and described: the event's name and dates, when the backup was
// made, what is in it and its data version. Nothing changes yet. Then the
// organiser types the current event's code and presses Restore, and the
// files are swapped while the app runs (swapDataFile in db.ts):
//
//   1. every request that wants the data file waits; requests already under
//      way get a moment to finish, then the connection is closed and every
//      saved entry is moved from scoring.db-wal into scoring.db;
//   2. scoring.db (with its -wal file, if anything was left in it) is
//      renamed to scoring-before-restore-DATE-TIME.db, the safety copy, and
//      the stale -shm file is removed;
//   3. the uploaded file is renamed to scoring.db;
//   4. the data file is opened as at a start, which upgrades an older backup.
//      If that fails, the swap is undone and the old file opened again.
//
// Renames within one folder are instant and all or nothing, so at every
// moment there is a whole data file in place, and the old one is never
// copied over or deleted.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { eventZone } from "@/lib/event-days";
import { getTournament } from "./auth";
import { backupStamp, makeStandalone } from "./backup";
import { checkpointNow, getDb, swapDataFile, type Db } from "./db";
import { normaliseCode } from "./desk";
import { forgetDivisionMemo } from "./division-data";
import { HttpError } from "./http";
import { dataDir, migrationsDir } from "./paths";
import { forgetPublicBody, forgetPublicTimes } from "./public-state";
import { websiteLinkAfterRestore } from "./website-link/sender";

// The largest backup accepted. The data file of a try-out with three rings
// and thirty matches is under 200 KB, and a long weekend with hundreds of
// fighters and thousands of matches stays well under 50 MB.
export const RESTORE_MAX_BYTES = 200 * 1024 * 1024;
export const TOO_LARGE = "That file is larger than 200 MB, which is far more than any OpenRing backup. Check it is the right file.";

const UPLOAD_PREFIX = "restore-upload-";
const SAFETY_PREFIX = "scoring-before-restore-";
const SQLITE_HEADER = Buffer.from("SQLite format 3\0", "latin1");

// Files in the data folder, which is only known when the app runs: the
// "turbopackIgnore" notes keep the build tool from tracing them (see
// paths.ts).
const inData = (name: string) => path.join(/*turbopackIgnore: true*/ dataDir(), name);
const exists = (file: string) => fs.existsSync(/*turbopackIgnore: true*/ file);
const rename = (from: string, to: string) => fs.renameSync(/*turbopackIgnore: true*/ from, /*turbopackIgnore: true*/ to);
const remove = (file: string) => fs.rmSync(/*turbopackIgnore: true*/ file, { force: true });

export const NOT_A_BACKUP = "That file is not an OpenRing backup. Choose a file made with Download a backup copy (its name starts with openring-backup).";
export const DAMAGED = "That backup is damaged and cannot be put back. Try another copy, for example the one from the break before.";
export const NEWER = "That backup was made by a newer version of OpenRing than this server has. Update the server first, then put the backup back.";
export const WRONG_CODE = "That is not the current event's code. Type the event code shown on Settings, Event.";
export const UPLOAD_GONE = "That upload is no longer waiting. Choose the backup file again.";

// ---------------------------------------------------------------------------
// What a backup holds
// ---------------------------------------------------------------------------

export interface BackupSummary {
  fileName: string;
  eventName: string;
  // The event's days, "2026-12-13", in order. Empty for a backup from a
  // version before event days.
  dates: string[];
  // When the backup was made, from its file name, in the event's own time
  // ("2026-12-13" and "21:46"). Null when the file was renamed.
  madeAt: { date: string; time: string } | null;
  // The newest change in it, as a time, for when the name does not say.
  newestChangeAt: number | null;
  // The backup's time zone, to show those times in.
  zone: string;
  divisions: number;
  people: number;
  finishedMatches: number;
  // How many data file upgrades it has had, and how many this server has.
  dataVersion: number;
  serverDataVersion: number;
  // Organiser sign-in names in it, and whether the organiser asking stays
  // signed in after the restore (the same sign-in is in the backup).
  organisers: string[];
  staysSignedIn: boolean;
  // Screens that had entered the code when the backup was made, and
  // whether its event code is the current one.
  screens: number;
  eventCode: string;
  sameCode: boolean;
}

// What is going on in the current data, for the warnings on the confirm step.
export interface CurrentState {
  eventName: string;
  // Rings with a match being scored right now.
  ringsScoring: number[];
}

export interface CheckedUpload {
  upload: string;
  backup: BackupSummary;
  current: CurrentState;
}

export interface RestoreResult {
  backup: BackupSummary;
  // The name of the safety copy in the data folder.
  safetyCopy: string;
  upgraded: boolean;
}

function knownMigrations(): string[] {
  return fs
    .readdirSync(/*turbopackIgnore: true*/ migrationsDir(), { withFileTypes: true })
    .filter((item) => item.isDirectory() && exists(path.join(/*turbopackIgnore: true*/ migrationsDir(), item.name, "migration.sql")))
    .map((item) => item.name)
    .sort();
}

function columnsOf(db: Database.Database, table: string): Set<string> {
  return new Set((db.prepare(`PRAGMA table_info("${table.replace(/"/g, '""')}")`).all() as { name: string }[]).map((row) => row.name));
}

// A time from the data file: Prisma keeps them as milliseconds or as text.
function timeOf(value: unknown): number | null {
  if (typeof value === "number" || typeof value === "bigint") {
    const ms = Number(value);
    return Number.isFinite(ms) && ms > 0 ? ms : null;
  }
  if (typeof value === "string" && value) {
    const ms = /^\d+$/.test(value) ? Number(value) : Date.parse(value.includes("T") || value.endsWith("Z") ? value : `${value.replace(" ", "T")}Z`);
    return Number.isFinite(ms) && ms > 0 ? ms : null;
  }
  return null;
}

// "openring-backup-2026-12-13-21-46.db", as the desk names a download.
export function madeAtFromName(fileName: string): { date: string; time: string } | null {
  const found = /(\d{4})-(\d{2})-(\d{2})-(\d{2})-(\d{2})(?:\s*\(\d+\))?\.(?:db|sqlite3?)$/i.exec(fileName.trim());
  if (!found) return null;
  const [, year, month, day, hour, minute] = found;
  if (Number(month) < 1 || Number(month) > 12 || Number(day) < 1 || Number(day) > 31 || Number(hour) > 23 || Number(minute) > 59) return null;
  return { date: `${year}-${month}-${day}`, time: `${hour}:${minute}` };
}

// Checks a backup file and says what is in it. Throws an HttpError with
// plain words when it is not a backup, is damaged or is too new. "asking"
// is the organiser's sign-in (staff id and sign-in epoch).
//
// The file is also made a single file in the classic mode, so that nothing
// needs to sit beside it when it is renamed into place.
export function inspectBackup(file: string, options: { fileName?: string; asking?: { id: string; epoch: number } | null; currentCode?: string; fallbackZone?: string } = {}): BackupSummary {
  const head = Buffer.alloc(SQLITE_HEADER.length);
  const handle = fs.openSync(/*turbopackIgnore: true*/ file, "r");
  let read = 0;
  try {
    read = fs.readSync(handle, head, 0, head.length, 0);
  } finally {
    fs.closeSync(handle);
  }
  if (read < head.length || !head.equals(SQLITE_HEADER)) throw new HttpError(400, NOT_A_BACKUP);

  let db: Database.Database;
  try {
    db = new Database(file, { fileMustExist: true, timeout: 1000 });
  } catch {
    throw new HttpError(400, DAMAGED);
  }
  try {
    let tables: Set<string>;
    try {
      // Nothing written into the file may run code while it is checked.
      db.pragma("trusted_schema = OFF");
      db.pragma("journal_mode = DELETE");
      const ok = db.pragma("integrity_check", { simple: true });
      if (ok !== "ok") throw new HttpError(400, DAMAGED);
      const kinds = db.prepare(`SELECT "type", "name" FROM sqlite_master`).all() as { type: string; name: string }[];
      // OpenRing's data file has no triggers or views.
      if (kinds.some((row) => row.type === "trigger" || row.type === "view")) throw new HttpError(400, NOT_A_BACKUP);
      tables = new Set(kinds.filter((row) => row.type === "table").map((row) => row.name));
    } catch (error) {
      if (error instanceof HttpError) throw error;
      throw new HttpError(400, DAMAGED);
    }
    for (const needed of ["_app_migrations", "Tournament", "Staff", "Event", "Person", "Match"]) {
      if (!tables.has(needed)) throw new HttpError(400, NOT_A_BACKUP);
    }

    try {
      const known = knownMigrations();
      const applied = (db.prepare(`SELECT "name" FROM "_app_migrations"`).all() as { name: string }[]).map((row) => row.name);
      if (applied.length === 0) throw new HttpError(400, NOT_A_BACKUP);
      const knownSet = new Set(known);
      if (applied.some((name) => !knownSet.has(name))) throw new HttpError(400, NEWER);

      const tournamentColumns = columnsOf(db, "Tournament");
      const tournament = db.prepare(`SELECT * FROM "Tournament" WHERE "id" = 'main'`).get() as Record<string, unknown> | undefined;
      if (!tournament) throw new HttpError(400, "That backup was made before an event was set up, so there is nothing in it to put back.");
      const zone = eventZone(tournamentColumns.has("timeZone") ? String(tournament.timeZone ?? "") : "", options.fallbackZone);

      const dates = tables.has("EventDay")
        ? [...new Set((db.prepare(`SELECT "date" FROM "EventDay"`).all() as { date: string }[]).map((row) => row.date))].filter((date) => /^\d{4}-\d{2}-\d{2}$/.test(date)).sort()
        : [];

      const count = (sql: string) => Number((db.prepare(sql).get() as { n: number | bigint }).n);
      const newest = [
        tables.has("Exchange") ? (db.prepare(`SELECT MAX("receivedAt") AS t FROM "Exchange"`).get() as { t: unknown }).t : null,
        (db.prepare(`SELECT MAX("finishedAt") AS t FROM "Match"`).get() as { t: unknown }).t,
        (db.prepare(`SELECT MAX("createdAt") AS t FROM "Person"`).get() as { t: unknown }).t,
        tournamentColumns.has("updatedAt") ? tournament.updatedAt : null,
      ]
        .map(timeOf)
        .filter((value): value is number => value !== null);

      const staffColumns = columnsOf(db, "Staff");
      const staff = db.prepare(`SELECT * FROM "Staff" ORDER BY "name"`).all() as Record<string, unknown>[];
      const epochOf = (row: Record<string, unknown>) => (staffColumns.has("signInEpoch") ? Number(row.signInEpoch ?? 0) : 0);
      const asking = options.asking;
      const staysSignedIn = !!asking && staff.some((row) => row.id === asking.id && epochOf(row) === asking.epoch);

      const eventCode = String(tournament.eventCode ?? "");
      const codeEpoch = tournamentColumns.has("codeEpoch") ? Number(tournament.codeEpoch ?? 1) : null;
      const screens =
        tables.has("Device") && codeEpoch !== null
          ? count(`SELECT COUNT(*) AS n FROM "Device" WHERE "codeEpoch" = ${codeEpoch}`)
          : tables.has("Device")
            ? count(`SELECT COUNT(*) AS n FROM "Device"`)
            : 0;

      return {
        fileName: options.fileName ?? "",
        eventName: String(tournament.name ?? ""),
        dates,
        madeAt: options.fileName ? madeAtFromName(options.fileName) : null,
        newestChangeAt: newest.length > 0 ? Math.max(...newest) : null,
        zone,
        divisions: count(`SELECT COUNT(*) AS n FROM "Event"`),
        people: count(`SELECT COUNT(*) AS n FROM "Person"`),
        finishedMatches: count(`SELECT COUNT(*) AS n FROM "Match" WHERE "status" = 'finished'`),
        dataVersion: applied.length,
        serverDataVersion: known.length,
        organisers: staff.map((row) => String(row.name ?? "")).filter(Boolean).slice(0, 20),
        staysSignedIn,
        screens,
        eventCode,
        sameCode: options.currentCode !== undefined && normaliseCode(eventCode) === options.currentCode,
      };
    } catch (error) {
      if (error instanceof HttpError) throw error;
      // A table missing a column every version has, or a page that cannot
      // be read: it is not a backup that can be put back.
      throw new HttpError(400, DAMAGED);
    }
  } finally {
    db.close();
  }
}

// ---------------------------------------------------------------------------
// The upload
// ---------------------------------------------------------------------------

const UPLOAD_ID = /^[0-9a-f]{24}$/;

function uploadFile(id: string): string {
  return inData(`${UPLOAD_PREFIX}${id}.db`);
}

function removeQuietly(file: string): void {
  for (const each of [file, `${file}-journal`, `${file}-wal`, `${file}-shm`]) remove(each);
}

// Removes uploads still waiting: only one is kept at a time.
export function removeUploads(): void {
  let names: string[] = [];
  try {
    names = fs.readdirSync(/*turbopackIgnore: true*/ dataDir());
  } catch {
    return;
  }
  for (const name of names) {
    if (name.startsWith(UPLOAD_PREFIX) && /\.db(-journal|-wal|-shm)?$/.test(name)) remove(inData(name));
  }
}

// Writes an upload to a new file in the data folder as it arrives, and
// returns its id. Stops, and leaves nothing behind, once it is over
// maxBytes.
export async function receiveUpload(body: ReadableStream<Uint8Array> | null, maxBytes = RESTORE_MAX_BYTES): Promise<string> {
  if (!body) throw new HttpError(400, "Choose a backup file first.");
  fs.mkdirSync(/*turbopackIgnore: true*/ dataDir(), { recursive: true });
  removeUploads();
  const id = crypto.randomBytes(12).toString("hex");
  const target = uploadFile(id);
  const handle = await fs.promises.open(/*turbopackIgnore: true*/ target, "wx");
  let total = 0;
  let kept = false;
  try {
    const reader = body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw new HttpError(413, TOO_LARGE);
      }
      await handle.write(value);
    }
    if (total === 0) throw new HttpError(400, "That file is empty.");
    // On the storage before anything relies on it.
    await handle.sync();
    kept = true;
  } finally {
    await handle.close();
    if (!kept) removeQuietly(target);
  }
  return id;
}

function stagedUpload(id: string): string {
  if (!UPLOAD_ID.test(id)) throw new HttpError(400, UPLOAD_GONE);
  const file = uploadFile(id);
  if (!exists(file)) throw new HttpError(400, UPLOAD_GONE);
  return file;
}

export function cancelUpload(id: string): void {
  if (UPLOAD_ID.test(id)) removeQuietly(uploadFile(id));
}

// ---------------------------------------------------------------------------
// Checking and restoring
// ---------------------------------------------------------------------------

export async function currentState(db: Db): Promise<CurrentState> {
  const tournament = await getTournament(db);
  const live = await db.match.findMany({ where: { status: "queued", startedAt: { not: null } }, select: { ring: { select: { number: true } } } });
  return {
    eventName: tournament?.name ?? "",
    ringsScoring: [...new Set(live.map((match) => match.ring.number))].sort((a, b) => a - b),
  };
}

async function askingStaff(db: Db, staffId: string): Promise<{ id: string; epoch: number } | null> {
  const staff = await db.staff.findUnique({ where: { id: staffId }, select: { id: true, signInEpoch: true } });
  return staff ? { id: staff.id, epoch: staff.signInEpoch } : null;
}

// Checks an upload that has arrived and says what is in it. A file that is
// refused is removed straight away.
export async function checkUpload(id: string, input: { fileName: string; staffId: string }): Promise<CheckedUpload> {
  const file = stagedUpload(id);
  const db = await getDb();
  const tournament = await getTournament(db);
  try {
    const backup = inspectBackup(file, {
      fileName: input.fileName,
      asking: await askingStaff(db, input.staffId),
      currentCode: tournament?.eventCode,
      fallbackZone: eventZone(tournament?.timeZone),
    });
    return { upload: id, backup, current: await currentState(db) };
  } catch (error) {
    removeQuietly(file);
    throw error;
  }
}

interface Flags {
  __openringRestoring?: boolean;
}
const flags = globalThis as unknown as Flags;

// The safety copy's name, in the event's own time, never one already there.
function safetyName(now: number, zone: string): string {
  const stamp = backupStamp(now, zone);
  for (let n = 1; ; n += 1) {
    const name = `${SAFETY_PREFIX}${stamp}${n === 1 ? "" : `-${n}`}.db`;
    if (!exists(inData(name))) return name;
  }
}

// Puts the upload in place of the data file. The organiser must type the
// current event's code.
export async function restoreUpload(id: string, input: { eventCode: string; fileName: string; staffId: string; now?: number }): Promise<RestoreResult> {
  if (flags.__openringRestoring) throw new HttpError(409, "A backup is being put back already. Wait a moment, then reload the page.");
  flags.__openringRestoring = true;
  try {
    const file = stagedUpload(id);
    const db = await getDb();
    const tournament = await getTournament(db);
    if (!tournament) throw new HttpError(409, "The event has not been set up yet.");
    if (!input.eventCode.trim() || normaliseCode(input.eventCode) !== tournament.eventCode) throw new HttpError(400, WRONG_CODE);
    const zone = eventZone(tournament.timeZone);
    // Checked again: the file is the one just put back.
    let backup: BackupSummary;
    try {
      backup = inspectBackup(file, { fileName: input.fileName, asking: await askingStaff(db, input.staffId), currentCode: tournament.eventCode, fallbackZone: zone });
    } catch (error) {
      removeQuietly(file);
      throw error;
    }
    const safetyCopy = safetyName(input.now ?? Date.now(), zone);
    const safety = inData(safetyCopy);

    const swapped = swapDataFile((dataFile) => {
      // Everything saved moves from the -wal file into the data file. If
      // something is still left in the -wal file, it goes with the safety
      // copy under the matching name, so nothing is lost either way.
      checkpointNow(dataFile);
      const hadData = exists(dataFile);
      const putBack = () => {
        for (const extra of ["-wal", "-journal"]) {
          if (exists(`${safety}${extra}`)) rename(`${safety}${extra}`, `${dataFile}${extra}`);
        }
        if (hadData) rename(safety, dataFile);
      };
      if (hadData) rename(dataFile, safety);
      try {
        // The helper files belong to the old file: they go with it, or
        // are removed, before the new file takes its name.
        for (const extra of ["-wal", "-journal"]) {
          if (!exists(`${dataFile}${extra}`)) continue;
          if (hadData) rename(`${dataFile}${extra}`, `${safety}${extra}`);
          else remove(`${dataFile}${extra}`);
        }
        remove(`${dataFile}-shm`);
        rename(file, dataFile);
      } catch (error) {
        // Back as it was.
        putBack();
        throw error;
      }
      return () => {
        // The backup could not be opened: the old file goes back.
        for (const extra of ["-wal", "-shm", "-journal"]) remove(`${dataFile}${extra}`);
        if (exists(dataFile)) rename(dataFile, file);
        putBack();
      };
    });
    try {
      await swapped;
    } catch (error) {
      console.error("[data] A backup could not be put back:", error);
      removeQuietly(file);
      throw new HttpError(500, "That backup could not be opened or brought up to date, so it was not put back. The event is as it was before.");
    }

    // The safety copy as one file that opens anywhere.
    try {
      makeStandalone(safety);
    } catch (error) {
      console.warn(`[data] The safety copy ${safety} was kept as it was: ${error instanceof Error ? error.message : String(error)}`);
    }
    forgetPublicBody();
    forgetPublicTimes();
    forgetDivisionMemo();
    websiteLinkAfterRestore();
    removeUploads();
    console.log(`[data] A backup (${backup.fileName || "no name"}) was put back. The data file from before is at ${safety}`);
    return { backup, safetyCopy, upgraded: backup.dataVersion < backup.serverDataVersion };
  } finally {
    flags.__openringRestoring = false;
  }
}
