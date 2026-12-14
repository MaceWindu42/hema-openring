// Upgrading a data file to this version, which keeps the club website's
// class times and whether the website takes a division's schedule
// (version 1.1 of the website link).
//
// It starts from the latest fixture, src/test/fixtures/sixteenth-slice.db:
// the fifteenth's made-up tournament (three rings, the first match on
// ring 1 fought and confirmed) taken through the clock times' layout, the
// layout of the version before this one, with a website link set up as
// that version left it: an address and code saved, the website's answers
// kept, one division and two people linked, and two objects in the outbox.
// The upgrade adds five columns to the link and touches nothing else: no
// class times read yet, and the schedule not refused.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb, getDb } from "./db";
import { runMigrations } from "./migrate";
import { dbFile, migrationsDir } from "./paths";
import { DEFAULT_RULESET } from "@/lib/scoring/bundled";
import { addDivision, defaultRuleSetRow } from "./desk";
import { rulesFromConfig } from "./ring-state";
import { loadCommitments } from "./website-link/commitments";
import { loadLinkStatus } from "./website-link/settings";

const FIXTURE = path.resolve(import.meta.dirname, "../../test/fixtures/sixteenth-slice.db");
const SIXTEENTH_SLICE_LAYOUT = "20261206100000_clock_and_rest_at_ring";
const THIS_LAYOUT = "20261207100000_website_link_v11";
const NEW_COLUMNS = ["commitmentsEtag", "commitmentsBody", "commitmentsReadAt", "commitmentsMissing", "scheduleRefused"];

beforeEach(async () => {
  await closeDb();
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "scoring-upgrade-seventeenth-"));
  process.env.DATA_DIR = folder;
  fs.copyFileSync(FIXTURE, path.join(folder, "scoring.db"));
});

afterAll(async () => {
  await closeDb();
});

const columnsOf = (handle: Database.Database, table: string) => (handle.prepare(`PRAGMA table_info("${table}")`).all() as { name: string }[]).map((column) => column.name);

describe("upgrading to the website link's version 1.1 layout", () => {
  it("really starts from the clock times' layout, with a link set up", () => {
    const raw = new Database(dbFile(), { readonly: true });
    try {
      const applied = (raw.prepare(`SELECT "name" FROM "_app_migrations" ORDER BY "name"`).all() as { name: string }[]).map((row) => row.name);
      expect(applied[applied.length - 1]).toBe(SIXTEENTH_SLICE_LAYOUT);
      for (const column of NEW_COLUMNS) expect(columnsOf(raw, "WebsiteLink")).not.toContain(column);
      expect(raw.prepare(`SELECT COUNT(*) AS n FROM "WebsiteLink"`).get()).toEqual({ n: 1 });
      expect(raw.prepare(`SELECT COUNT(*) AS n FROM "LinkObject"`).get()).toEqual({ n: 2 });
    } finally {
      raw.close();
    }
  });

  it("applies the new layout once, and keeps a copy of the file from before", () => {
    const report = runMigrations(dbFile(), migrationsDir());
    expect(report.applied).toEqual([THIS_LAYOUT, "20261214100000_rehearsal_division"]);
    expect(report.backupFile).toBe(path.join(path.dirname(dbFile()), "backups", `before-upgrade-from-${SIXTEENTH_SLICE_LAYOUT}.db`));
    expect(fs.existsSync(report.backupFile as string)).toBe(true);
    expect(runMigrations(dbFile(), migrationsDir())).toEqual({ applied: [], backupFile: null });
  });

  it("loses no row and changes no value, and the link has read no class times and has not been refused a schedule", async () => {
    const before = new Database(dbFile(), { readonly: true });
    const tables = ["Match", "Exchange", "Penalty", "Person", "Entry", "GearCheck", "Event", "EventDay", "DayCheckIn", "Pool", "Ring", "Device", "DeviceRing", "Staff", "Tournament", "RuleSet", "Logo", "Look", "LinkObject", "Station", "WebsiteLink"];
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
    expect(was.WebsiteLink.rows.length).toBe(1);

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
      expect(after.prepare(`SELECT ${NEW_COLUMNS.map((column) => `"${column}"`).join(", ")} FROM "WebsiteLink"`).all()).toEqual([
        { commitmentsEtag: null, commitmentsBody: null, commitmentsReadAt: null, commitmentsMissing: 0, scheduleRefused: 0 },
      ]);
      expect(after.pragma("foreign_key_check")).toEqual([]);
      expect(after.pragma("integrity_check")).toEqual([{ integrity_check: "ok" }]);
    } finally {
      after.close();
    }
  });

  it("shows the upgraded link as it was, with its class times still to be read", async () => {
    const db = await getDb();
    const status = await loadLinkStatus(db);
    expect(status).toMatchObject({ baseUrl: "http://127.0.0.1:3999/api/scoring/v1", hasCode: true, enabled: true, sendSeconds: 30, websiteName: "Example Autumn Open", scheduleRefused: false });
    expect(status.classTimes).toEqual({ state: "none yet", readAt: null, classesRunning: null, list: [], unlinked: 0 });
    expect(status.linkedDivisions.map((item) => item.id)).toEqual(["demo-division"]);
    expect(await loadCommitments(db)).toEqual([]);
  });

  it("keeps every division made before on totals, while a new division averages by matches fought", async () => {
    const db = await getDb();
    const before = await db.event.findMany({ include: { ruleSet: true } });
    expect(before.length).toBeGreaterThan(0);
    // The divisions point at the rule set version they were made with,
    // which is not changed: their pool tables rank exactly as before.
    for (const division of before) expect(rulesFromConfig(division.ruleSet.config).ranking.average, division.name).toBe(false);
    // A division made now starts on the newest bundled version, which
    // averages.
    const usual = await defaultRuleSetRow(db);
    const made = await addDivision(db, { name: "Made after the upgrade", ruleSetId: usual.id });
    const row = await db.event.findUniqueOrThrow({ where: { id: made }, include: { ruleSet: true } });
    expect(row.ruleSet).toMatchObject({ key: DEFAULT_RULESET.id, version: DEFAULT_RULESET.version });
    expect(rulesFromConfig(row.ruleSet.config).ranking.average).toBe(true);
  });
});
