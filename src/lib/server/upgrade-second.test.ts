// Upgrading a data file made by the second version of the app (several
// rings, the overview, the live page and the final call, but no formats,
// pools or brackets) to this one.
//
// src/test/fixtures/second-slice.db is a real data file written by the
// second version's own code, before the layout was changed, with the made-up
// tournament loaded on three rings and:
//   ring 1  demo-match-1  finished: Aldous Venn won 8 to 0 on a 7 point lead,
//                         with an afterblow, a double, a penalty that has a
//                         reason, and a clock change that has a reason
//           demo-match-2  finished: stopped for an injury, with a private note
//           demo-match-3  under way (Rowan Pike 1, Kaveh Darzi 0, clock stopped)
//   ring 2  demo-match-6  finished: Beatrix Thorne won 7 to 0
//           demo-match-5, 7, 8 waiting, and an "Open sabre" match waiting
//   ring 3  demo-match-9  finished: won by forfeit after a final call ran out
//           demo-match-10 waiting, with a final call out for Aldous Venn
//           demo-match-11 waiting, and demo-match-4 moved here from ring 1
//   a rule set imported from a file ("Club custom rules", version 4), used by
//   the "Open sabre" division, which has one person withdrawn
//   three screens: ring 1, one computer holding rings 2 and 3, an overview
//   the overview's page time set to 20 seconds
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { PublicState } from "@/lib/public-types";
import { DEFAULT_RANKING } from "@/lib/scoring/ruleset-schema";
import { runToTheEnd, view } from "@/test/division-helpers";
import { closeDb, getDb, type Db } from "./db";
import { loadDemo } from "./demo";
import { exportRuleSet, importRuleSet, loadDeskData, setDivisionRuleSet } from "./desk";
import { acceptDraw, markDivisionFinal, setDivisionFormat } from "./divisions";
import { runMigrations } from "./migrate";
import { dbFile, migrationsDir } from "./paths";
import { loadPublicState } from "./public-state";
import { receiveEntries } from "./receive";
import { loadBoardState, loadRingSnapshot, rulesFromConfig } from "./ring-state";

const FIXTURE = path.resolve(import.meta.dirname, "../../test/fixtures/second-slice.db");
const SECOND_SLICE_LAYOUT = "20261120070908_several_rings";
const THIS_LAYOUT = "20261120164458_formats_pools_and_brackets";
const LOOKS_LAYOUT = "20261123100000_looks_and_logos";
const FOURTH_LAYOUT = "20261124100000_sudden_death_rings_and_screens";
const FIFTH_LAYOUT = "20261125100000_double_elimination";
const SIXTH_LAYOUT = "20261126100000_check_in_withdrawals_and_rest";
const SEVENTH_LAYOUT = "20261127100000_website_link";

let db: Db;

beforeEach(async () => {
  await closeDb();
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "scoring-upgrade-second-"));
  process.env.DATA_DIR = folder;
  fs.copyFileSync(FIXTURE, path.join(folder, "scoring.db"));
});

afterAll(async () => {
  await closeDb();
});

const count = (handle: Database.Database, table: string) => (handle.prepare(`SELECT COUNT(*) AS n FROM "${table}"`).get() as { n: number }).n;
const columnsOf = (handle: Database.Database, table: string) => (handle.prepare(`PRAGMA table_info("${table}")`).all() as { name: string }[]).map((column) => column.name);

describe("the second-version data file", () => {
  it("really is in the second version's layout", () => {
    const raw = new Database(dbFile(), { readonly: true });
    try {
      const applied = (raw.prepare(`SELECT "name" FROM "_app_migrations" ORDER BY "name"`).all() as { name: string }[]).map((row) => row.name);
      expect(applied).toHaveLength(6);
      expect(applied[applied.length - 1]).toBe(SECOND_SLICE_LAYOUT);
      const tables = (raw.prepare(`SELECT "name" FROM sqlite_master WHERE type = 'table'`).all() as { name: string }[]).map((row) => row.name);
      expect(tables).toContain("DeviceRing");
      expect(tables).not.toContain("Pool");
      expect(columnsOf(raw, "Event")).not.toContain("format");
      expect(columnsOf(raw, "Match")).not.toContain("stage");
      expect(columnsOf(raw, "Entry")).not.toContain("seed");
      expect(Object.fromEntries(["Match", "Exchange", "Penalty", "Person", "Entry", "Event", "RuleSet", "Device", "DeviceRing"].map((table) => [table, count(raw, table)]))).toEqual({
        Match: 12,
        Exchange: 26,
        Penalty: 1,
        Person: 15,
        Entry: 18,
        Event: 4,
        RuleSet: 2,
        Device: 3,
        DeviceRing: 3,
      });
      // The rule sets were saved before a rule set could say how pools are ranked.
      const configs = raw.prepare(`SELECT "config" FROM "RuleSet"`).all() as { config: string }[];
      for (const { config } of configs) expect(JSON.parse(config)).not.toHaveProperty("ranking");
    } finally {
      raw.close();
    }
  });
});

