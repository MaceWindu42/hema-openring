// Upgrading a data file made by the first version of the app (one ring, no
// overview, no final call) to this one.
//
// src/test/fixtures/first-slice.db is a real data file written by the first
// version's own code, with the made-up tournament loaded and:
//   ring 1  demo-match-1  finished: Aldous Venn won 6 to 1 on time, with a
//                         penalty that has a reason written against it
//           demo-match-2  finished: stopped for an injury, with a private note
//           demo-match-3  under way (Rowan Pike 1, Kaveh Darzi 0, clock stopped)
//           demo-match-4  waiting
//   ring 2  an "Open sabre" match won by forfeit, and one waiting
//   three screens: one set as ring 1, one as ring 2, one as an overview
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { buildRingView } from "@/lib/ring-view";
import type { PublicState } from "@/lib/public-types";
import { closeDb, getDb, type Db } from "./db";
import { loadDemo } from "./demo";
import { loadDeskData, moveMatch } from "./desk";
import { runMigrations } from "./migrate";
import { dbFile, migrationsDir } from "./paths";
import { loadPublicState } from "./public-state";
import { receiveEntries } from "./receive";
import { loadBoardState, loadRingSnapshot } from "./ring-state";

const FIXTURE = path.resolve(import.meta.dirname, "../../test/fixtures/first-slice.db");
const FIRST_SLICE_LAYOUT = "20261120052059_division_recording_level";

let db: Db;

// Puts a copy of the first-version data file where the app keeps its data.
async function oldDataFolder(): Promise<string> {
  await closeDb();
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "scoring-upgrade-"));
  process.env.DATA_DIR = folder;
  fs.copyFileSync(FIXTURE, path.join(folder, "scoring.db"));
  return folder;
}

beforeEach(async () => {
  await oldDataFolder();
});

afterAll(async () => {
  await closeDb();
});

describe("the first-version data file", () => {
  it("really is in the first version's layout", () => {
    const raw = new Database(dbFile(), { readonly: true });
    try {
      const applied = (raw.prepare(`SELECT "name" FROM "_app_migrations" ORDER BY "name"`).all() as { name: string }[]).map((row) => row.name);
      expect(applied).toHaveLength(5);
      expect(applied[applied.length - 1]).toBe(FIRST_SLICE_LAYOUT);
      const tables = (raw.prepare(`SELECT "name" FROM sqlite_master WHERE type = 'table'`).all() as { name: string }[]).map((row) => row.name);
      expect(tables).not.toContain("DeviceRing");
      const columns = (raw.prepare(`PRAGMA table_info("Tournament")`).all() as { name: string }[]).map((row) => row.name);
      expect(columns).not.toContain("overviewPageSeconds");
      expect((raw.prepare(`SELECT COUNT(*) AS n FROM "Match"`).get() as { n: number }).n).toBe(6);
      expect((raw.prepare(`SELECT COUNT(*) AS n FROM "Exchange"`).get() as { n: number }).n).toBe(15);
    } finally {
      raw.close();
    }
  });
});

