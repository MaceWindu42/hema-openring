// Upgrading a data file to this version, which keeps each division's place
// in the tentative schedule: the rings it uses, its bracket's own start and
// the number of people expected.
//
// It starts from the latest fixture, src/test/fixtures/thirteenth-slice.db
// (the made-up tournament on three rings, the first match on ring 1 fought
// and confirmed), which the upgrade takes through the organisers' sign-in
// count and then this layout.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb, getDb } from "./db";
import { runMigrations } from "./migrate";
import { dbFile, migrationsDir } from "./paths";
import { loadSchedule, saveDivisionSchedule } from "./schedule";

const FIXTURE = path.resolve(import.meta.dirname, "../../test/fixtures/thirteenth-slice.db");
const THIRTEENTH_SLICE_LAYOUT = "20261202100000_division_pool_size";
const THIS_LAYOUT = "20261204100000_division_schedule";

beforeEach(async () => {
  await closeDb();
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "scoring-upgrade-fourteenth-"));
  process.env.DATA_DIR = folder;
  fs.copyFileSync(FIXTURE, path.join(folder, "scoring.db"));
});

afterAll(async () => {
  await closeDb();
});

const columnsOf = (handle: Database.Database, table: string) => (handle.prepare(`PRAGMA table_info("${table}")`).all() as { name: string }[]).map((column) => column.name);

describe("upgrading to the schedule's layout", () => {
  it("applies the new layout once, after the sign-in count, and keeps a copy of the file from before", () => {
    const raw = new Database(dbFile(), { readonly: true });
    expect(columnsOf(raw, "Event")).not.toContain("scheduleRings");
    raw.close();
    const report = runMigrations(dbFile(), migrationsDir());
    expect(report.applied).toEqual(["20261203100000_organiser_sign_in", THIS_LAYOUT, "20261205100000_ring_stations", "20261206100000_clock_and_rest_at_ring", "20261207100000_website_link_v11", "20261214100000_rehearsal_division"]);
    expect(report.backupFile).toBe(path.join(path.dirname(dbFile()), "backups", `before-upgrade-from-${THIRTEENTH_SLICE_LAYOUT}.db`));
    expect(runMigrations(dbFile(), migrationsDir())).toEqual({ applied: [], backupFile: null });
  });

  it("loses no row and changes no value, and leaves every division's schedule unset", async () => {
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
    expect(was.Event.rows.length).toBeGreaterThan(0);

    await getDb();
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
      expect(after.prepare(`SELECT DISTINCT "scheduleRings", "bracketStartTime", "expectedEntrants" FROM "Event"`).all()).toEqual([
        { scheduleRings: "", bracketStartTime: "", expectedEntrants: null },
      ]);
      expect(after.pragma("foreign_key_check")).toEqual([]);
      expect(after.pragma("integrity_check")).toEqual([{ integrity_check: "ok" }]);
    } finally {
      after.close();
    }
  });

  it("gives an upgraded event a schedule that can be changed", async () => {
    const db = await getDb();
    const data = await loadSchedule(db);
    expect(data.divisions.length).toBeGreaterThan(0);
    expect(data.schedule.days[0].items.length).toBe(data.divisions.length);
    const first = data.divisions[0];
    await saveDivisionSchedule(db, first.id, { rings: [2], expected: 16 });
    const again = await loadSchedule(db);
    expect(again.divisions[0]).toMatchObject({ rings: [2], expected: 16 });
  });
});
