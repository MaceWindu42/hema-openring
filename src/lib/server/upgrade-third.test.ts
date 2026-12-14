// Upgrading a data file made by the third version of the app (formats,
// pools and brackets, but no corner colours or logos) to this one.
//
// src/test/fixtures/third-slice.db is a real data file written by the third
// version's own code, before the layout was changed, with the made-up
// tournament loaded on three rings and:
//   ring 1  demo-match-1  finished: Aldous Venn won 4 to 1
//   ring 2  demo-match-6  under way: Noor Haddad 1, Beatrix Thorne 0
//   "Try-it longsword" drawn into two pools (draw number 777), its twelve
//   pool matches on the rings, and every Pool A match finished
//   the overview's page time set to 15 seconds, and two ring screens
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_LOOK } from "@/lib/look";
import type { PublicState } from "@/lib/public-types";
import { view } from "@/test/division-helpers";
import { closeDb, getDb, type Db } from "./db";
import { loadDeskData } from "./desk";
import { divisionResultsCsv } from "./divisions";
import { setCorners } from "./looks";
import { runMigrations } from "./migrate";
import { dbFile, migrationsDir } from "./paths";
import { loadPublicState } from "./public-state";
import { loadBoardState, loadRingSnapshot } from "./ring-state";

const FIXTURE = path.resolve(import.meta.dirname, "../../test/fixtures/third-slice.db");
const THIRD_SLICE_LAYOUT = "20261120164458_formats_pools_and_brackets";
const THIS_LAYOUT = "20261123100000_looks_and_logos";
const FOURTH_LAYOUT = "20261124100000_sudden_death_rings_and_screens";
const FIFTH_LAYOUT = "20261125100000_double_elimination";
const SIXTH_LAYOUT = "20261126100000_check_in_withdrawals_and_rest";
const SEVENTH_LAYOUT = "20261127100000_website_link";

let db: Db;

beforeEach(async () => {
  await closeDb();
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "scoring-upgrade-third-"));
  process.env.DATA_DIR = folder;
  fs.copyFileSync(FIXTURE, path.join(folder, "scoring.db"));
});

afterAll(async () => {
  await closeDb();
});

const columnsOf = (handle: Database.Database, table: string) => (handle.prepare(`PRAGMA table_info("${table}")`).all() as { name: string }[]).map((column) => column.name);

describe("the third-version data file", () => {
  it("really is in the third version's layout", () => {
    const raw = new Database(dbFile(), { readonly: true });
    try {
      const applied = (raw.prepare(`SELECT "name" FROM "_app_migrations" ORDER BY "name"`).all() as { name: string }[]).map((row) => row.name);
      expect(applied).toHaveLength(7);
      expect(applied[applied.length - 1]).toBe(THIRD_SLICE_LAYOUT);
      expect(columnsOf(raw, "Tournament")).not.toContain("redColour");
      expect(columnsOf(raw, "Event")).not.toContain("logoId");
      const tables = (raw.prepare(`SELECT "name" FROM sqlite_master WHERE type = 'table'`).all() as { name: string }[]).map((row) => row.name);
      expect(tables).toContain("Pool");
      expect(tables).not.toContain("Logo");
      expect(tables).not.toContain("Look");
    } finally {
      raw.close();
    }
  });
});

