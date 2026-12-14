// Upgrading a data file made by the tenth version of the app (the "Next
// step" guide) to this one, which runs an event over several days.
//
// src/test/fixtures/tenth-slice.db is a real data file written by the
// tenth version's own code, before the layout was changed, with the
// made-up tournament loaded on three rings and:
//   Oscar Whitlow checked in, and Oscar's and Rowan Pike's gear passed
//   the open division drawn into two pools, its pool matches on the rings
//   the guide's "rings" step ticked
//   the first pool match fought and confirmed on 21 November 2026
// An older file upgrades to one day, dated the day of its first match,
// with every division on it, and carries on exactly as before.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { FIRST_DAY_ID, localDate } from "@/lib/event-days";
import { guideSteps } from "@/lib/guide";
import { closeDb, getDb, type Db } from "./db";
import { loadCheckIn } from "./check-in";
import { loadDayContext } from "./days";
import { loadDeskData } from "./desk";
import { runMigrations } from "./migrate";
import { dbFile, migrationsDir } from "./paths";
import { loadBoardState } from "./ring-state";

const FIXTURE = path.resolve(import.meta.dirname, "../../test/fixtures/tenth-slice.db");
const TENTH_SLICE_LAYOUT = "20261129100000_next_step_guide";
const THIS_LAYOUT = "20261130100000_event_days";

let db: Db;

beforeEach(async () => {
  await closeDb();
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "scoring-upgrade-tenth-"));
  process.env.DATA_DIR = folder;
  fs.copyFileSync(FIXTURE, path.join(folder, "scoring.db"));
});

afterAll(async () => {
  await closeDb();
});

const columnsOf = (handle: Database.Database, table: string) => (handle.prepare(`PRAGMA table_info("${table}")`).all() as { name: string }[]).map((column) => column.name);

describe("the tenth-version data file", () => {
  it("really is in the tenth version's layout", () => {
    const raw = new Database(dbFile(), { readonly: true });
    try {
      const applied = (raw.prepare(`SELECT "name" FROM "_app_migrations" ORDER BY "name"`).all() as { name: string }[]).map((row) => row.name);
      expect(applied).toHaveLength(14);
      expect(applied[applied.length - 1]).toBe(TENTH_SLICE_LAYOUT);
      expect(columnsOf(raw, "Event")).not.toContain("dayId");
      expect(raw.prepare(`SELECT COUNT(*) AS "count" FROM "sqlite_master" WHERE "name" = 'EventDay'`).get()).toEqual({ count: 0 });
      expect(raw.prepare(`SELECT COUNT(*) AS "count" FROM "Match" WHERE "status" = 'finished'`).get()).toEqual({ count: 1 });
    } finally {
      raw.close();
    }
  });
});

describe("upgrading it", () => {
  it("applies the new layout once, and keeps a copy of the file from before", () => {
    const report = runMigrations(dbFile(), migrationsDir());
    expect(report.applied).toEqual([THIS_LAYOUT, "20261201100000_event_time_zone", "20261202100000_division_pool_size", "20261203100000_organiser_sign_in", "20261204100000_division_schedule", "20261205100000_ring_stations", "20261206100000_clock_and_rest_at_ring", "20261207100000_website_link_v11", "20261214100000_rehearsal_division"]);
    expect(report.backupFile).toBe(path.join(path.dirname(dbFile()), "backups", `before-upgrade-from-${TENTH_SLICE_LAYOUT}.db`));
    expect(runMigrations(dbFile(), migrationsDir())).toEqual({ applied: [], backupFile: null });
  });

  it("loses no row and changes no value", async () => {
    const before = new Database(dbFile(), { readonly: true });
    const tables = ["Match", "Exchange", "Penalty", "Person", "Entry", "GearCheck", "Event", "Pool", "Ring", "Device", "DeviceRing", "Staff", "Tournament", "RuleSet", "Logo", "Look", "LinkObject"];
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
      // The new columns take their defaults: no division has a day of its
      // own, nothing is chosen as the running day, gear is not checked
      // again each day.
      expect(after.prepare(`SELECT DISTINCT "dayId", "bracketDayId", "startTime" FROM "Event"`).all()).toEqual([{ dayId: null, bracketDayId: null, startTime: "" }]);
      expect(after.prepare(`SELECT "currentDayId", "currentDayOn", "gearEachDay" FROM "Tournament"`).all()).toEqual([{ currentDayId: null, currentDayOn: "", gearEachDay: 0 }]);
      expect(after.prepare(`SELECT DISTINCT "gearDayId" FROM "Entry"`).all()).toEqual([{ gearDayId: "" }]);
      expect(after.prepare(`SELECT COUNT(*) AS "count" FROM "DayCheckIn"`).get()).toEqual({ count: 0 });
      expect(after.pragma("foreign_key_check")).toEqual([]);
      expect(after.pragma("integrity_check")).toEqual([{ integrity_check: "ok" }]);
    } finally {
      after.close();
    }
  });

  it("gives the event one day, dated the day of its first match, with every division on it", async () => {
    db = await getDb();
    const days = await db.eventDay.findMany();
    // The first match was fought at 10:15 on 21 November 2026 (UTC), so the
    // day is that date in this computer's time.
    expect(days).toEqual([expect.objectContaining({ id: FIRST_DAY_ID, date: localDate(Date.UTC(2026, 10, 21, 10, 15)), label: "", rings: "", hallCloses: "" })]);
    const context = await loadDayContext(db);
    expect(context.days).toHaveLength(1);
    expect(context.current.dayId).toBe(FIRST_DAY_ID);
    const desk = await loadDeskData(db, "desk");
    expect(desk.days.list).toHaveLength(1);
    expect(new Set(desk.divisions.map((division) => division.dayId))).toEqual(new Set([FIRST_DAY_ID]));
    // Starting again adds no second day.
    await closeDb();
    db = await getDb();
    expect(await db.eventDay.count()).toBe(1);
  });

  it("keeps check-in, the draw, the guide and the rings exactly as they were", async () => {
    db = await getDb();
    const desk = await loadDeskData(db, "desk");
    expect(desk.guide.ticked).toEqual(["rings"]);
    const steps = guideSteps(desk);
    expect(steps.find((step) => step.id === "demo-division:draw")?.state).toBe("done");
    expect(steps.find((step) => step.id === "demo-division:poolMatches")?.state).toBe("done");
    expect(desk.fighters.find((fighter) => fighter.name === "Oscar Whitlow")).toMatchObject({ checkedIn: true, checkedInDays: [FIRST_DAY_ID] });
    expect(desk.fighters.find((fighter) => fighter.name === "Yuki Tanabe")).toMatchObject({ checkedIn: false, checkedInDays: [] });
    const checkIn = await loadCheckIn(db);
    expect(checkIn.days).toHaveLength(1);
    expect(checkIn.people.find((person) => person.name === "Oscar Whitlow")?.checkedIn).toBe(true);
    expect(checkIn.people).toHaveLength(12);
    // Every ring still offers every match waiting on it.
    for (const ring of desk.rings) {
      const waiting = await db.match.count({ where: { status: "queued", startedAt: null, ring: { number: ring.number } } });
      expect(ring.status.waiting, `ring ${ring.number}`).toBe(waiting);
    }
    expect((await loadBoardState(db, 1))?.current).not.toBeNull();
  });
});
