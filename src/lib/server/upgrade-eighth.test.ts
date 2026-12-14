// Upgrading a data file made by the eighth version of the app (the website
// link, 0.1.1) to this one, which checks gear again at the ring.
//
// src/test/fixtures/eighth-slice.db is a real data file written by the
// eighth version's own code, before the layout was changed, with the
// made-up tournament loaded on three rings and:
//   Kaveh Darzi checked in with his gear passed in the open division
//   Ines Carvalho's gear marked as needing a fix, with a private note
//   the open division drawn into two pools on rings 1 and 2, its pool
//   matches on the rings, and the first match on ring 1 under way (red 3)
//   one screen set as ring 1
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { loadCheckIn } from "./check-in";
import { closeDb, getDb, type Db } from "./db";
import { loadDeskData } from "./desk";
import { loadDivisionView } from "./divisions";
import { runMigrations } from "./migrate";
import { dbFile, migrationsDir } from "./paths";
import { receiveEntries } from "./receive";
import { loadBoardState, loadRingSnapshot } from "./ring-state";

const FIXTURE = path.resolve(import.meta.dirname, "../../test/fixtures/eighth-slice.db");
const EIGHTH_SLICE_LAYOUT = "20261127100000_website_link";
const THIS_LAYOUT = "20261128100000_gear_at_ring";

let db: Db;

beforeEach(async () => {
  await closeDb();
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "scoring-upgrade-eighth-"));
  process.env.DATA_DIR = folder;
  fs.copyFileSync(FIXTURE, path.join(folder, "scoring.db"));
});

afterAll(async () => {
  await closeDb();
});

const columnsOf = (handle: Database.Database, table: string) => (handle.prepare(`PRAGMA table_info("${table}")`).all() as { name: string }[]).map((column) => column.name);
const tablesOf = (handle: Database.Database) => (handle.prepare(`SELECT "name" FROM sqlite_master WHERE type = 'table'`).all() as { name: string }[]).map((row) => row.name);

describe("the eighth-version data file", () => {
  it("really is in the eighth version's layout", () => {
    const raw = new Database(dbFile(), { readonly: true });
    try {
      const applied = (raw.prepare(`SELECT "name" FROM "_app_migrations" ORDER BY "name"`).all() as { name: string }[]).map((row) => row.name);
      expect(applied).toHaveLength(12);
      expect(applied[applied.length - 1]).toBe(EIGHTH_SLICE_LAYOUT);
      expect(columnsOf(raw, "Event")).toContain("websiteDivisionId");
      expect(columnsOf(raw, "Event")).not.toContain("gearAtRing");
      expect(columnsOf(raw, "Entry")).not.toContain("gearHeld");
      expect(tablesOf(raw)).not.toContain("GearCheck");
    } finally {
      raw.close();
    }
  });
});