describe("upgrading it", () => {
  it("applies the new layout once, and keeps a copy of the file from before", () => {
    const report = runMigrations(dbFile(), migrationsDir());
    expect(report.applied).toEqual(["20261120070908_several_rings", "20261120164458_formats_pools_and_brackets", "20261123100000_looks_and_logos", "20261124100000_sudden_death_rings_and_screens", "20261125100000_double_elimination", "20261126100000_check_in_withdrawals_and_rest", "20261127100000_website_link", "20261128100000_gear_at_ring", "20261129100000_next_step_guide", "20261130100000_event_days", "20261201100000_event_time_zone", "20261202100000_division_pool_size", "20261203100000_organiser_sign_in", "20261204100000_division_schedule", "20261205100000_ring_stations", "20261206100000_clock_and_rest_at_ring", "20261207100000_website_link_v11", "20261214100000_rehearsal_division"]);
    expect(report.backupFile).toBe(path.join(path.dirname(dbFile()), "backups", `before-upgrade-from-${FIRST_SLICE_LAYOUT}.db`));
    expect(fs.existsSync(report.backupFile as string)).toBe(true);
    // The copy is the file as it was: still in the old layout.
    const copy = new Database(report.backupFile as string, { readonly: true });
    try {
      expect((copy.prepare(`SELECT COUNT(*) AS n FROM "Match"`).get() as { n: number }).n).toBe(6);
      const tables = (copy.prepare(`SELECT "name" FROM sqlite_master WHERE type = 'table'`).all() as { name: string }[]).map((row) => row.name);
      expect(tables).not.toContain("DeviceRing");
    } finally {
      copy.close();
    }
    // Starting again changes nothing more.
    expect(runMigrations(dbFile(), migrationsDir())).toEqual({ applied: [], backupFile: null });
  });

  it("loses no matches, entries, results, people or settings", async () => {
    const before = new Database(dbFile(), { readonly: true });
    const count = (handle: Database.Database, table: string) => (handle.prepare(`SELECT COUNT(*) AS n FROM "${table}"`).get() as { n: number }).n;
    const tables = ["Match", "Exchange", "Penalty", "Person", "Entry", "Event", "Ring", "Device", "Staff", "Tournament"];
    const was = Object.fromEntries(tables.map((table) => [table, count(before, table)]));
    // Every column the first version had. Later versions add columns.
    const matchColumns = (before.prepare(`PRAGMA table_info("Match")`).all() as { name: string }[]).map((column) => `"${column.name}"`).join(", ");
    expect(matchColumns).toContain(`"endNote"`);
    const matchesBefore = before.prepare(`SELECT ${matchColumns} FROM "Match" ORDER BY "id"`).all();
    const exchangesBefore = before.prepare(`SELECT * FROM "Exchange" ORDER BY "id"`).all();
    const tournamentBefore = before.prepare(`SELECT "name", "eventCode", "codeEpoch", "ringCount" FROM "Tournament"`).get();
    before.close();

    db = await getDb();
    await closeDb();

    const after = new Database(dbFile(), { readonly: true });
    try {
      expect(Object.fromEntries(tables.map((table) => [table, count(after, table)]))).toEqual(was);
      expect(after.prepare(`SELECT ${matchColumns} FROM "Match" ORDER BY "id"`).all()).toEqual(matchesBefore);
      // The old matches belong to no pool and no bracket.
      expect(after.prepare(`SELECT COUNT(*) AS n FROM "Match" WHERE "stage" IS NOT NULL OR "poolId" IS NOT NULL`).get()).toEqual({ n: 0 });
      expect(after.prepare(`SELECT * FROM "Exchange" ORDER BY "id"`).all()).toEqual(exchangesBefore);
      expect(after.prepare(`SELECT "name", "eventCode", "codeEpoch", "ringCount" FROM "Tournament"`).get()).toEqual(tournamentBefore);
      expect(after.pragma("foreign_key_check")).toEqual([]);
      expect(after.pragma("integrity_check")).toEqual([{ integrity_check: "ok" }]);
    } finally {
      after.close();
    }
  });

  it("shows the same matches and scores on the desk afterwards", async () => {
    db = await getDb();
    const desk = await loadDeskData(db, "desk");
    expect(desk.tournament).toMatchObject({ name: "Test event", eventCode: "RING42", ringCount: 2, overviewPageSeconds: 12 });
    expect(desk.rings[0].matches.map((match) => [match.id, match.status, match.score])).toEqual([
      ["demo-match-1", "finished", { red: 6, blue: 1 }],
      ["demo-match-2", "finished", { red: 0, blue: 1 }],
      ["demo-match-3", "on now", { red: 1, blue: 0 }],
      ["demo-match-4", "waiting", null],
    ]);
    expect(desk.rings[0].matches[0].ending).toBe("Time is up. Red wins");
    // The organiser's private note came through.
    expect(desk.rings[0].matches[1].note).toBe("FIXTURE-PRIVATE-NOTE");
    expect(desk.rings[1].matches.map((match) => [match.red, match.status, match.winner])).toEqual([
      ["Perrin Ashdown", "finished", "red"],
      ["Odalys Reyne", "next", null],
    ]);
    expect(desk.fighters).toHaveLength(10);
    expect(desk.divisions.map((division) => division.name).sort()).toEqual(["Open", "Open sabre", "Try-it longsword"]);
  });

  it("carries on the match that was under way, with its score and clock", async () => {
    db = await getDb();
    const board = await loadBoardState(db, 1);
    expect(board?.current).toMatchObject({
      id: "demo-match-3",
      started: true,
      score: { red: 1, blue: 0 },
      clock: { running: false, elapsedMs: 6_000 },
      call: null,
    });
    expect(board?.lastResult).toMatchObject({ matchId: "demo-match-2", reason: "couldNotContinue", winner: "blue" });
    const view = buildRingView(await loadRingSnapshot(db, 1), [], 0);
    expect(view.current?.match.id).toBe("demo-match-3");
    expect(view.current?.state.score).toEqual({ red: 1, blue: 0 });
    // And it can still be scored and finished.
    const verdicts = await receiveEntries(db, {
      ringNumber: 1,
      deviceId: null,
      sentAt: 0,
      entries: [
        { id: "upgrade-entry-0001", matchId: "demo-match-3", kind: "hit", side: "blue", categoryId: "high", clockMs: 7_000, createdAt: 0 },
        { id: "upgrade-entry-0002", matchId: "demo-match-3", kind: "result", clockMs: 7_000, createdAt: 0 },
      ],
    });
    expect(verdicts).toEqual([{ status: "accepted" }, { status: "accepted" }]);
    expect(await db.match.findUniqueOrThrow({ where: { id: "demo-match-3" } })).toMatchObject({ status: "finished", winner: "blue", redScore: 1, blueScore: 3 });
  });

  it("keeps every match under the rules it was fought with, beside the newer bundled version", async () => {
    db = await getDb();
    const rules = await db.ruleSet.findMany({ orderBy: [{ key: "asc" }, { version: "asc" }] });
    expect(rules.map((row) => [row.key, row.version, row.builtIn]).sort()).toEqual([
      ["fixed-afterblow-longsword", 4, true],
      ["priority-targets-longsword", 1, true],
      ["priority-targets-longsword", 6, true],
    ]);
    const versionOne = rules.find((row) => row.key === "priority-targets-longsword" && row.version === 1);
    const matches = await db.match.findMany();
    expect(matches.every((match) => match.ruleSetId === versionOne?.id)).toBe(true);
  });

  it("keeps each screen on the ring it had claimed", async () => {
    db = await getDb();
    const claims = await db.deviceRing.findMany({ include: { device: true }, orderBy: { ringNumber: "asc" } });
    expect(claims.map((claim) => [claim.device.label, claim.ringNumber])).toEqual([
      ["Test screen 1", 1],
      ["Test screen 2", 2],
    ]);
    const desk = await loadDeskData(db, "desk");
    const byLabel = Object.fromEntries(desk.devices.map((device) => [device.label, [device.role, device.ringNumbers]]));
    expect(byLabel).toEqual({
      "Test screen 1": ["ring", [1]],
      "Test screen 2": ["ring", [2]],
      "Hall TV": ["overview", []],
    });
  });

  it("gives the new screens what they need from the old matches, and still nothing private", async () => {
    db = await getDb();
    const state = (await loadPublicState(db)) as PublicState;
    expect(state.rings.map((ring) => [ring.number, ring.current?.id ?? null, ring.waiting.length])).toEqual([
      [1, "demo-match-3", 1],
      [2, expect.any(String), 0],
    ]);
    expect(state.finished).toHaveLength(3);
    const text = JSON.stringify(state);
    expect(text).not.toContain("FIXTURE-PRIVATE-NOTE");
    expect(text).not.toContain("FIXTURE-PENALTY-REASON");
  });

  it("can use the new features straight away: three rings, moving a match, the made-up tournament again", async () => {
    db = await getDb();
    await loadDemo(db);
    const desk = await loadDeskData(db, "desk");
    expect(desk.tournament.ringCount).toBe(3);
    // The four old matches on ring 1 are not doubled, and the new ones are added.
    expect(desk.rings.map((ring) => ring.matches.length)).toEqual([4, 6, 3]);
    await moveMatch(db, "demo-match-4", 3);
    expect((await loadDeskData(db, "desk")).rings.map((ring) => ring.matches.length)).toEqual([3, 6, 4]);
  });
});
