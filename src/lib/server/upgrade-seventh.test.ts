// Upgrading a data file made by the seventh version of the app (check-in,
// gear checks, withdrawals with a reason, the day planner and rest time, but
// no website link) to this one.
//
// src/test/fixtures/seventh-slice.db is a real data file written by the
// seventh version's own code, before the layout was changed, with the
// made-up tournament loaded on three rings and:
//   5 minutes of rest between fights
//   Oscar Whitlow checked in with his gear passed, Rowan Pike's gear passed
//   one more person, Quinn Ashdown, added by hand to the women's division
//   (not checked in, gear not checked yet)
//   Aldous Venn with a HEMA Ratings id and consent
//   the longsword division drawn into two pools on rings 1 and 2, three pool
//   matches finished, one person withdrawn for an injury with a private note
//   (their remaining pool matches forfeited), and one match under way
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
import { buildObjects } from "./website-link/build";
import { loadLinkStatus } from "./website-link/settings";

const FIXTURE = path.resolve(import.meta.dirname, "../../test/fixtures/seventh-slice.db");
const SEVENTH_SLICE_LAYOUT = "20261126100000_check_in_withdrawals_and_rest";
const THIS_LAYOUT = "20261127100000_website_link";
const OPEN = "demo-division";

let db: Db;

beforeEach(async () => {
  await closeDb();
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "scoring-upgrade-seventh-"));
  process.env.DATA_DIR = folder;
  fs.copyFileSync(FIXTURE, path.join(folder, "scoring.db"));
});

afterAll(async () => {
  await closeDb();
});

const columnsOf = (handle: Database.Database, table: string) => (handle.prepare(`PRAGMA table_info("${table}")`).all() as { name: string }[]).map((column) => column.name);
const tablesOf = (handle: Database.Database) => (handle.prepare(`SELECT "name" FROM sqlite_master WHERE type = 'table'`).all() as { name: string }[]).map((row) => row.name);

describe("the seventh-version data file", () => {
  it("really is in the seventh version's layout", () => {
    const raw = new Database(dbFile(), { readonly: true });
    try {
      const applied = (raw.prepare(`SELECT "name" FROM "_app_migrations" ORDER BY "name"`).all() as { name: string }[]).map((row) => row.name);
      expect(applied).toHaveLength(11);
      expect(applied[applied.length - 1]).toBe(SEVENTH_SLICE_LAYOUT);
      expect(columnsOf(raw, "Person")).toContain("checkedIn");
      expect(columnsOf(raw, "Person")).not.toContain("websiteEntrantId");
      expect(columnsOf(raw, "Event")).not.toContain("websiteDivisionId");
      expect(tablesOf(raw)).not.toContain("WebsiteLink");
      expect(tablesOf(raw)).not.toContain("LinkObject");
    } finally {
      raw.close();
    }
  });
});

describe("upgrading it", () => {
  it("applies the new layout once, and keeps a copy of the file from before", () => {
    const report = runMigrations(dbFile(), migrationsDir());
    expect(report.applied).toEqual([THIS_LAYOUT, "20261128100000_gear_at_ring", "20261129100000_next_step_guide", "20261130100000_event_days", "20261201100000_event_time_zone", "20261202100000_division_pool_size", "20261203100000_organiser_sign_in", "20261204100000_division_schedule", "20261205100000_ring_stations", "20261206100000_clock_and_rest_at_ring", "20261207100000_website_link_v11", "20261214100000_rehearsal_division"]);
    expect(report.backupFile).toBe(path.join(path.dirname(dbFile()), "backups", `before-upgrade-from-${SEVENTH_SLICE_LAYOUT}.db`));
    expect(runMigrations(dbFile(), migrationsDir())).toEqual({ applied: [], backupFile: null });
  });

  it("loses no row and changes no value, links nothing, and leaves the link off", async () => {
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
    expect(JSON.stringify(was.Entry.rows)).toContain("PRIVATE-WITHDRAW-NOTE");

    db = await getDb();
    await closeDb();

    const after = new Database(dbFile(), { readonly: true });
    try {
      for (const table of tables) {
        const rows = after.prepare(`SELECT ${was[table].list} FROM "${table}" ORDER BY ${was[table].order}`).all() as { id?: string }[];
        const kept = table === "RuleSet" ? rows.filter((row) => (was[table].rows as { id?: string }[]).some((old) => old.id === row.id)) : rows;
        expect(kept, table).toEqual(was[table].rows);
      }
      expect(after.prepare(`SELECT DISTINCT "websiteEntrantId", "websiteCheckedIn" FROM "Person"`).all()).toEqual([{ websiteEntrantId: null, websiteCheckedIn: null }]);
      expect(after.prepare(`SELECT DISTINCT "websiteDivisionId" FROM "Event"`).all()).toEqual([{ websiteDivisionId: null }]);
      expect(after.prepare(`SELECT COUNT(*) AS "count" FROM "WebsiteLink"`).get()).toEqual({ count: 0 });
      expect(after.prepare(`SELECT COUNT(*) AS "count" FROM "LinkObject"`).get()).toEqual({ count: 0 });
      expect(after.pragma("foreign_key_check")).toEqual([]);
      expect(after.pragma("integrity_check")).toEqual([{ integrity_check: "ok" }]);
    } finally {
      after.close();
    }
  });

  it("keeps check-in, gear, rest and the withdrawal as they were", async () => {
    db = await getDb();
    const desk = await loadDeskData(db, "desk");
    expect(desk.tournament.restSeconds).toBe(300);
    expect(desk.fighters.find((fighter) => fighter.name === "Quinn Ashdown")).toBeDefined();
    const quinn = await db.person.findFirstOrThrow({ where: { name: "Quinn Ashdown" }, include: { entries: true } });
    expect(quinn.checkedIn).toBe(false);
    expect(quinn.entries.map((entry) => entry.gearStatus)).toEqual(["notYet"]);
    const withdrawn = await db.entry.findFirstOrThrow({ where: { status: "withdrawn" } });
    expect(withdrawn).toMatchObject({ withdrawReason: "injury", withdrawPools: "forfeit" });
    expect(withdrawn.withdrawnAt).not.toBeNull();
    const aldous = await db.person.findUniqueOrThrow({ where: { id: "demo-fighter-1" } });
    expect(aldous).toMatchObject({ hemaRatingsId: "4821", ratingsConsent: true, websiteEntrantId: null });
    // The link is off and nothing is waiting to leave the hall.
    const link = await loadLinkStatus(db);
    expect(link).toMatchObject({ enabled: false, hasCode: false, waiting: 0, linkedDivisions: [] });
    expect(link.headline).toMatch(/^Not set up/);
    expect(await buildObjects(db)).toEqual([]);
  });

  it("carries on the pool match under way", async () => {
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
        { id: "upgrade-seven-1", matchId: under?.id as string, kind: "clock_stop", clockMs: 9_000, createdAt: 1_000 },
        { id: "upgrade-seven-2", matchId: under?.id as string, kind: "result", clockMs: 9_000, createdAt: 1_000 },
      ],
    });
    expect(verdicts.map((verdict) => verdict.status)).toEqual(["accepted", "accepted"]);
    const open = await view(db, OPEN);
    expect(open.pools.map((pool) => pool.members.length)).toEqual([4, 4]);
    expect(open.matches.filter((match) => match.status === "finished").length).toBeGreaterThanOrEqual(7);
  });
});
