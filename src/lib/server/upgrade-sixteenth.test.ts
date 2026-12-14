// Upgrading a data file to this version, which keeps how the event writes
// clock times (12-hour or 24-hour) and which matches a ring started before
// a fighter's rest was over.
//
// It starts from the latest fixture, src/test/fixtures/fifteenth-slice.db:
// the fourteenth's made-up tournament (three rings, the first match on
// ring 1 fought and confirmed) taken through the ring stations' layout,
// the layout of the version before this one. The upgrade adds three
// columns and touches nothing else: the event writes times on the 12-hour
// clock, and no match was started early.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb, getDb } from "./db";
import { loadDeskData, putMatchOnNow, updateSettings } from "./desk";
import { runMigrations } from "./migrate";
import { dbFile, migrationsDir } from "./paths";

const FIXTURE = path.resolve(import.meta.dirname, "../../test/fixtures/fifteenth-slice.db");
const FIFTEENTH_SLICE_LAYOUT = "20261205100000_ring_stations";
const THIS_LAYOUT = "20261206100000_clock_and_rest_at_ring";

beforeEach(async () => {
  await closeDb();
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "scoring-upgrade-sixteenth-"));
  process.env.DATA_DIR = folder;
  fs.copyFileSync(FIXTURE, path.join(folder, "scoring.db"));
});

afterAll(async () => {
  await closeDb();
});

const columnsOf = (handle: Database.Database, table: string) => (handle.prepare(`PRAGMA table_info("${table}")`).all() as { name: string }[]).map((column) => column.name);

describe("upgrading to the clock times' layout", () => {
  it("really starts from the ring stations' layout", () => {
    const raw = new Database(dbFile(), { readonly: true });
    try {
      const applied = (raw.prepare(`SELECT "name" FROM "_app_migrations" ORDER BY "name"`).all() as { name: string }[]).map((row) => row.name);
      expect(applied[applied.length - 1]).toBe(FIFTEENTH_SLICE_LAYOUT);
      expect(columnsOf(raw, "Tournament")).not.toContain("hour24");
      expect(columnsOf(raw, "Match")).not.toContain("restWaivedRing");
    } finally {
      raw.close();
    }
  });

  it("applies the new layout once, and keeps a copy of the file from before", () => {
    const report = runMigrations(dbFile(), migrationsDir());
    expect(report.applied).toEqual([THIS_LAYOUT, "20261207100000_website_link_v11", "20261214100000_rehearsal_division"]);
    expect(report.backupFile).toBe(path.join(path.dirname(dbFile()), "backups", `before-upgrade-from-${FIFTEENTH_SLICE_LAYOUT}.db`));
    expect(fs.existsSync(report.backupFile as string)).toBe(true);
    expect(runMigrations(dbFile(), migrationsDir())).toEqual({ applied: [], backupFile: null });
  });

  it("loses no row and changes no value, writes times on the 12-hour clock and has no match started early", async () => {
    const before = new Database(dbFile(), { readonly: true });
    const tables = ["Match", "Exchange", "Penalty", "Person", "Entry", "GearCheck", "Event", "EventDay", "DayCheckIn", "Pool", "Ring", "Device", "DeviceRing", "Staff", "Tournament", "RuleSet", "Logo", "Look", "LinkObject", "Station"];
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
      expect(after.prepare(`SELECT DISTINCT "hour24" FROM "Tournament"`).all()).toEqual([{ hour24: 0 }]);
      expect(after.prepare(`SELECT COUNT(*) AS n FROM "Match" WHERE "restWaivedRing" IS NOT NULL OR "restWaivedAt" IS NOT NULL`).get()).toEqual({ n: 0 });
      expect(after.pragma("foreign_key_check")).toEqual([]);
      expect(after.pragma("integrity_check")).toEqual([{ integrity_check: "ok" }]);
    } finally {
      after.close();
    }
  });

  it("lets an upgraded event choose the 24-hour clock, and a ring start a resting fighter's match", async () => {
    const db = await getDb();
    expect((await loadDeskData(db, "desk")).tournament.hour24).toBe(false);
    await updateSettings(db, { hour24: true });
    expect((await loadDeskData(db, "desk")).tournament.hour24).toBe(true);

    // Whoever fought ring 1's confirmed match rests: find one of their
    // waiting matches on another ring and start it there anyway.
    // Its result is moved to a minute ago, so the rest is now.
    const fought = await db.match.findFirstOrThrow({ where: { status: "finished", startedAt: { not: null } }, orderBy: { finishedAt: "desc" } });
    const now = Date.now();
    await db.match.update({ where: { id: fought.id }, data: { finishedAt: new Date(now - 60_000) } });
    await db.tournament.update({ where: { id: "main" }, data: { restSeconds: 300 } });
    const waiting = await db.match.findFirst({
      where: { status: "queued", startedAt: null, OR: [{ redFighterId: { in: [fought.redFighterId, fought.blueFighterId] } }, { blueFighterId: { in: [fought.redFighterId, fought.blueFighterId] } }] },
      include: { ring: true, red: true, blue: true },
    });
    expect(waiting).not.toBeNull();
    if (!waiting) return;
    await expect(putMatchOnNow(db, waiting.id, { ringNumber: waiting.ring.number }, now)).resolves.toMatch(/before the rest is over/);
    const activity = (await loadDeskData(db, "desk", now)).activity;
    expect(activity.find((item) => item.kind === "restWaived")?.text).toBe(`Ring ${waiting.ring.number} started ${waiting.red.name} against ${waiting.blue.name} before the rest was over`);
  });
});