describe("upgrading it", () => {
  it("applies the new layout once, and keeps a copy of the file from before", () => {
    const report = runMigrations(dbFile(), migrationsDir());
    expect(report.applied).toEqual([THIS_LAYOUT, FOURTH_LAYOUT, FIFTH_LAYOUT, SIXTH_LAYOUT, SEVENTH_LAYOUT, "20261128100000_gear_at_ring", "20261129100000_next_step_guide", "20261130100000_event_days", "20261201100000_event_time_zone", "20261202100000_division_pool_size", "20261203100000_organiser_sign_in", "20261204100000_division_schedule", "20261205100000_ring_stations", "20261206100000_clock_and_rest_at_ring", "20261207100000_website_link_v11", "20261214100000_rehearsal_division"]);
    expect(report.backupFile).toBe(path.join(path.dirname(dbFile()), "backups", `before-upgrade-from-${THIRD_SLICE_LAYOUT}.db`));
    expect(runMigrations(dbFile(), migrationsDir())).toEqual({ applied: [], backupFile: null });
  });

  it("loses no row and changes no value in any table", async () => {
    const before = new Database(dbFile(), { readonly: true });
    const tables = ["Match", "Exchange", "Penalty", "Person", "Entry", "Event", "Pool", "Ring", "Device", "DeviceRing", "Staff", "Tournament", "RuleSet"];
    const was = Object.fromEntries(
      tables.map((table) => {
        const columns = columnsOf(before, table);
        const list = columns.map((column) => `"${column}"`).join(", ");
        const order = columns.includes("id") ? `"id"` : list;
        return [table, { list, order, rows: before.prepare(`SELECT ${list} FROM "${table}" ORDER BY ${order}`).all() }];
      }),
    );
    before.close();
    expect(was.Match.rows).toHaveLength(23);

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
      // The event keeps the red and blue it always had, with no logo, and
      // no division has a look of its own.
      expect(after.prepare(`SELECT "redName", "redColour", "blueName", "blueColour", "logoId" FROM "Tournament"`).all()).toEqual([
        { redName: "Red", redColour: "#c8102e", blueName: "Blue", blueColour: "#1d5fd6", logoId: null },
      ]);
      expect(after.prepare(`SELECT COUNT(*) AS n FROM "Event" WHERE "redName" IS NOT NULL OR "logoId" IS NOT NULL`).get()).toEqual({ n: 0 });
      expect(after.prepare(`SELECT COUNT(*) AS n FROM "Logo"`).get()).toEqual({ n: 0 });
      expect(after.prepare(`SELECT COUNT(*) AS n FROM "Look"`).get()).toEqual({ n: 0 });
      expect(after.pragma("foreign_key_check")).toEqual([]);
      expect(after.pragma("integrity_check")).toEqual([{ integrity_check: "ok" }]);
    } finally {
      after.close();
    }
  });

  it("shows every screen in red and blue, with the same matches, pools and scores", async () => {
    db = await getDb();
    const board = await loadBoardState(db, 2);
    expect(board?.look).toEqual(DEFAULT_LOOK);
    expect(board?.current).toMatchObject({ id: "demo-match-6", started: true, score: { red: 1, blue: 0 }, look: DEFAULT_LOOK });
    expect(board?.current?.lastExchange).toBe("Red: low priority, 1 point");
    const last = (await loadBoardState(db, 1))?.lastResult;
    expect(last).toMatchObject({ winner: "red", look: DEFAULT_LOOK });
    expect(last?.text).toMatch(/^[A-Za-z ]+ \(Red\) wins$/);
    expect(await db.match.findUniqueOrThrow({ where: { id: "demo-match-1" } })).toMatchObject({ status: "finished", winner: "red", redScore: 4, blueScore: 1 });
    const snapshot = await loadRingSnapshot(db, 1);
    expect(snapshot?.look).toEqual(DEFAULT_LOOK);
    for (const match of snapshot?.matches ?? []) expect(match.look).toEqual(DEFAULT_LOOK);

    const state = (await loadPublicState(db)) as PublicState;
    expect(state.pageSeconds).toBe(15);
    expect(state.look).toEqual(DEFAULT_LOOK);
    expect(state.divisionLooks.map((item) => item.look)).toEqual([DEFAULT_LOOK, DEFAULT_LOOK, DEFAULT_LOOK]);
    expect(state.divisions[0].pools.map((pool) => [pool.name, pool.done, pool.total])).toEqual([
      ["Pool A", 6, 6],
      ["Pool B", 0, 6],
    ]);

    const desk = await loadDeskData(db, "desk");
    expect(desk.looks.event).toMatchObject({ ...DEFAULT_LOOK, warnings: [] });
    expect(desk.looks.divisions.every((division) => !division.ownCorners && !division.ownLogo)).toBe(true);
    expect(desk.looks.saved).toEqual([]);
    expect((await view(db, "demo-division")).pools[0].members).toHaveLength(4);
  });

  it("takes new corners for an old division straight away, and the screens follow", async () => {
    db = await getDb();
    await setCorners(db, { kind: "division", eventId: "demo-division-2" }, { red: { name: "Gold", colour: "#f2c200" }, blue: { name: "Silver", colour: "#5a6270" } });
    const board = await loadBoardState(db, 2);
    expect(board?.current?.look.red).toEqual({ name: "Gold", colour: "#f2c200" });
    expect(board?.current?.lastExchange).toBe("Gold: low priority, 1 point");
    // Other divisions keep red and blue.
    expect((await loadBoardState(db, 1))?.lastResult?.text).toMatch(/\(Red\) wins$/);
    const csv = (await divisionResultsCsv(db, "demo-division")).text;
    expect(csv).toContain("red score,blue score");
  });
});