describe("upgrading it", () => {
  it("applies the new layout once, and keeps a copy of the file from before", () => {
    const report = runMigrations(dbFile(), migrationsDir());
    expect(report.applied).toEqual([THIS_LAYOUT, "20261129100000_next_step_guide", "20261130100000_event_days", "20261201100000_event_time_zone", "20261202100000_division_pool_size", "20261203100000_organiser_sign_in", "20261204100000_division_schedule", "20261205100000_ring_stations", "20261206100000_clock_and_rest_at_ring", "20261207100000_website_link_v11", "20261214100000_rehearsal_division"]);
    expect(report.backupFile).toBe(path.join(path.dirname(dbFile()), "backups", `before-upgrade-from-${EIGHTH_SLICE_LAYOUT}.db`));
    expect(runMigrations(dbFile(), migrationsDir())).toEqual({ applied: [], backupFile: null });
  });

  it("loses no row and changes no value, and checks gear at the door only", async () => {
    const before = new Database(dbFile(), { readonly: true });
    const tables = ["Match", "Exchange", "Penalty", "Person", "Entry", "Event", "Pool", "Ring", "Device", "DeviceRing", "Staff", "Tournament", "RuleSet", "Logo", "Look", "LinkObject"];
    const was = Object.fromEntries(
      tables.map((table) => {
        const columns = columnsOf(before, table);
        const list = columns.map((column) => `"${column}"`).join(", ");
        const order = columns.includes("id") ? `"id"` : list;
        return [table, { list, order, rows: before.prepare(`SELECT ${list} FROM "${table}" ORDER BY ${order}`).all() }];
      }),
    );
    before.close();
    expect(was.Match.rows.length).toBeGreaterThan(5);
    expect(JSON.stringify(was.Entry.rows)).toContain("PRIVATE-GEAR-NOTE");

    db = await getDb();
    await closeDb();

    const after = new Database(dbFile(), { readonly: true });
    try {
      for (const table of tables) {
        let rows = after.prepare(`SELECT ${was[table].list} FROM "${table}" ORDER BY ${was[table].order}`).all() as { id?: string }[];
        // A newer version of the app adds its own newer bundled rule sets
        // beside the old ones. Every old row is still there, unchanged.
        if (table === "RuleSet") {
          const old = new Set((was[table].rows as { id: string }[]).map((row) => row.id));
          rows = rows.filter((row) => old.has(row.id ?? ""));
        }
        expect(rows, table).toEqual(was[table].rows);
      }
      expect(after.prepare(`SELECT DISTINCT "gearAtRing", "gearEveryMatch" FROM "Event"`).all()).toEqual([{ gearAtRing: "none", gearEveryMatch: 0 }]);
      expect(after.prepare(`SELECT DISTINCT "gearHeld", "gearCheckedBy", "gearCheckedWhere", "gearRingPassedAt" FROM "Entry"`).all()).toEqual([
        { gearHeld: 0, gearCheckedBy: "", gearCheckedWhere: "", gearRingPassedAt: null },
      ]);
      expect(after.prepare(`SELECT COUNT(*) AS "count" FROM "GearCheck"`).get()).toEqual({ count: 0 });
      expect(after.pragma("foreign_key_check")).toEqual([]);
      expect(after.pragma("integrity_check")).toEqual([{ integrity_check: "ok" }]);
    } finally {
      after.close();
    }
  });

  it("keeps check-in and gear as they were, with nothing asked at the ring", async () => {
    db = await getDb();
    const checkIn = await loadCheckIn(db);
    expect(checkIn.divisions.map((division) => division.gearAtRing)).toEqual(["none", "none", "none"]);
    const ines = checkIn.people.find((person) => person.name === "Ines Carvalho")?.entries.find((entry) => entry.divisionId === "demo-division");
    expect(ines).toMatchObject({ gear: "needsFixing", gearNote: "PRIVATE-GEAR-NOTE mask strap", gearHeld: false, history: [] });
    const kaveh = checkIn.people.find((person) => person.name === "Kaveh Darzi");
    expect(kaveh?.checkedIn).toBe(true);
    for (const ring of [1, 2, 3]) {
      const snapshot = await loadRingSnapshot(db, ring);
      expect(snapshot?.matches.every((match) => match.gear === null)).toBe(true);
    }
    const desk = await loadDeskData(db, "desk");
    expect(desk.gearHolds).toEqual([]);
    expect(desk.divisions.map((division) => division.gearAtRing)).toEqual(["none", "none", "none"]);
    expect((await loadDivisionView(db, "demo-division", "desk")).checkIn).toMatchObject({ gearAtRing: "none" });
  });

  it("carries on the match under way on ring 1", async () => {
    db = await getDb();
    const board = await loadBoardState(db, 1);
    expect(board?.current).toMatchObject({ started: true, score: { red: 3, blue: 0 }, gearCheck: false });
    const matchId = board?.current?.id as string;
    const verdicts = await receiveEntries(db, {
      ringNumber: 1,
      deviceId: null,
      sentAt: 1_000,
      entries: [
        { id: "upgrade-eighth-1", matchId, kind: "clock_stop", clockMs: 9_000, createdAt: 1_000 },
        { id: "upgrade-eighth-2", matchId, kind: "result", clockMs: 9_000, createdAt: 1_000 },
      ],
    });
    expect(verdicts.map((verdict) => verdict.status)).toEqual(["accepted", "accepted"]);
    // Another match on ring 1 starts with no gear check, as before.
    const next = await db.match.findFirstOrThrow({ where: { ring: { number: 1 }, status: "queued" }, orderBy: { position: "asc" } });
    expect(next.id).not.toBe(matchId);
    const start = await receiveEntries(db, {
      ringNumber: 1,
      deviceId: null,
      sentAt: 2_000,
      entries: [{ id: "upgrade-eighth-3", matchId: next.id, kind: "clock_start", clockMs: 0, createdAt: 2_000 }],
      now: 2_000,
    });
    expect(start).toEqual([{ status: "accepted" }]);
  });
});
