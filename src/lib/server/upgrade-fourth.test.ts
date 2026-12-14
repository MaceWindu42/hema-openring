// Upgrading a data file made by the fourth version of the app (corner
// colours and logos, but no sudden death, no clubmate switches, one ring per
// bracket and one overview for every screen) to this one.
//
// src/test/fixtures/fourth-slice.db is a real data file written by the
// fourth version's own code, before the layout was changed, with the made-up
// tournament loaded on three rings and:
//   the event's corners renamed Gold and Silver, the overview's page time
//   set to 15 seconds
//   ring 1  demo-match-1  finished: Gold won 3 to 1
//   "Try-it longsword" drawn into two pools (draw number 777) on rings 1 and
//   2, every pool match finished, and the bracket of four made on ring 3
//   ring 3  the first semi-final under way: Gold 1, Silver 0
//   a ring screen on ring 1, and an overview screen ("fourth-overview")
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { computeMatchState, suddenDeathProblem } from "@/lib/scoring/score";
import { view } from "@/test/division-helpers";
import { closeDb, getDb, type Db } from "./db";
import { runMigrations } from "./migrate";
import { dbFile, migrationsDir } from "./paths";
import { receiveEntries } from "./receive";
import { loadBoardState, rulesFromConfig, toLogEntry } from "./ring-state";

const FIXTURE = path.resolve(import.meta.dirname, "../../test/fixtures/fourth-slice.db");
const FOURTH_SLICE_LAYOUT = "20261123100000_looks_and_logos";
const THIS_LAYOUT = "20261124100000_sudden_death_rings_and_screens";
const FIFTH_LAYOUT = "20261125100000_double_elimination";
const SIXTH_LAYOUT = "20261126100000_check_in_withdrawals_and_rest";
const SEVENTH_LAYOUT = "20261127100000_website_link";

let db: Db;

beforeEach(async () => {
  await closeDb();
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "scoring-upgrade-fourth-"));
  process.env.DATA_DIR = folder;
  fs.copyFileSync(FIXTURE, path.join(folder, "scoring.db"));
});

afterAll(async () => {
  await closeDb();
});

const columnsOf = (handle: Database.Database, table: string) => (handle.prepare(`PRAGMA table_info("${table}")`).all() as { name: string }[]).map((column) => column.name);

describe("the fourth-version data file", () => {
  it("really is in the fourth version's layout", () => {
    const raw = new Database(dbFile(), { readonly: true });
    try {
      const applied = (raw.prepare(`SELECT "name" FROM "_app_migrations" ORDER BY "name"`).all() as { name: string }[]).map((row) => row.name);
      expect(applied).toHaveLength(8);
      expect(applied[applied.length - 1]).toBe(FOURTH_SLICE_LAYOUT);
      expect(columnsOf(raw, "Tournament")).toContain("redColour");
      expect(columnsOf(raw, "Event")).not.toContain("bracketRings");
      expect(columnsOf(raw, "Match")).not.toContain("suddenDeath");
      expect(columnsOf(raw, "Device")).not.toContain("overviewView");
    } finally {
      raw.close();
    }
  });
});

