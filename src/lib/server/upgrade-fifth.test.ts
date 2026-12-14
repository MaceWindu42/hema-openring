// Upgrading a data file made by the fifth version of the app (sudden death,
// a bracket over several rings, overview screens told what to show, but no
// double elimination) to this one.
//
// src/test/fixtures/fifth-slice.db is a real data file written by the fifth
// version's own code, before the layout was changed, with the made-up
// tournament loaded on three rings and:
//   the event's corners renamed Gold and Silver, scorecards up for 6 seconds
//   the elimination-only made-up division (7 people, no bronze match) made
//   into a bracket over rings 2 and 3, with ring 1 for its closing matches
//   every first-round match finished, the first semi-final finished, and the
//   second semi-final under way on ring 3: red 1, blue 0
//   an overview screen ("fifth-overview") fixed on that bracket's "whole"
//   section
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { buildPages } from "@/lib/overview";
import { readOverviewView } from "@/lib/overview-view";
import { stageMatches, view } from "@/test/division-helpers";
import { closeDb, getDb, type Db } from "./db";
import { reopenMatch } from "./desk";
import { runMigrations } from "./migrate";
import { dbFile, migrationsDir } from "./paths";
import { loadPublicState } from "./public-state";
import { receiveEntries } from "./receive";
import { loadBoardState } from "./ring-state";

const FIXTURE = path.resolve(import.meta.dirname, "../../test/fixtures/fifth-slice.db");
const FIFTH_SLICE_LAYOUT = "20261124100000_sudden_death_rings_and_screens";
const THIS_LAYOUT = "20261125100000_double_elimination";
const SIXTH_LAYOUT = "20261126100000_check_in_withdrawals_and_rest";
const SEVENTH_LAYOUT = "20261127100000_website_link";
const EVENT = "demo-division-2";

let db: Db;

beforeEach(async () => {
  await closeDb();
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "scoring-upgrade-fifth-"));
  process.env.DATA_DIR = folder;
  fs.copyFileSync(FIXTURE, path.join(folder, "scoring.db"));
});

afterAll(async () => {
  await closeDb();
});

const columnsOf = (handle: Database.Database, table: string) => (handle.prepare(`PRAGMA table_info("${table}")`).all() as { name: string }[]).map((column) => column.name);

describe("the fifth-version data file", () => {
  it("really is in the fifth version's layout", () => {
    const raw = new Database(dbFile(), { readonly: true });
    try {
      const applied = (raw.prepare(`SELECT "name" FROM "_app_migrations" ORDER BY "name"`).all() as { name: string }[]).map((row) => row.name);
      expect(applied).toHaveLength(9);
      expect(applied[applied.length - 1]).toBe(FIFTH_SLICE_LAYOUT);
      expect(columnsOf(raw, "Event")).toContain("bracketRings");
      expect(columnsOf(raw, "Event")).not.toContain("bracketType");
      expect(columnsOf(raw, "Match")).not.toContain("bracketPart");
    } finally {
      raw.close();
    }
  });
});

