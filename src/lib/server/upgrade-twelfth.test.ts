// Upgrading a data file made by the twelfth version of the app (the event's
// time zone, release 0.2.0) to this one, which keeps about how many people
// each division wants in a pool.
//
// src/test/fixtures/twelfth-slice.db is a real data file written by the
// twelfth version's own code, before the layout was changed, with the
// made-up tournament loaded on three rings and:
//   everyone checked in with their gear passed, no rest time, and no
//   division checking gear at the ring
//   the first match on ring 1 fought and confirmed
// Every division already in an older file wants pools of about 6.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb, getDb, type Db } from "./db";
import { loadDeskData } from "./desk";
import { loadDivisionView } from "./divisions";
import { runMigrations } from "./migrate";
import { dbFile, migrationsDir } from "./paths";

const FIXTURE = path.resolve(import.meta.dirname, "../../test/fixtures/twelfth-slice.db");
const TWELFTH_SLICE_LAYOUT = "20261201100000_event_time_zone";
const THIS_LAYOUT = "20261202100000_division_pool_size";

let db: Db;

beforeEach(async () => {
  await closeDb();
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "scoring-upgrade-twelfth-"));
  process.env.DATA_DIR = folder;
  fs.copyFileSync(FIXTURE, path.join(folder, "scoring.db"));
});

afterAll(async () => {
  await closeDb();
});

const columnsOf = (handle: Database.Database, table: string) => (handle.prepare(`PRAGMA table_info("${table}")`).all() as { name: string }[]).map((column) => column.name);

describe("the twelfth-version data file", () => {
  it("really is in the twelfth version's layout", () => {
    const raw = new Database(dbFile(), { readonly: true });
    try {
      const applied = (raw.prepare(`SELECT "name" FROM "_app_migrations" ORDER BY "name"`).all() as { name: string }[]).map((row) => row.name);
      expect(applied).toHaveLength(16);
      expect(applied[applied.length - 1]).toBe(TWELFTH_SLICE_LAYOUT);
      expect(columnsOf(raw, "Event")).not.toContain("poolSize");
      expect(raw.prepare(`SELECT COUNT(*) AS "count" FROM "Match" WHERE "status" = 'finished'`).get()).toEqual({ count: 1 });
    } finally {
      raw.close();
    }
  });
});

describe("upgrading it", () => {
  it("applies the new layout once, and keeps a copy of the file from before", () => {
    const report = runMigrations(dbFile(), migrationsDir());
    expect(report.applied).toEqual([THIS_LAYOUT, "20261203100000_organiser_sign_in", "20261204100000_division_schedule", "20261205100000_ring_stations", "20261206100000_clock_and_rest_at_ring", "20261207100000_website_link_v11", "20261214100000_rehearsal_division"]);
    expect(report.backupFile).toBe(path.join(path.dirname(dbFile()), "backups", `before-upgrade-from-${TWELFTH_SLICE_LAYOUT}.db`));
    expect(runMigrations(dbFile(), migrationsDir())).toEqual({ applied: [], backupFile: null });
  });

  it("loses no row and changes no value, and gives every division pools of about 6", async () => {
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
      const sizes = after.prepare(`SELECT DISTINCT "poolSize" FROM "Event"`).all();
      expect(sizes).toEqual([{ poolSize: 6 }]);
      expect(after.pragma("foreign_key_check")).toEqual([]);
      expect(after.pragma("integrity_check")).toEqual([{ integrity_check: "ok" }]);
    } finally {
      after.close();
    }
  });

  it("opens the desk and each division page, which offer pools of about 6", async () => {
    db = await getDb();
    const desk = await loadDeskData(db, "desk");
    expect(desk.divisions.length).toBeGreaterThan(0);
    for (const division of desk.divisions) {
      const view = await loadDivisionView(db, division.id, "desk");
      expect(view.poolSize).toBe(6);
    }
  });
});
