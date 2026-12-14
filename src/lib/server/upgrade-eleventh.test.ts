// Upgrading a data file made by the eleventh version of the app (events over
// several days) to this one, which keeps the event's time zone.
//
// src/test/fixtures/eleventh-slice.db is a real data file written by the
// eleventh version's own code, before the layout was changed, with the
// made-up tournament loaded on three rings and:
//   everyone checked in with their gear passed
//   a second day, with the empty "Open" division on it from 09:30
//   the first match on ring 1 fought and confirmed on 21 November 2026
// An older file has no time zone: it carries on in the server's own zone,
// exactly as before, until the organiser chooses one.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb, getDb, type Db } from "./db";
import { loadDayContext, setCurrentDay } from "./days";
import { loadDeskData, updateSettings } from "./desk";
import { runMigrations } from "./migrate";
import { dbFile, migrationsDir } from "./paths";
import { loadBoardState } from "./ring-state";

const FIXTURE = path.resolve(import.meta.dirname, "../../test/fixtures/eleventh-slice.db");
const ELEVENTH_SLICE_LAYOUT = "20261130100000_event_days";
const THIS_LAYOUT = "20261201100000_event_time_zone";

let db: Db;

beforeEach(async () => {
  await closeDb();
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "scoring-upgrade-eleventh-"));
  process.env.DATA_DIR = folder;
  fs.copyFileSync(FIXTURE, path.join(folder, "scoring.db"));
});

afterAll(async () => {
  await closeDb();
});

const columnsOf = (handle: Database.Database, table: string) => (handle.prepare(`PRAGMA table_info("${table}")`).all() as { name: string }[]).map((column) => column.name);

describe("the eleventh-version data file", () => {
  it("really is in the eleventh version's layout", () => {
    const raw = new Database(dbFile(), { readonly: true });
    try {
      const applied = (raw.prepare(`SELECT "name" FROM "_app_migrations" ORDER BY "name"`).all() as { name: string }[]).map((row) => row.name);
      expect(applied).toHaveLength(15);
      expect(applied[applied.length - 1]).toBe(ELEVENTH_SLICE_LAYOUT);
      expect(columnsOf(raw, "Tournament")).not.toContain("timeZone");
      expect(raw.prepare(`SELECT COUNT(*) AS "count" FROM "EventDay"`).get()).toEqual({ count: 2 });
      expect(raw.prepare(`SELECT COUNT(*) AS "count" FROM "Match" WHERE "status" = 'finished'`).get()).toEqual({ count: 1 });
    } finally {
      raw.close();
    }
  });
});

describe("upgrading it", () => {
  it("applies the new layout once, and keeps a copy of the file from before", () => {
    const report = runMigrations(dbFile(), migrationsDir());
    expect(report.applied).toEqual([THIS_LAYOUT, "20261202100000_division_pool_size", "20261203100000_organiser_sign_in", "20261204100000_division_schedule", "20261205100000_ring_stations", "20261206100000_clock_and_rest_at_ring", "20261207100000_website_link_v11", "20261214100000_rehearsal_division"]);
    expect(report.backupFile).toBe(path.join(path.dirname(dbFile()), "backups", `before-upgrade-from-${ELEVENTH_SLICE_LAYOUT}.db`));
    expect(runMigrations(dbFile(), migrationsDir())).toEqual({ applied: [], backupFile: null });
  });

  it("loses no row and changes no value, and leaves the time zone empty", async () => {
    const before = new Database(dbFile(), { readonly: true });
    const tables = ["Match", "Exchange", "Penalty", "Person", "Entry", "GearCheck", "Event", "EventDay", "DayCheckIn", "Pool", "Ring", "Device", "DeviceRing", "Staff", "Tournament", "RuleSet", "Logo", "Look", "LinkObject"];
    const was = Object.fromEntries(
      tables.map((table) => {
        const columns = columnsOf(before, table);
        const list = columns.map((column) => `"${column}"`).join(", ");
        const order = columns.includes("id") ? `"id"` : list;
        return [table, { list, order, rows: before.prepare(`SELECT ${list} FROM "${table}" ORDER BY ${order}`).all() }];
      }),
    );
    before.close();
    expect(was.Match.rows.length).toBeGreaterThan(10);

    db = await getDb();
    await closeDb();

    const after = new Database(dbFile(), { readonly: true });
    try {
      for (const table of tables) {
        let rows = after.prepare(`SELECT ${was[table].list} FROM "${table}" ORDER BY ${was[table].order}`).all() as { id?: string }[];
        // A newer version of the app adds its own newer bundled rule sets
        // beside the old ones (such as the versions that average pool
        // rankings). Every old row is still there, unchanged, so a
        // division made before keeps ranking by totals.
        if (table === "RuleSet") {
          const old = new Set((was[table].rows as { id: string }[]).map((row) => row.id));
          rows = rows.filter((row) => old.has(row.id ?? ""));
        }
        expect(rows, table).toEqual(was[table].rows);
      }
      expect(after.prepare(`SELECT "timeZone" FROM "Tournament"`).all()).toEqual([{ timeZone: "" }]);
      expect(after.pragma("foreign_key_check")).toEqual([]);
      expect(after.pragma("integrity_check")).toEqual([{ integrity_check: "ok" }]);
    } finally {
      after.close();
    }
  });

  it("keeps its days and rings, and takes a time zone from the organiser", async () => {
    db = await getDb();
    const context = await loadDayContext(db);
    expect(context.days).toHaveLength(2);
    const desk = await loadDeskData(db, "desk");
    expect(desk.tournament.timeZone).toBe("");
    expect(desk.days.list).toHaveLength(2);
    // The fixture's days are in November 2026: once both have passed, the
    // running day is the last one, so the first day is chosen as running
    // before looking at ring 1's match, which is on it.
    await setCurrentDay(db, context.days[0].id);
    expect((await loadBoardState(db, 1))?.current).not.toBeNull();
    await updateSettings(db, { timeZone: "Pacific/Auckland" });
    expect((await loadDeskData(db, "desk")).tournament.timeZone).toBe("Pacific/Auckland");
  });
});