describe("upgrading it", () => {
  it("applies the new layout once, and keeps a copy of the file from before", () => {
    const report = runMigrations(dbFile(), migrationsDir());
    expect(report.applied).toEqual([THIS_LAYOUT, FIFTH_LAYOUT, SIXTH_LAYOUT, SEVENTH_LAYOUT, "20261128100000_gear_at_ring", "20261129100000_next_step_guide", "20261130100000_event_days", "20261201100000_event_time_zone", "20261202100000_division_pool_size", "20261203100000_organiser_sign_in", "20261204100000_division_schedule", "20261205100000_ring_stations", "20261206100000_clock_and_rest_at_ring", "20261207100000_website_link_v11", "20261214100000_rehearsal_division"]);
    expect(report.backupFile).toBe(path.join(path.dirname(dbFile()), "backups", `before-upgrade-from-${FOURTH_SLICE_LAYOUT}.db`));
    expect(runMigrations(dbFile(), migrationsDir())).toEqual({ applied: [], backupFile: null });
  });

  it("loses no row and changes no value in any table, and gives every new setting its old behaviour", async () => {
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
    expect(was.Match.rows).toHaveLength(19);

    db = await getDb();
    await closeDb();

    const after = new Database(dbFile(), { readonly: true });
    try {
      for (const table of tables) {
        const rows = after.prepare(`SELECT ${was[table].list} FROM "${table}" ORDER BY ${was[table].order}`).all() as { id?: string }[];
        // Newer bundled rule sets are added beside the old ones.
        const kept = table === "RuleSet" ? rows.filter((row) => (was[table].rows as { id?: string }[]).some((old) => old.id === row.id)) : rows;
        expect(kept, table).toEqual(was[table].rows);
      }
      expect(after.prepare(`SELECT DISTINCT "bracketRings", "spreadClubs", "separatePools" FROM "Event"`).all()).toEqual([{ bracketRings: "", spreadClubs: 1, separatePools: 1 }]);
      expect(after.prepare(`SELECT COUNT(*) AS n FROM "Match" WHERE "suddenDeath" <> 0`).get()).toEqual({ n: 0 });
      expect(after.prepare(`SELECT COUNT(*) AS n FROM "Device" WHERE "overviewView" IS NOT NULL`).get()).toEqual({ n: 0 });
      expect(after.prepare(`SELECT "scorecardSeconds" FROM "Tournament"`).all()).toEqual([{ scorecardSeconds: 8 }]);
      expect(after.pragma("foreign_key_check")).toEqual([]);
      expect(after.pragma("integrity_check")).toEqual([{ integrity_check: "ok" }]);
    } finally {
      after.close();
    }
  });

  it("keeps the old bracket on its one ring, and puts the final and the bronze match there too", async () => {
    db = await getDb();
    const shown = await view(db, "demo-division");
    expect(shown.bracketRings).toEqual({ rings: [3], closingRing: 3 });
    expect(shown.spreadClubs).toBe(true);
    expect(shown.separatePools).toBe(true);

    const board = await loadBoardState(db, 3);
    expect(board?.current).toMatchObject({ started: true, score: { red: 1, blue: 0 }, phase: "regular", suddenDeathFromMs: null, timeLimitMs: 120_000 });
    expect(board?.current?.look.red.name).toBe("Gold");

    const semis = await db.match.findMany({ where: { eventId: "demo-division", stage: "bracket", round: 4 }, orderBy: { slot: "asc" } });
    let n = 0;
    for (const semi of semis) {
      const entries = [
        ...(semi.startedAt ? [] : [{ kind: "clock_start" }, { kind: "hit", side: "red", categoryId: "low", clockMs: 4_000 }]),
        { kind: "clock_stop", clockMs: 8_000 },
        { kind: "result", clockMs: 8_000 },
      ].map((entry) => ({ id: `upgrade-four-${++n}`, matchId: semi.id, clockMs: 0, createdAt: 1_000, ...entry }));
      const verdicts = await receiveEntries(db, { ringNumber: 3, deviceId: null, sentAt: 1_000, entries });
      expect(verdicts.every((verdict) => verdict.status === "accepted")).toBe(true);
    }
    const closing = await db.match.findMany({ where: { eventId: "demo-division", OR: [{ stage: "bronze" }, { stage: "bracket", round: 2 }] }, include: { ring: true } });
    expect(closing.map((match) => [match.stage, match.ring.number]).sort()).toEqual([
      ["bracket", 3],
      ["bronze", 3],
    ]);
  });

  it("keeps old matches on the rule set version they had, which has no sudden death", async () => {
    db = await getDb();
    const semi = await db.match.findFirstOrThrow({ where: { eventId: "demo-division", stage: "bracket", slot: 0 }, include: { ruleSet: true, exchanges: { orderBy: { seq: "asc" } } } });
    expect(semi.ruleSet).toMatchObject({ key: "priority-targets-longsword", version: 3 });
    const rules = rulesFromConfig(semi.ruleSet.config);
    expect(rules.suddenDeath.mode).toBe("none");
    const level = computeMatchState(rules, [
      ...semi.exchanges.map(toLogEntry),
      { id: "x1", kind: "hit", side: "blue", categoryId: "low", clockMs: 6_000 },
      { id: "x2", kind: "clock_stop", clockMs: 120_000 },
    ]);
    expect(suddenDeathProblem(rules, level, { needsWinner: true, fromTheStart: false })).toMatch(/no sudden death/);
  });
});
