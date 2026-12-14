// Upgrading a data file made by the thirteenth version of the app (pools of
// about 6 per division, release 0.3.0) to this one, which keeps a sign-in
// count for each organiser so that a changed password, a reset or a removal
// signs that person out everywhere.
//
// src/test/fixtures/thirteenth-slice.db is the twelfth fixture (the made-up
// tournament on three rings, the first match on ring 1 fought and
// confirmed) upgraded and written out by the thirteenth version's own code,
// before the layout was changed. Its one organiser was signed in before the
// upgrade, and must still be signed in after it.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { organiserFromToken } from "./auth";
import { closeDb, getDb } from "./db";
import { loadDeskData } from "./desk";
import { runMigrations } from "./migrate";
import { changeOwnPassword } from "./organisers";
import { dbFile, migrationsDir } from "./paths";
import { getSecret } from "./secret";
import { signToken } from "./tokens";

const FIXTURE = path.resolve(import.meta.dirname, "../../test/fixtures/thirteenth-slice.db");
const THIRTEENTH_SLICE_LAYOUT = "20261202100000_division_pool_size";
const THIS_LAYOUT = "20261203100000_organiser_sign_in";

beforeEach(async () => {
  await closeDb();
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "scoring-upgrade-thirteenth-"));
  process.env.DATA_DIR = folder;
  fs.copyFileSync(FIXTURE, path.join(folder, "scoring.db"));
});

afterAll(async () => {
  await closeDb();
});

const columnsOf = (handle: Database.Database, table: string) => (handle.prepare(`PRAGMA table_info("${table}")`).all() as { name: string }[]).map((column) => column.name);

describe("the thirteenth-version data file", () => {
  it("really is in the thirteenth version's layout", () => {
    const raw = new Database(dbFile(), { readonly: true });
    try {
      const applied = (raw.prepare(`SELECT "name" FROM "_app_migrations" ORDER BY "name"`).all() as { name: string }[]).map((row) => row.name);
      expect(applied).toHaveLength(17);
      expect(applied[applied.length - 1]).toBe(THIRTEENTH_SLICE_LAYOUT);
      expect(columnsOf(raw, "Event")).toContain("poolSize");
      expect(columnsOf(raw, "Staff")).not.toContain("signInEpoch");
      expect(raw.prepare(`SELECT COUNT(*) AS "count" FROM "Staff"`).get()).toEqual({ count: 1 });
      expect(raw.prepare(`SELECT COUNT(*) AS "count" FROM "Match" WHERE "status" = 'finished'`).get()).toEqual({ count: 1 });
    } finally {
      raw.close();
    }
  });
});

describe("upgrading it", () => {
  it("applies the new layout once, and keeps a copy of the file from before", () => {
    const report = runMigrations(dbFile(), migrationsDir());
    expect(report.applied).toEqual([THIS_LAYOUT, "20261204100000_division_schedule", "20261205100000_ring_stations", "20261206100000_clock_and_rest_at_ring", "20261207100000_website_link_v11", "20261214100000_rehearsal_division"]);
    expect(report.backupFile).toBe(path.join(path.dirname(dbFile()), "backups", `before-upgrade-from-${THIRTEENTH_SLICE_LAYOUT}.db`));
    expect(runMigrations(dbFile(), migrationsDir())).toEqual({ applied: [], backupFile: null });
  });

  it("loses no row and changes no value, and starts every organiser's sign-in count at 0", async () => {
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
      expect(after.prepare(`SELECT DISTINCT "signInEpoch" FROM "Staff"`).all()).toEqual([{ signInEpoch: 0 }]);
      expect(after.pragma("foreign_key_check")).toEqual([]);
      expect(after.pragma("integrity_check")).toEqual([{ integrity_check: "ok" }]);
    } finally {
      after.close();
    }
  });

  it("keeps the organiser signed in with a cookie from before, until the password is changed", async () => {
    const raw = new Database(dbFile(), { readonly: true });
    const staff = raw.prepare(`SELECT "id", "name" FROM "Staff"`).get() as { id: string; name: string };
    raw.close();
    // A cookie as the thirteenth version made it: no sign-in count in it.
    const before = signToken({ t: "org", id: staff.id, exp: Date.now() + 60_000 }, getSecret());

    const db = await getDb();
    expect(await organiserFromToken(before)).toMatchObject({ id: staff.id, name: staff.name });
    const desk = await loadDeskData(db, "desk");
    expect(desk.divisions.length).toBeGreaterThan(0);

    // The fixture's password is the test helpers' made-up one.
    await changeOwnPassword(db, staff.id, { current: "correct horse battery", password: "a new made-up password" });
    expect(await organiserFromToken(before)).toBeNull();
  });
});
