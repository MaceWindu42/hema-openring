// Upgrading a data file made by the sixth version of the app (double
// elimination, but no check-in, gear checks, withdrawals with a reason, day
// planner or rest time) to this one.
//
// src/test/fixtures/sixth-slice.db is a real data file written by the sixth
// version's own code, before the layout was changed, with the made-up
// tournament loaded on three rings and:
//   scorecards up for 5 seconds
//   the made-up women's division (7 people) made a double elimination
//   bracket on ring 2 with ring 3 for its closing matches, four of its
//   matches finished
//   one more person, Sable Quill, entered in the longsword division by the
//   import and then withdrawn by it, before the draw
//   the longsword division drawn into two pools on rings 1 and 2, two pool
//   matches finished and one under way: blue 3, red 0
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { stageMatches, view } from "@/test/division-helpers";
import { closeDb, getDb, type Db } from "./db";
import { loadDeskData } from "./desk";
import { runMigrations } from "./migrate";
import { dbFile, migrationsDir } from "./paths";
import { receiveEntries } from "./receive";
import { loadBoardState } from "./ring-state";

const FIXTURE = path.resolve(import.meta.dirname, "../../test/fixtures/sixth-slice.db");
const SIXTH_SLICE_LAYOUT = "20261125100000_double_elimination";
const THIS_LAYOUT = "20261126100000_check_in_withdrawals_and_rest";
const SEVENTH_LAYOUT = "20261127100000_website_link";
const OPEN = "demo-division";
const WOMENS = "demo-division-2";

let db: Db;

beforeEach(async () => {
  await closeDb();
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "scoring-upgrade-sixth-"));
  process.env.DATA_DIR = folder;
  fs.copyFileSync(FIXTURE, path.join(folder, "scoring.db"));
});

afterAll(async () => {
  await closeDb();
});

const columnsOf = (handle: Database.Database, table: string) => (handle.prepare(`PRAGMA table_info("${table}")`).all() as { name: string }[]).map((column) => column.name);

describe("the sixth-version data file", () => {
  it("really is in the sixth version's layout", () => {
    const raw = new Database(dbFile(), { readonly: true });
    try {
      const applied = (raw.prepare(`SELECT "name" FROM "_app_migrations" ORDER BY "name"`).all() as { name: string }[]).map((row) => row.name);
      expect(applied).toHaveLength(10);
      expect(applied[applied.length - 1]).toBe(SIXTH_SLICE_LAYOUT);
      expect(columnsOf(raw, "Match")).toContain("bracketPart");
      expect(columnsOf(raw, "Person")).not.toContain("checkedIn");
      expect(columnsOf(raw, "Entry")).not.toContain("gearStatus");
      expect(columnsOf(raw, "Tournament")).not.toContain("restSeconds");
    } finally {
      raw.close();
    }
  });
});