describe("upgrading it", () => {
  it("applies the new layout once, and keeps a copy of the file from before", () => {
    const report = runMigrations(dbFile(), migrationsDir());
    expect(report.applied).toEqual([THIS_LAYOUT, LOOKS_LAYOUT, FOURTH_LAYOUT, FIFTH_LAYOUT, SIXTH_LAYOUT, SEVENTH_LAYOUT, "20261128100000_gear_at_ring", "20261129100000_next_step_guide", "20261130100000_event_days", "20261201100000_event_time_zone", "20261202100000_division_pool_size", "20261203100000_organiser_sign_in", "20261204100000_division_schedule", "20261205100000_ring_stations", "20261206100000_clock_and_rest_at_ring", "20261207100000_website_link_v11", "20261214100000_rehearsal_division"]);
    expect(report.backupFile).toBe(path.join(path.dirname(dbFile()), "backups", `before-upgrade-from-${SECOND_SLICE_LAYOUT}.db`));
    const copy = new Database(report.backupFile as string, { readonly: true });
    try {
      expect(count(copy, "Match")).toBe(12);
      expect(columnsOf(copy, "Event")).not.toContain("format");
    } finally {
      copy.close();
    }
    expect(runMigrations(dbFile(), migrationsDir())).toEqual({ applied: [], backupFile: null });
  });

  it("loses no row and changes no value in any table it rebuilt or left alone", async () => {
    const before = new Database(dbFile(), { readonly: true });
    const tables = ["Match", "Exchange", "Penalty", "Person", "Entry", "Event", "Ring", "Device", "DeviceRing", "Staff", "Tournament"];
    // Every row of every table, by the columns the second version had.
    const was = Object.fromEntries(
      tables.map((table) => {
        const columns = columnsOf(before, table);
        const list = columns.map((column) => `"${column}"`).join(", ");
        const order = columns.includes("id") ? `"id"` : list;
        return [table, { list, order, rows: before.prepare(`SELECT ${list} FROM "${table}" ORDER BY ${order}`).all() }];
      }),
    );
    const ruleSetsBefore = before.prepare(`SELECT * FROM "RuleSet" ORDER BY "id"`).all() as { id: string }[];
    before.close();
    expect(was.Match.rows).toHaveLength(12);

    db = await getDb();
    await closeDb();

    const after = new Database(dbFile(), { readonly: true });
    try {
      for (const table of tables) {
        expect(after.prepare(`SELECT ${was[table].list} FROM "${table}" ORDER BY ${was[table].order}`).all(), table).toEqual(was[table].rows);
      }
      // The saved rule sets are untouched. The newer bundled ones are added beside them.
      const ruleSetsAfter = after.prepare(`SELECT * FROM "RuleSet" ORDER BY "id"`).all() as { id: string }[];
      expect(ruleSetsAfter.filter((row) => ruleSetsBefore.some((old) => old.id === row.id))).toEqual(ruleSetsBefore);
      expect(ruleSetsAfter).toHaveLength(4);
      // Nothing old was put in a pool or a bracket.
      expect(count(after, "Pool")).toBe(0);
      expect(after.prepare(`SELECT COUNT(*) AS n FROM "Match" WHERE "stage" IS NOT NULL OR "poolId" IS NOT NULL OR "round" IS NOT NULL`).get()).toEqual({ n: 0 });
      expect(after.prepare(`SELECT COUNT(*) AS n FROM "Entry" WHERE "poolId" IS NOT NULL OR "seed" IS NOT NULL OR "lots" IS NOT NULL OR "bracketSlot" IS NOT NULL`).get()).toEqual({ n: 0 });
      expect(after.pragma("foreign_key_check")).toEqual([]);
      expect(after.pragma("integrity_check")).toEqual([{ integrity_check: "ok" }]);
    } finally {
      after.close();
    }
  });

  it("shows the same matches, scores, calls and settings on the desk afterwards", async () => {
    db = await getDb();
    const desk = await loadDeskData(db, "desk");
    expect(desk.tournament).toMatchObject({ name: "Test event", eventCode: "RING42", ringCount: 3, overviewPageSeconds: 20 });
    expect(desk.rings[0].matches.map((match) => [match.id, match.status, match.score, match.stage])).toEqual([
      ["demo-match-1", "finished", { red: 8, blue: 0 }, null],
      ["demo-match-2", "finished", { red: 0, blue: 1 }, null],
      ["demo-match-3", "on now", { red: 1, blue: 0 }, null],
    ]);
    expect(desk.rings[0].matches[1].note).toBe("FIXTURE-PRIVATE-NOTE");
    expect(desk.rings[1].matches.map((match) => [match.division, match.status])).toEqual([
      ["Try-it women's longsword", "next"],
      ["Try-it women's longsword", "finished"],
      ["Try-it women's longsword", "waiting"],
      ["Try-it women's longsword", "waiting"],
      ["Open sabre", "waiting"],
    ]);
    expect(desk.rings[2].matches.map((match) => [match.id, match.status, match.call])).toEqual([
      ["demo-match-9", "finished", null],
      ["demo-match-10", "next", "Final call for Aldous Venn"],
      ["demo-match-11", "waiting", null],
      ["demo-match-4", "waiting", null],
    ]);
    expect(desk.rings[2].matches[0].ending).toBe("Red won by forfeit");
    // People, entries and the one withdrawal.
    expect(desk.fighters).toHaveLength(15);
    expect(desk.fighters.find((person) => person.name === "Corwin Hale")).toMatchObject({ divisions: [], withdrawn: ["Open sabre"] });
    expect(desk.fighters.find((person) => person.name === "Perrin Ashdown")).toMatchObject({ tier: "A", hemaRatingsId: "FIXTURE-RATINGS-1", ratingsConsent: true, noPhotos: true });
    // Screens: one on ring 1, one holding rings 2 and 3, and the overview.
    expect(Object.fromEntries(desk.devices.map((device) => [device.label, [device.role, device.ringNumbers]]))).toEqual({
      "Test screen 1": ["ring", [1]],
      "Test screen 2": ["ring", [2, 3]],
      "Hall TV": ["overview", []],
    });
  });

  it("gives every old division the usual format, with nothing drawn", async () => {
    db = await getDb();
    const desk = await loadDeskData(db, "desk");
    expect(desk.divisions.map((division) => [division.name, division.format, division.progress])).toEqual([
      ["Open", "Pools, then elimination", "Not started"],
      ["Try-it longsword", "Pools, then elimination", "Not started"],
      ["Try-it women's longsword", "Pools, then elimination", "Not started"],
      ["Open sabre", "Pools, then elimination", "Not started"],
    ]);
    const shown = await view(db, "demo-division");
    expect(shown).toMatchObject({ format: "poolsThenElimination", bronzeMatch: true, advanceMode: "overall", advanceCount: 8, poolsDrawn: false, advanced: false, final: false });
    expect(shown.entrants).toHaveLength(8);
    expect(shown.matches).toEqual([]);
  });

  it("keeps every match under the rules it was fought with, and reads the older rule set files", async () => {
    db = await getDb();
    const rules = await db.ruleSet.findMany({ orderBy: [{ key: "asc" }, { version: "asc" }] });
    expect(rules.map((row) => [row.key, row.version, row.builtIn, row.formatVersion])).toEqual([
      ["club-custom", 4, false, 1],
      ["fixed-afterblow-longsword", 4, true, 4],
      ["priority-targets-longsword", 2, true, 1],
      ["priority-targets-longsword", 6, true, 4],
    ]);
    const versionTwo = rules[2];
    const custom = rules[0];
    const matches = await db.match.findMany({ include: { event: true } });
    for (const match of matches) expect(match.ruleSetId, match.id).toBe(match.event.name === "Open sabre" ? custom.id : versionTwo.id);
    // A rule set saved before rankings existed is ranked the usual way.
    expect(rulesFromConfig(versionTwo.config).ranking).toEqual(DEFAULT_RANKING);
    expect(rulesFromConfig(custom.config).ranking).toEqual(DEFAULT_RANKING);
    expect((await view(db, "demo-division")).rankingText).toBe("Ranked by wins, then points difference, then points scored, then head to head. If still level: drawing lots.");
    // It still exports, and the exported file imports again as already there.
    const file = await exportRuleSet(db, custom.id);
    expect(await importRuleSet(db, file.text)).toMatchObject({ alreadyThere: true });
  });

  it("carries on the match that was under way and the final call that was out", async () => {
    db = await getDb();
    const board = await loadBoardState(db, 1);
    expect(board?.current).toMatchObject({ id: "demo-match-3", started: true, score: { red: 1, blue: 0 }, clock: { running: false, elapsedMs: 6_000 }, stage: null });
    expect(board?.lastResult).toMatchObject({ matchId: "demo-match-2", reason: "couldNotContinue", winner: "blue" });
    const called = await loadBoardState(db, 3);
    expect(called?.current).toMatchObject({ id: "demo-match-10", started: false, call: { side: "red", name: "Aldous Venn" } });
    const verdicts = await receiveEntries(db, {
      ringNumber: 1,
      deviceId: null,
      sentAt: 0,
      entries: [
        { id: "upgrade-two-0001", matchId: "demo-match-3", kind: "hit", side: "blue", categoryId: "high", clockMs: 7_000, createdAt: 0 },
        { id: "upgrade-two-0002", matchId: "demo-match-3", kind: "result", clockMs: 7_000, createdAt: 0 },
      ],
    });
    expect(verdicts).toEqual([{ status: "accepted" }, { status: "accepted" }]);
    expect(await db.match.findUniqueOrThrow({ where: { id: "demo-match-3" } })).toMatchObject({ status: "finished", winner: "blue", redScore: 1, blueScore: 3 });
    expect((await loadRingSnapshot(db, 2))?.matches.map((match) => match.stage)).toEqual([null, null, null, null]);
  });

  it("gives the public screens what they had, and still nothing private", async () => {
    db = await getDb();
    const state = (await loadPublicState(db)) as PublicState;
    expect(state.pageSeconds).toBe(20);
    expect(state.rings.map((ring) => [ring.number, ring.current?.id ?? null, ring.waiting.length])).toEqual([
      [1, "demo-match-3", 0],
      [2, "demo-match-5", 3],
      [3, "demo-match-10", 2],
    ]);
    expect(state.finished.map((result) => result.id).sort()).toEqual(["demo-match-1", "demo-match-2", "demo-match-6", "demo-match-9"]);
    expect(state.divisions).toEqual([]);
    const text = JSON.stringify(state);
    for (const secret of ["FIXTURE-PRIVATE-NOTE", "FIXTURE-PENALTY-REASON", "FIXTURE-CLOCK-REASON", "FIXTURE-RATINGS-1"]) expect(text).not.toContain(secret);
  });

  it("can run an old division from the draw to the final straight away, under the newer rule set", async () => {
    db = await getDb();
    // The matches that were under way or called are finished first, so
    // nobody is busy.
    await receiveEntries(db, { ringNumber: 1, deviceId: null, sentAt: 0, entries: [{ id: "upgrade-two-0003", matchId: "demo-match-3", kind: "result", clockMs: 6_000, createdAt: 0 }] });
    const newest = await db.ruleSet.findUniqueOrThrow({ where: { key_version: { key: "priority-targets-longsword", version: 6 } } });
    await setDivisionRuleSet(db, "demo-division", newest.id);
    await setDivisionFormat(db, "demo-division", { advanceCount: 4 });
    const seeds = await runToTheEnd(db, "demo-division", { bracketRing: 2 });
    expect(seeds).toHaveLength(4);
    const shown = await view(db, "demo-division");
    expect(shown.rankingText).toBe("Ranked by wins minus losses, then clean exchanges minus dirty ones. Every total is divided by the number of matches fought. If still level: drawing lots.");
    expect(shown.placings?.slice(0, 4).map((item) => [item.place, item.fighter.id])).toEqual(seeds.slice(0, 4).map((id, index) => [index + 1, id]));
    await markDivisionFinal(db, "demo-division", true);
    const state = (await loadPublicState(db)) as PublicState;
    expect(state.divisions).toHaveLength(1);
    expect(state.divisions[0]).toMatchObject({ name: "Try-it longsword", final: true });
    expect(state.divisions[0].bracket?.size).toBe(4);
    // Every old match that had been started is still there, with the scores
    // it had. Only this made-up division's untouched practice matches were
    // taken off when its pools went on the rings.
    expect(await db.match.findUniqueOrThrow({ where: { id: "demo-match-1" } })).toMatchObject({ status: "finished", redScore: 8, blueScore: 0, stage: null });
    const loose = await db.match.findMany({ where: { stage: null } });
    expect(loose).toHaveLength(10);
    // demo-match-10 has entries recorded against it, so it counts as touched
    // and stays.
    expect(loose.map((match) => match.id)).toContain("demo-match-10");
  });

  it("loads the made-up tournament again without doubling it or changing the old divisions", async () => {
    db = await getDb();
    await loadDemo(db);
    const desk = await loadDeskData(db, "desk");
    expect(desk.fighters).toHaveLength(15);
    expect(desk.rings.map((ring) => ring.matches.length)).toEqual([3, 5, 4]);
    // A made-up division loaded by the earlier version keeps what it has.
    expect(desk.divisions.find((division) => division.name === "Try-it women's longsword")?.format).toBe("Pools, then elimination");
    await acceptDraw(db, "demo-division-2", { poolCount: 2, drawNumber: 11 });
    expect((await view(db, "demo-division-2")).pools.map((pool) => pool.members.length).sort()).toEqual([3, 4]);
  });
});
