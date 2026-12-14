// Upgrading a data file to this version, which can make a rehearsal
// division (see rehearsal.ts): a division and its made-up fighters are
// marked as the rehearsal and left out of everything public.
//
// It starts from the latest fixture, src/test/fixtures/seventeenth-slice.db:
// the sixteenth (the made-up tournament on three rings, the first match on
// ring 1 fought and confirmed, a website link set up) taken through the
// website link 1.1 layout, the layout of the version before this one. The
// upgrade adds a column to Event and one to Person and touches nothing
// else: no division and nobody is part of a rehearsal. The match scored on
// ring 1 the old way still counts for the guide's Rehearsal step.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { guideSteps } from "@/lib/guide";
import { closeDb, getDb } from "./db";
import { loadDeskData } from "./desk";
import { runMigrations } from "./migrate";
import { dbFile, migrationsDir } from "./paths";
import { forgetPublicBody, loadPublicState } from "./public-state";
import { makeRehearsal, removeRehearsal } from "./rehearsal";

const FIXTURE = path.resolve(import.meta.dirname, "../../test/fixtures/seventeenth-slice.db");
const SEVENTEENTH_SLICE_LAYOUT = "20261207100000_website_link_v11";
const THIS_LAYOUT = "20261214100000_rehearsal_division";
const T = Date.UTC(2026, 11, 14, 9, 0, 0);

beforeEach(async () => {
  await closeDb();
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "scoring-upgrade-eighteenth-"));
  process.env.DATA_DIR = folder;
  fs.copyFileSync(FIXTURE, path.join(folder, "scoring.db"));
  forgetPublicBody();
});

afterAll(async () => {
  await closeDb();
});

const columnsOf = (handle: Database.Database, table: string) => (handle.prepare(`PRAGMA table_info("${table}")`).all() as { name: string }[]).map((column) => column.name);

describe("upgrading to the rehearsal division's layout", () => {
  it("really starts from the website link 1.1 layout, with a match confirmed on ring 1", () => {
    const raw = new Database(dbFile(), { readonly: true });
    try {
      const applied = (raw.prepare(`SELECT "name" FROM "_app_migrations" ORDER BY "name"`).all() as { name: string }[]).map((row) => row.name);
      expect(applied[applied.length - 1]).toBe(SEVENTEENTH_SLICE_LAYOUT);
      expect(columnsOf(raw, "Event")).not.toContain("rehearsal");
      expect(columnsOf(raw, "Person")).not.toContain("rehearsal");
      expect(columnsOf(raw, "WebsiteLink")).toContain("scheduleRefused");
      expect(raw.prepare(`SELECT COUNT(*) AS n FROM "Match" WHERE "status" = 'finished'`).get()).toEqual({ n: 1 });
    } finally {
      raw.close();
    }
  });

  it("applies the new layout once, and keeps a copy of the file from before", () => {
    const report = runMigrations(dbFile(), migrationsDir());
    expect(report.applied).toEqual([THIS_LAYOUT]);
    expect(report.backupFile).toBe(path.join(path.dirname(dbFile()), "backups", `before-upgrade-from-${SEVENTEENTH_SLICE_LAYOUT}.db`));
    expect(fs.existsSync(report.backupFile as string)).toBe(true);
    expect(runMigrations(dbFile(), migrationsDir())).toEqual({ applied: [], backupFile: null });
  });

  it("loses no row and changes no value, and nothing is part of a rehearsal", async () => {
    const before = new Database(dbFile(), { readonly: true });
    const tables = ["Match", "Exchange", "Penalty", "Person", "Entry", "GearCheck", "Event", "EventDay", "DayCheckIn", "Pool", "Ring", "Device", "DeviceRing", "Staff", "Tournament", "RuleSet", "Logo", "Look", "LinkObject", "Station", "WebsiteLink"];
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
    expect(was.Person.rows.length).toBeGreaterThan(0);

    await getDb();
    await closeDb();

    const after = new Database(dbFile(), { readonly: true });
    try {
      for (const table of tables) {
        let rows = after.prepare(`SELECT ${was[table].list} FROM "${table}" ORDER BY ${was[table].order}`).all() as { id?: string }[];
        // A newer version adds its own newer bundled rule sets beside the
        // old ones; every old row is still there, unchanged.
        if (table === "RuleSet") {
          const old = new Set((was[table].rows as { id: string }[]).map((row) => row.id));
          rows = rows.filter((row) => old.has(row.id ?? ""));
        }
        expect(rows, table).toEqual(was[table].rows);
      }
      expect(after.prepare(`SELECT COUNT(*) AS n FROM "Event" WHERE "rehearsal" <> 0`).get()).toEqual({ n: 0 });
      expect(after.prepare(`SELECT COUNT(*) AS n FROM "Person" WHERE "rehearsal" <> 0`).get()).toEqual({ n: 0 });
      expect(after.pragma("foreign_key_check")).toEqual([]);
      expect(after.pragma("integrity_check")).toEqual([{ integrity_check: "ok" }]);
    } finally {
      after.close();
    }
  });

  it("keeps counting the match scored on ring 1 the old way, and can make and remove a rehearsal", async () => {
    const db = await getDb();
    const data = await loadDeskData(db, "desk", T);
    expect(data.rehearsal).toEqual({ ringsWithResult: [1], division: null });
    expect(data.guide.rehearsedRings).toEqual([]);
    const step = guideSteps(data).find((item) => item.id === "rehearsal");
    expect(step?.detail).toMatch(/1 of 3 rings/);

    const before = await loadPublicState(db, T);
    await makeRehearsal(db);
    forgetPublicBody();
    expect(await loadPublicState(db, T)).toEqual(before);
    expect((await loadDeskData(db, "desk", T)).rehearsal.division?.rings).toHaveLength(3);
    await removeRehearsal(db);
    expect(await db.event.count({ where: { rehearsal: true } })).toBe(0);
  });
});