describe("upgrading it", () => {
  it("applies the new layout once, and keeps a copy of the file from before", () => {
    const report = runMigrations(dbFile(), migrationsDir());
    expect(report.applied).toEqual([THIS_LAYOUT, SEVENTH_LAYOUT, "20261128100000_gear_at_ring", "20261129100000_next_step_guide", "20261130100000_event_days", "20261201100000_event_time_zone", "20261202100000_division_pool_size", "20261203100000_organiser_sign_in", "20261204100000_division_schedule", "20261205100000_ring_stations", "20261206100000_clock_and_rest_at_ring", "20261207100000_website_link_v11", "20261214100000_rehearsal_division"]);
    expect(report.backupFile).toBe(path.join(path.dirname(dbFile()), "backups", `before-upgrade-from-${SIXTH_SLICE_LAYOUT}.db`));
    expect(runMigrations(dbFile(), migrationsDir())).toEqual({ applied: [], backupFile: null });
  });

  it("loses no row and changes no value, and counts everyone as checked in with gear passed and no rest time", async () => {
    const before = new Database(dbFile(), { readonly: true });
    const tables = ["Match", "Exchange", "Penalty", "Person", "Entry", "Event", "Pool", "Ring", "Device", "DeviceRing", "Staff", "Tournament", "RuleSet", "Logo", "Look"];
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
        const rows = after.prepare(`SELECT ${was[table].list} FROM "${table}" ORDER BY ${was[table].order}`).all() as { id?: string }[];
        const kept = table === "RuleSet" ? rows.filter((row) => (was[table].rows as { id?: string }[]).some((old) => old.id === row.id)) : rows;
        expect(kept, table).toEqual(was[table].rows);
      }
      expect(after.prepare(`SELECT DISTINCT "checkedIn", "checkedInAt" FROM "Person"`).all()).toEqual([{ checkedIn: 1, checkedInAt: null }]);
      expect(after.prepare(`SELECT DISTINCT "gearStatus", "gearNote" FROM "Entry"`).all()).toEqual([{ gearStatus: "passed", gearNote: "" }]);
      expect(after.prepare(`SELECT DISTINCT "withdrawnAt", "withdrawReason", "withdrawChanges" FROM "Entry"`).all()).toEqual([{ withdrawnAt: null, withdrawReason: null, withdrawChanges: "" }]);
      expect(after.prepare(`SELECT "restSeconds" FROM "Tournament"`).all()).toEqual([{ restSeconds: 0 }]);
      expect(after.prepare(`SELECT DISTINCT "drawNeedsCheckIn", "gearChecklist", "matchMinutes" FROM "Event"`).all()).toEqual([{ drawNeedsCheckIn: 1, gearChecklist: "", matchMinutes: 4 }]);
      expect(after.prepare(`SELECT DISTINCT "restWaived" FROM "Match"`).all()).toEqual([{ restWaived: 0 }]);
      expect(after.pragma("foreign_key_check")).toEqual([]);
      expect(after.pragma("integrity_check")).toEqual([{ integrity_check: "ok" }]);
    } finally {
      after.close();
    }
  });

  it("shows every division as fully checked in on the desk", async () => {
    db = await getDb();
    const desk = await loadDeskData(db, "desk");
    const open = desk.divisions.find((division) => division.id === OPEN);
    expect(open?.checkIn).toEqual({ entered: 8, checkedIn: 8, gearPassed: 8 });
    expect(desk.divisions.find((division) => division.id === WOMENS)?.checkIn).toEqual({ entered: 7, checkedIn: 7, gearPassed: 7 });
    expect(desk.tournament.restSeconds).toBe(0);
    // The person the import withdrew before the draw stays withdrawn.
    expect(desk.fighters.find((fighter) => fighter.name === "Sable Quill")?.withdrawn).toEqual(["Try-it longsword"]);
  });

  it("carries on the pool match under way and the double elimination bracket, with nobody held up", async () => {
    db = await getDb();
    const under = (await stageMatches(db, OPEN, "pool")).find((match) => match.status === "queued" && match.startedAt !== null);
    expect(under).toBeDefined();
    const board = await loadBoardState(db, under?.ring.number as number);
    expect(board?.current).toMatchObject({ id: under?.id, started: true, score: { red: 0, blue: 3 } });
    const verdicts = await receiveEntries(db, {
      ringNumber: under?.ring.number as number,
      deviceId: null,
      sentAt: 1_000,
      entries: [
        { id: "upgrade-six-1", matchId: under?.id as string, kind: "clock_stop", clockMs: 9_000, createdAt: 1_000 },
        { id: "upgrade-six-2", matchId: under?.id as string, kind: "result", clockMs: 9_000, createdAt: 1_000 },
      ],
    });
    expect(verdicts.map((verdict) => verdict.status)).toEqual(["accepted", "accepted"]);
    // No rest: the next pool match on that ring is offered straight away,
    // whoever just fought.
    const next = await loadBoardState(db, under?.ring.number as number);
    expect(next?.waitingFor).toBeNull();

    const women = await view(db, WOMENS);
    expect(women.bracketType).toBe("double");
    expect(women.matches.filter((match) => match.status === "finished")).toHaveLength(4);
    expect(women.bracket?.losers.length).toBeGreaterThan(0);
    const open = await view(db, OPEN);
    expect(open.pools.map((pool) => pool.members.length)).toEqual([4, 4]);
  });
});
