// The data file on slow storage: WAL mode, "synchronous" kept at FULL,
// copies that are complete on their own, and no writes while screens only
// ask for news.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { freshThreeRings, ringDevice } from "@/test/helpers";
import { GET as backupGet } from "@/app/api/desk/backup/route";
import { GET as deskGet } from "@/app/api/desk/route";
import { GET as meGet } from "@/app/api/device/me/route";
import { GET as liveGet } from "@/app/api/live/route";
import { GET as boardGet } from "@/app/api/rings/[ring]/board/route";
import { GET as scoreGet } from "@/app/api/rings/[ring]/score/route";
import { organiserCookie } from "./auth";
import { backupStamp, writeBackup } from "./backup";
import { checkpointNow, closeDb, getDb, type Db } from "./db";
import { loadDeskData } from "./desk";
import { runMigrations } from "./migrate";
import { dbFile, migrationsDir } from "./paths";
import { forgetPresence } from "./presence";
import { loadBoardState } from "./ring-state";

let db: Db;

beforeEach(async () => {
  forgetPresence();
  db = await freshThreeRings();
});

afterAll(async () => {
  await closeDb();
});

const pragma = async (name: string) => Object.values((await db.$queryRawUnsafe<Record<string, unknown>[]>(`PRAGMA ${name}`))[0])[0];
// Rows changed through the app's one connection since it was opened.
const changes = async () => Number((await db.$queryRawUnsafe<{ n: bigint }[]>("SELECT total_changes() AS n"))[0].n);
const ring = (number: number) => ({ params: Promise.resolve({ ring: String(number) }) });
const asking = (cookie: string, url = "http://localhost:3400/x") => new Request(url, { headers: { cookie } });

function readCopy(file: string) {
  // On its own, in a folder with nothing else in it.
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "scoring-copy-"));
  const alone = path.join(folder, "copy.db");
  fs.copyFileSync(file, alone);
  const copy = new Database(alone, { readonly: true });
  try {
    return {
      integrity: copy.pragma("integrity_check", { simple: true }),
      mode: copy.pragma("journal_mode", { simple: true }),
      name: (copy.prepare(`SELECT "name" FROM "Tournament" WHERE "id" = 'main'`).get() as { name: string } | undefined)?.name ?? "",
      people: (copy.prepare(`SELECT COUNT(*) AS n FROM "Person"`).get() as { n: number }).n,
    };
  } finally {
    copy.close();
  }
}

describe("the data file's settings", () => {
  it("is in WAL mode, with every saved entry waiting until it is really stored", async () => {
    expect(await pragma("journal_mode")).toBe("wal");
    // 2 is FULL: an entry the server said it stored survives a power cut.
    expect(Number(await pragma("synchronous"))).toBe(2);
    expect(Number(await pragma("busy_timeout"))).toBe(5000);
    expect(fs.existsSync(`${dbFile()}-wal`)).toBe(true);
  });

  it("copies saved pages into the data file in the background, not while saving", async () => {
    expect(Number(await pragma("wal_autocheckpoint"))).toBe(0);
    await db.tournament.update({ where: { id: "main" }, data: { name: "Saved a moment ago" } });
    // The worker copies the -wal file's pages into the data file within
    // a few seconds; the data file alone then holds the change.
    let name = "";
    for (let turn = 0; turn < 40 && name !== "Saved a moment ago"; turn += 1) {
      await new Promise((resolve) => setTimeout(resolve, 250));
      name = readCopy(dbFile()).name;
    }
    expect(name).toBe("Saved a moment ago");
  }, 20_000);

  it("stays in WAL mode after a restart", async () => {
    await closeDb();
    db = await getDb();
    expect(await pragma("journal_mode")).toBe("wal");
  });

  it("moves everything into the data file when the app stops, so the file alone is complete", async () => {
    await db.tournament.update({ where: { id: "main" }, data: { name: "Renamed at the end" } });
    expect(fs.statSync(`${dbFile()}-wal`).size).toBeGreaterThan(0);
    checkpointNow(dbFile());
    expect(fs.statSync(`${dbFile()}-wal`).size).toBe(0);
    expect(readCopy(dbFile()).name).toBe("Renamed at the end");
  });
});