describe("upgrading it", () => {
  it("applies the new layout once, and keeps a copy of the file from before", () => {
    const report = runMigrations(dbFile(), migrationsDir());
    expect(report.applied).toEqual([THIS_LAYOUT, SIXTH_LAYOUT, SEVENTH_LAYOUT, "20261128100000_gear_at_ring", "20261129100000_next_step_guide", "20261130100000_event_days", "20261201100000_event_time_zone", "20261202100000_division_pool_size", "20261203100000_organiser_sign_in", "20261204100000_division_schedule", "20261205100000_ring_stations", "20261206100000_clock_and_rest_at_ring", "20261207100000_website_link_v11", "20261214100000_rehearsal_division"]);
    expect(report.backupFile).toBe(path.join(path.dirname(dbFile()), "backups", `before-upgrade-from-${FIFTH_SLICE_LAYOUT}.db`));
    expect(runMigrations(dbFile(), migrationsDir())).toEqual({ applied: [], backupFile: null });
  });

  it("loses no row and changes no value in any table, and keeps every division single elimination", async () => {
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
      expect(after.prepare(`SELECT DISTINCT "bracketType", "bracketReset", "bracketSize" FROM "Event"`).all()).toEqual([{ bracketType: "single", bracketReset: 1, bracketSize: null }]);
      expect(after.prepare(`SELECT DISTINCT "bracketPart" FROM "Match"`).all()).toEqual([{ bracketPart: "" }]);
      expect(after.pragma("foreign_key_check")).toEqual([]);
      expect(after.pragma("integrity_check")).toEqual([{ integrity_check: "ok" }]);
    } finally {
      after.close();
    }
  });

  it("carries on the single elimination bracket that was half way: the semi-final under way, the final on the closing ring, and the placings", async () => {
    db = await getDb();
    const shown = await view(db, EVENT);
    expect(shown.bracketType).toBe("single");
    expect(shown.bracketRings).toEqual({ rings: [2, 3], closingRing: 1 });
    expect(shown.bracket?.losers).toEqual([]);
    expect(shown.bracket?.grandFinal).toBeNull();

    const board = await loadBoardState(db, 3);
    expect(board?.current).toMatchObject({ started: true, score: { red: 1, blue: 0 }, stage: "Semi-final" });
    expect(board?.current?.look.red.name).toBe("Black");

    const semi = (await stageMatches(db, EVENT, "bracket")).find((match) => match.round === 4 && match.status === "queued");
    expect(semi).toBeDefined();
    // It carries on where it was: one more hit, then the clock stops and
    // the result is confirmed.
    const entries = [
      { kind: "hit", side: "red", categoryId: "low", clockMs: 6_000 },
      { kind: "clock_stop", clockMs: 8_000 },
      { kind: "result", clockMs: 8_000 },
    ].map((entry, index) => ({ id: `upgrade-five-${index + 1}`, matchId: semi?.id as string, createdAt: 1_000, ...entry }));
    const verdicts = await receiveEntries(db, { ringNumber: 3, deviceId: null, sentAt: 1_000, entries });
    expect(verdicts.every((verdict) => verdict.status === "accepted")).toBe(true);

    const final = (await stageMatches(db, EVENT, "bracket")).find((match) => match.round === 2);
    expect(final?.ring.number).toBe(1);
    expect(final?.bracketPart).toBe("");
    expect((await view(db, EVENT)).matches.find((match) => match.id === final?.id)?.stage).toBe("Final");

    // (The helper's entry ids were used when the file was written, so these
    // are named by hand.)
    const finalEntries = [
      { kind: "clock_start", clockMs: 0 },
      { kind: "hit", side: "blue", categoryId: "low", clockMs: 3_000 },
      { kind: "clock_stop", clockMs: 5_000 },
      { kind: "result", clockMs: 5_000 },
    ].map((entry, index) => ({ id: `upgrade-five-final-${index + 1}`, matchId: final?.id as string, createdAt: 1_000, ...entry }));
    const finalVerdicts = await receiveEntries(db, { ringNumber: 1, deviceId: null, sentAt: 1_000, entries: finalEntries });
    expect(finalVerdicts.filter((verdict) => verdict.status !== "accepted")).toEqual([]);
    const done = await view(db, EVENT);
    expect(done.placings?.map((item) => item.place)).toEqual([1, 2, 3, 3, 5, 6, 7]);

    // Reopening the final still works, and the placings go away until it is
    // decided again.
    await reopenMatch(db, final?.id as string);
    expect((await view(db, EVENT)).placings).toBeNull();
  });

  it("keeps the overview screen fixed on the bracket it was set to", async () => {
    db = await getDb();
    const device = await db.device.findUniqueOrThrow({ where: { id: "fifth-overview" } });
    const state = await loadPublicState(db);
    expect(state).not.toBeNull();
    const pages = buildPages(state as NonNullable<typeof state>, Date.now(), readOverviewView(device.overviewView));
    expect(pages).toHaveLength(1);
    expect(pages[0]).toMatchObject({ kind: "bracket", divisionId: EVENT, section: "whole" });
  });
});
