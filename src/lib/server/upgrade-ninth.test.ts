// Upgrading a data file made by the ninth version of the app (the gear
// check round at the ring, made-up fighters and renaming) to this one,
// which keeps the "Next step" guide's ticks and skips on the event.
//
// src/test/fixtures/ninth-slice.db is a real data file written by the
// ninth version's own code, before the layout was changed, with the
// made-up tournament loaded on three rings and:
//   six more made-up fighters in the open division, renamed "Open longsword"
//   the open division drawn into two pools, its pool matches on the rings
//   ring 2's gear check round under way: Noor Haddad and Beatrix Thorne
//   checked, Freya Lindqvist sent to the gear table with a private note,
//   and Noor against Beatrix under way (red 3)
//   ring 1's first match finished
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { guideSteps } from "@/lib/guide";
import { closeDb, getDb, type Db } from "./db";
import { loadDeskData } from "./desk";
import { runMigrations } from "./migrate";
import { dbFile, migrationsDir } from "./paths";
import { receiveEntries } from "./receive";
import { loadBoardState, loadRingSnapshot } from "./ring-state";

const FIXTURE = path.resolve(import.meta.dirname, "../../test/fixtures/ninth-slice.db");
const NINTH_SLICE_LAYOUT = "20261128100000_gear_at_ring";
const THIS_LAYOUT = "20261129100000_next_step_guide";

let db: Db;

beforeEach(async () => {
  await closeDb();
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "scoring-upgrade-ninth-"));
  process.env.DATA_DIR = folder;
  fs.copyFileSync(FIXTURE, path.join(folder, "scoring.db"));
});

afterAll(async () => {
  await closeDb();
});

const columnsOf = (handle: Database.Database, table: string) => (handle.prepare(`PRAGMA table_info("${table}")`).all() as { name: string }[]).map((column) => column.name);

describe("the ninth-version data file", () => {
  it("really is in the ninth version's layout", () => {
    const raw = new Database(dbFile(), { readonly: true });
    try {
      const applied = (raw.prepare(`SELECT "name" FROM "_app_migrations" ORDER BY "name"`).all() as { name: string }[]).map((row) => row.name);
      expect(applied).toHaveLength(13);
      expect(applied[applied.length - 1]).toBe(NINTH_SLICE_LAYOUT);
      expect(columnsOf(raw, "Tournament")).not.toContain("guideState");
      expect(raw.prepare(`SELECT COUNT(*) AS "count" FROM "Person" WHERE "id" LIKE 'madeup-%'`).get()).toEqual({ count: 6 });
    } finally {
      raw.close();
    }
  });
});

describe("upgrading it", () => {
  it("applies the new layout once, and keeps a copy of the file from before", () => {
    const report = runMigrations(dbFile(), migrationsDir());
    expect(report.applied).toEqual([THIS_LAYOUT, "20261130100000_event_days", "20261201100000_event_time_zone", "20261202100000_division_pool_size", "20261203100000_organiser_sign_in", "20261204100000_division_schedule", "20261205100000_ring_stations", "20261206100000_clock_and_rest_at_ring", "20261207100000_website_link_v11", "20261214100000_rehearsal_division"]);
    expect(report.backupFile).toBe(path.join(path.dirname(dbFile()), "backups", `before-upgrade-from-${NINTH_SLICE_LAYOUT}.db`));
    expect(runMigrations(dbFile(), migrationsDir())).toEqual({ applied: [], backupFile: null });
  });

  it("loses no row and changes no value, and starts the guide empty", async () => {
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
    expect(was.Match.rows.length).toBeGreaterThan(20);
    expect(JSON.stringify(was.Entry.rows)).toContain("No sticker at ring 2");
    expect(JSON.stringify(was.GearCheck.rows)).toContain("PRIVATE-NINTH-NOTE");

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
      expect(after.prepare(`SELECT "guideState" FROM "Tournament"`).all()).toEqual([{ guideState: "" }]);
      expect(after.pragma("foreign_key_check")).toEqual([]);
      expect(after.pragma("integrity_check")).toEqual([{ integrity_check: "ok" }]);
    } finally {
      after.close();
    }
  });

  it("keeps the gear round, the renamed division and the made-up fighters, and the guide reads it", async () => {
    db = await getDb();
    const desk = await loadDeskData(db, "desk");
    expect(desk.guide).toEqual({ ticked: [], skipped: [], results: {}, backupAt: null, reportAt: null, rehearsedRings: [] });
    expect(desk.divisions.find((division) => division.id === "demo-division")?.name).toBe("Open longsword");
    expect(desk.fighters.filter((fighter) => fighter.isDemo)).toHaveLength(18);
    expect(desk.gearHolds.map((hold) => hold.name)).toEqual(["Freya Lindqvist"]);
    const steps = guideSteps(desk);
    expect(steps.find((step) => step.id === "demo-division:draw")?.state).toBe("done");
    expect(steps.find((step) => step.id === "demo-division:poolMatches")?.state).toBe("done");
    const snapshot = await loadRingSnapshot(db, 2);
    const people = snapshot?.gearRound?.[0].people ?? [];
    expect(people.find((person) => person.name === "Freya Lindqvist")).toMatchObject({ held: true });
    expect(people.find((person) => person.name === "Ines Carvalho")).toMatchObject({ needed: true, held: false });
    // Noor and Beatrix's match is under way, so they are not in the round.
    expect(people.some((person) => person.name === "Noor Haddad")).toBe(false);
  });

  it("carries on the match under way on ring 2", async () => {
    db = await getDb();
    const board = await loadBoardState(db, 2);
    expect(board?.current).toMatchObject({ id: "demo-match-6", started: true, score: { red: 3, blue: 0 } });
    const verdicts = await receiveEntries(db, {
      ringNumber: 2,
      deviceId: null,
      sentAt: 1_000,
      entries: [
        { id: "upgrade-ninth-1", matchId: "demo-match-6", kind: "clock_stop", clockMs: 9_000, createdAt: 1_000 },
        { id: "upgrade-ninth-2", matchId: "demo-match-6", kind: "result", clockMs: 9_000, createdAt: 1_000 },
      ],
    });
    expect(verdicts.map((verdict) => verdict.status)).toEqual(["accepted", "accepted"]);
  });
});
