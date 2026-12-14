// Upgrading a data file to this version, which adds the ring stations
// whose settings the desk can change.
//
// It starts from the latest fixture, src/test/fixtures/fourteenth-slice.db:
// the thirteenth version's made-up tournament (three rings, the first match
// on ring 1 fought and confirmed) taken through the organisers' sign-in
// count and the schedule's layout, the layout of the version before this
// one. The upgrade adds one table and touches nothing else.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb, getDb } from "./db";
import { runMigrations } from "./migrate";
import { dbFile, migrationsDir } from "./paths";
import { changeStation, forgetStationMemory, listStations, stationPoll } from "./stations";

const FIXTURE = path.resolve(import.meta.dirname, "../../test/fixtures/fourteenth-slice.db");
const FOURTEENTH_SLICE_LAYOUT = "20261204100000_division_schedule";
const THIS_LAYOUT = "20261205100000_ring_stations";

beforeEach(async () => {
  await closeDb();
  forgetStationMemory();
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "scoring-upgrade-fifteenth-"));
  process.env.DATA_DIR = folder;
  fs.copyFileSync(FIXTURE, path.join(folder, "scoring.db"));
});

afterAll(async () => {
  await closeDb();
});

const tablesOf = (handle: Database.Database) => (handle.prepare(`SELECT "name" FROM sqlite_master WHERE type = 'table'`).all() as { name: string }[]).map((row) => row.name);
const columnsOf = (handle: Database.Database, table: string) => (handle.prepare(`PRAGMA table_info("${table}")`).all() as { name: string }[]).map((column) => column.name);

describe("upgrading to the ring stations' layout", () => {
  it("really starts from the schedule's layout", () => {
    const raw = new Database(dbFile(), { readonly: true });
    try {
      const applied = (raw.prepare(`SELECT "name" FROM "_app_migrations" ORDER BY "name"`).all() as { name: string }[]).map((row) => row.name);
      expect(applied[applied.length - 1]).toBe(FOURTEENTH_SLICE_LAYOUT);
      expect(tablesOf(raw)).not.toContain("Station");
      expect(columnsOf(raw, "Event")).toContain("scheduleRings");
    } finally {
      raw.close();
    }
  });

  it("applies the new layout once, and keeps a copy of the file from before", () => {
    const report = runMigrations(dbFile(), migrationsDir());
    expect(report.applied).toEqual([THIS_LAYOUT, "20261206100000_clock_and_rest_at_ring", "20261207100000_website_link_v11", "20261214100000_rehearsal_division"]);
    expect(report.backupFile).toBe(path.join(path.dirname(dbFile()), "backups", `before-upgrade-from-${FOURTEENTH_SLICE_LAYOUT}.db`));
    expect(fs.existsSync(report.backupFile as string)).toBe(true);
    expect(runMigrations(dbFile(), migrationsDir())).toEqual({ applied: [], backupFile: null });
  });

  it("loses no row and changes no value, and starts with no ring stations", async () => {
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
    expect(was.Match.rows.length).toBeGreaterThan(0);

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
      expect(tablesOf(after)).toContain("Station");
      expect((after.prepare(`SELECT COUNT(*) AS n FROM "Station"`).get() as { n: number }).n).toBe(0);
      expect(after.pragma("foreign_key_check")).toEqual([]);
      expect(after.pragma("integrity_check")).toEqual([{ integrity_check: "ok" }]);
    } finally {
      after.close();
    }
  });

  it("lets an upgraded event take a ring station and change its settings", async () => {
    const db = await getDb();
    const station = { id: "d".repeat(32), key: "e".repeat(64), name: "ring1", version: "0.4.0" };
    await stationPoll(db, station, "10.0.0.31");
    await changeStation(db, station.id, { tv: "off" }, "Avery");
    const answer = await stationPoll(db, station, "10.0.0.31");
    expect(answer.settings).toEqual({ rev: 1, lines: { tv: "off" } });
    const [listed] = await listStations(db);
    expect(listed).toMatchObject({ name: "ring1", address: "10.0.0.31", waiting: { rev: 1 } });
  });
});