describe("copies of the data file in WAL mode", () => {
  it("the desk's backup holds the newest changes, still in the -wal file, and needs nothing beside it", async () => {
    await db.tournament.update({ where: { id: "main" }, data: { name: "Changed just now" } });
    await db.person.create({ data: { name: "Late Arrival", club: "", tournamentId: "main" } });
    // The change has not reached the data file itself yet.
    expect(fs.statSync(`${dbFile()}-wal`).size).toBeGreaterThan(0);

    const target = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "scoring-backup-")), "backup.db");
    await writeBackup(db, target);
    expect(fs.existsSync(`${target}-wal`)).toBe(false);
    const copy = readCopy(target);
    expect(copy).toMatchObject({ integrity: "ok", mode: "delete", name: "Changed just now" });
    expect(copy.people).toBe(await db.person.count());
  });

  it("the download is that same complete copy", async () => {
    await db.tournament.update({ where: { id: "main" }, data: { name: "Downloaded" } });
    const staff = await db.staff.findFirstOrThrow();
    const response = await backupGet(asking(organiserCookie(staff.id).split(";")[0]));
    expect(response.status).toBe(200);
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "scoring-download-")), "download.db");
    fs.writeFileSync(file, new Uint8Array(await response.arrayBuffer()));
    expect(readCopy(file)).toMatchObject({ integrity: "ok", mode: "delete", name: "Downloaded" });
  });

  it("names the download in the event's own time, not the server's clock", async () => {
    // 05:46 UTC on 14 December is 9:46 pm on 13 December in Los Angeles.
    const at = Date.UTC(2026, 11, 14, 5, 46);
    expect(backupStamp(at, "America/Los_Angeles")).toBe("2026-12-13-21-46");
    expect(backupStamp(at, "Europe/London")).toBe("2026-12-14-05-46");
    await db.tournament.update({ where: { id: "main" }, data: { timeZone: "Pacific/Auckland" } });
    const staff = await db.staff.findFirstOrThrow();
    const before = Date.now();
    const response = await backupGet(asking(organiserCookie(staff.id).split(";")[0]));
    const name = /filename="(.+)"/.exec(response.headers.get("Content-Disposition") ?? "")?.[1];
    expect([backupStamp(before, "Pacific/Auckland"), backupStamp(Date.now(), "Pacific/Auckland")].map((stamp) => `openring-backup-${stamp}.db`)).toContain(name);
  });

  it("the copy kept before an upgrade is complete on its own", async () => {
    await db.tournament.update({ where: { id: "main" }, data: { name: "Before the upgrade" } });
    await closeDb();
    // Pretend the newest upgrade has not been applied yet, so the next
    // start applies it again and keeps a copy first.
    const raw = new Database(dbFile());
    const last = (raw.prepare(`SELECT "name" FROM "_app_migrations" ORDER BY "name" DESC LIMIT 1`).get() as { name: string }).name;
    raw.prepare(`DELETE FROM "_app_migrations" WHERE "name" = ?`).run(last);
    raw.close();
    const folder = path.dirname(dbFile());
    const copyOf = path.join(folder, "plain.db");
    fs.copyFileSync(dbFile(), copyOf);
    // A layout with nothing to do for the newest step, so it can run again.
    const migrations = fs.mkdtempSync(path.join(os.tmpdir(), "scoring-migrations-"));
    for (const name of fs.readdirSync(migrationsDir())) {
      const from = path.join(migrationsDir(), name);
      if (!fs.statSync(from).isDirectory()) continue;
      fs.mkdirSync(path.join(migrations, name));
      fs.writeFileSync(path.join(migrations, name, "migration.sql"), name === last ? "SELECT 1;" : fs.readFileSync(path.join(from, "migration.sql")));
    }
    const report = runMigrations(dbFile(), migrations);
    expect(report.applied).toEqual([last]);
    expect(report.backupFile).not.toBeNull();
    expect(readCopy(report.backupFile as string)).toMatchObject({ integrity: "ok", mode: "delete", name: "Before the upgrade" });
    db = await getDb();
  });
});

describe("screens asking for news", () => {
  it("write nothing to the data file, however often they ask", async () => {
    const one = await ringDevice(db, 1);
    const two = await ringDevice(db, 2);
    const staff = await db.staff.findFirstOrThrow();
    const organiser = organiserCookie(staff.id).split(";")[0];
    // The first round may set things up; after that, nothing is written.
    const round = async () => {
      expect((await scoreGet(asking(one.cookie), ring(1))).status).toBe(200);
      expect((await scoreGet(asking(two.cookie), ring(2))).status).toBe(200);
      expect((await boardGet(asking(""), ring(1))).status).toBe(200);
      expect((await meGet(asking(one.cookie))).status).toBe(200);
      expect((await liveGet(asking("", "http://localhost:3400/api/live?for=overview"))).status).toBe(200);
      expect((await deskGet(asking(organiser))).status).toBe(200);
    };
    await round();
    const before = await changes();
    for (let turn = 0; turn < 5; turn += 1) await round();
    expect(await changes()).toBe(before);
  });

  it("still count as connected, from memory, on the desk and the scoreboard", async () => {
    const one = await ringDevice(db, 1);
    await ringDevice(db, 2);
    // Both entered the code a minute ago and have not been heard from since.
    await db.device.updateMany({ data: { lastSeenAt: new Date(Date.now() - 60_000) } });
    await db.deviceRing.updateMany({ data: { lastSeenAt: new Date(Date.now() - 60_000) } });
    expect((await loadBoardState(db, 1))?.scorekeeperConnected).toBe(false);
    await scoreGet(asking(one.cookie), ring(1));
    expect((await loadBoardState(db, 1))?.scorekeeperConnected).toBe(true);
    expect((await loadBoardState(db, 2))?.scorekeeperConnected).toBe(false);
    const desk = await loadDeskData(db, "desk");
    expect(desk.rings.map((item) => item.status.connectedScreens)).toEqual([1, 0, 0]);
    const screens = desk.devices.filter((device) => device.role === "ring");
    expect(screens.map((device) => device.connected).sort()).toEqual([false, true]);
    // Nothing about it was written.
    const stored = await db.deviceRing.findMany();
    expect(stored.every((claim) => claim.lastSeenAt.getTime() < Date.now() - 50_000)).toBe(true);
  });
});
