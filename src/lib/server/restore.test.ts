// Putting a backup back from the desk: the upload is checked and described,
// the current event's code is needed, the old data file is kept as a safety
// copy, and the app goes on with the restored data without a restart.
import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { GET as backupGet } from "@/app/api/desk/backup/route";
import { POST as restorePost, PUT as restorePut } from "@/app/api/desk/restore/route";
import { freshThreeRings, ringDevice } from "@/test/helpers";
import { deviceFromToken, organiserCookie, organiserFromToken } from "./auth";
import { closeDb, getDb, swapDataFile, type Db } from "./db";
import { DAMAGED, NEWER, NOT_A_BACKUP, UPLOAD_GONE, WRONG_CODE, madeAtFromName, receiveUpload, type BackupSummary, type CurrentState } from "./restore";
import { dataDir, dbFile, migrationsDir } from "./paths";

const FIRST_SLICE = path.resolve(import.meta.dirname, "../../test/fixtures/first-slice.db");

let db: Db;
let cookie: string;

beforeEach(async () => {
  db = await freshThreeRings();
  const staff = await db.staff.findFirstOrThrow();
  cookie = organiserCookie(staff.id, staff.signInEpoch).split(";")[0];
});

afterAll(async () => {
  await closeDb();
});

const HOST = "scores.test";

// Every answer the address can give, for reading in the tests.
type Answer = { error: string; upload: string; backup: BackupSummary; current: CurrentState; safetyCopy: string; upgraded: boolean };

async function downloadBackup(): Promise<Buffer> {
  const response = await backupGet(new Request(`http://${HOST}/api/desk/backup`, { headers: { cookie, host: HOST } }));
  expect(response.status).toBe(200);
  return Buffer.from(await response.arrayBuffer());
}

async function upload(bytes: Buffer | string, fileName = "openring-backup-2026-12-13-21-46.db", as = cookie) {
  const response = await restorePut(
    new Request(`http://${HOST}/api/desk/restore`, {
      method: "PUT",
      headers: { cookie: as, host: HOST, origin: `http://${HOST}`, "content-type": "application/octet-stream", "x-file-name": encodeURIComponent(fileName) },
      body: typeof bytes === "string" ? bytes : new Uint8Array(bytes),
    }),
  );
  return { status: response.status, body: (await response.json()) as Answer };
}

async function post(body: object, as = cookie) {
  const response = await restorePost(
    new Request(`http://${HOST}/api/desk/restore`, {
      method: "POST",
      headers: { cookie: as, host: HOST, origin: `http://${HOST}`, "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
  return { status: response.status, body: (await response.json()) as Answer };
}

const filesInData = () => fs.readdirSync(dataDir());

// Changes made after the backup was taken: a new person, a finished match
// and a new name.
async function changeThings(current: Db) {
  await current.person.create({ data: { tournamentId: "main", name: "Added After Backup", club: "Nowhere Club" } });
  await current.tournament.update({ where: { id: "main" }, data: { name: "Renamed after the backup" } });
  const match = await current.match.findFirstOrThrow({ where: { status: "queued" }, orderBy: { position: "asc" } });
  await current.match.update({ where: { id: match.id }, data: { status: "finished", winner: "red", endReason: "time", redScore: 3, blueScore: 1, startedAt: new Date(), finishedAt: new Date() } });
}

describe("restoring a backup from the desk", () => {
  it("puts the backup back: a round trip, with a safety copy of what was there", async () => {
    const before = { people: await db.person.count(), divisions: await db.event.count(), finished: await db.match.count({ where: { status: "finished" } }) };
    const bytes = await downloadBackup();
    await changeThings(db);

    const checked = await upload(bytes);
    expect(checked.status).toBe(200);
    const backup = checked.body.backup;
    expect(backup.eventName).toBe("Test event");
    expect(backup.people).toBe(before.people);
    expect(backup.finishedMatches).toBe(before.finished);
    expect(backup.divisions).toBe(before.divisions);
    expect(backup.dates).toHaveLength(1);
    expect(backup.madeAt).toEqual({ date: "2026-12-13", time: "21:46" });
    expect(backup.dataVersion).toBe(backup.serverDataVersion);
    expect(backup.staysSignedIn).toBe(true);
    expect(backup.sameCode).toBe(true);
    expect(backup.organisers).toEqual(["desk"]);
    expect(checked.body.current.eventName).toBe("Renamed after the backup");
    // Nothing has changed yet.
    expect((await (await getDb()).tournament.findUniqueOrThrow({ where: { id: "main" } })).name).toBe("Renamed after the backup");

    const done = await post({ action: "restore", upload: checked.body.upload, eventCode: "ring 42", fileName: "openring-backup-2026-12-13-21-46.db" });
    expect(done.status, JSON.stringify(done.body)).toBe(200);
    expect(done.body.safetyCopy).toMatch(/^scoring-before-restore-\d{4}-\d{2}-\d{2}-\d{2}-\d{2}\.db$/);
    expect(done.body.upgraded).toBe(false);

    // The app goes on with the restored data, with no restart.
    const now = await getDb();
    expect(now).not.toBe(db);
    expect((await now.tournament.findUniqueOrThrow({ where: { id: "main" } })).name).toBe("Test event");
    expect(await now.person.count()).toBe(before.people);
    expect(await now.person.count({ where: { name: "Added After Backup" } })).toBe(0);
    expect(await now.match.count({ where: { status: "finished" } })).toBe(before.finished);
    // And keeps saving to it.
    await now.person.create({ data: { tournamentId: "main", name: "Added After Restore" } });
    expect(await now.person.count({ where: { name: "Added After Restore" } })).toBe(1);

    // The data file from before is kept whole, on its own.
    const safety = path.join(dataDir(), done.body.safetyCopy);
    expect(fs.existsSync(`${safety}-wal`)).toBe(false);
    const copy = new Database(safety, { readonly: true });
    try {
      expect(copy.pragma("integrity_check", { simple: true })).toBe("ok");
      expect((copy.prepare(`SELECT "name" FROM "Tournament"`).get() as { name: string }).name).toBe("Renamed after the backup");
      expect((copy.prepare(`SELECT COUNT(*) AS n FROM "Person" WHERE "name" = 'Added After Backup'`).get() as { n: number }).n).toBe(1);
    } finally {
      copy.close();
    }
    // No upload is left waiting.
    expect(filesInData().filter((name) => name.startsWith("restore-upload-"))).toEqual([]);
  });

  it("needs the current event's code, and changes nothing without it", async () => {
    const bytes = await downloadBackup();
    await changeThings(db);
    const checked = await upload(bytes);
    expect(checked.status).toBe(200);

    const wrong = await post({ action: "restore", upload: checked.body.upload, eventCode: "NOTIT1" });
    expect(wrong.status).toBe(400);
    expect(wrong.body.error).toBe(WRONG_CODE);
    const empty = await post({ action: "restore", upload: checked.body.upload, eventCode: "" });
    expect(empty.body.error).toBe(WRONG_CODE);
    expect((await (await getDb()).tournament.findUniqueOrThrow({ where: { id: "main" } })).name).toBe("Renamed after the backup");
    expect(filesInData().some((name) => name.startsWith("scoring-before-restore-"))).toBe(false);

    // The upload still waits for the right code.
    const right = await post({ action: "restore", upload: checked.body.upload, eventCode: "RING42" });
    expect(right.status).toBe(200);
  });

  it("refuses a file that is not an OpenRing backup", async () => {
    const text = await upload("name,club\nAvery,Made-up Club\n", "people.csv");
    expect(text.status).toBe(400);
    expect(text.body.error).toBe(NOT_A_BACKUP);

    // A database, but not OpenRing's.
    const other = path.join(dataDir(), "other.db");
    const foreign = new Database(other);
    foreign.exec(`CREATE TABLE "Recipe" ("id" INTEGER PRIMARY KEY, "name" TEXT)`);
    foreign.close();
    const database = await upload(fs.readFileSync(other), "other.db");
    expect(database.status).toBe(400);
    expect(database.body.error).toBe(NOT_A_BACKUP);
    // Refused uploads are not kept.
    expect(filesInData().filter((name) => name.startsWith("restore-upload-"))).toEqual([]);
  });

  it("refuses a damaged backup", async () => {
    const bytes = await downloadBackup();
    const cut = await upload(bytes.subarray(0, Math.floor(bytes.length / 2)));
    expect(cut.status).toBe(400);
    expect(cut.body.error).toBe(DAMAGED);

    // Scribbled over in the middle, with the start intact.
    const spoiled = Buffer.from(bytes);
    for (let at = 4096; at < spoiled.length - 4096; at += 1) spoiled[at] = (at * 7) & 0xff;
    const scribbled = await upload(spoiled);
    expect(scribbled.status).toBe(400);
    expect(scribbled.body.error).toBe(DAMAGED);
    expect(filesInData().filter((name) => name.startsWith("restore-upload-"))).toEqual([]);
  });

  it("refuses a backup from a newer version, and says to update the server first", async () => {
    const bytes = await downloadBackup();
    const newer = path.join(dataDir(), "newer.db");
    fs.writeFileSync(newer, bytes);
    const raw = new Database(newer);
    raw.prepare(`INSERT INTO "_app_migrations" ("name", "checksum", "appliedAt") VALUES (?, ?, ?)`).run("29991231000000_from_a_later_version", "x", new Date().toISOString());
    raw.close();
    const answer = await upload(fs.readFileSync(newer));
    expect(answer.status).toBe(400);
    expect(answer.body.error).toBe(NEWER);
    expect(answer.body.error).toContain("Update the server first");
  });

  it("takes a backup from an older version and brings it up to date", async () => {
    const checked = await upload(fs.readFileSync(FIRST_SLICE), "openring-backup-2026-11-20-09-00.db");
    expect(checked.status, JSON.stringify(checked.body)).toBe(200);
    const known = fs.readdirSync(migrationsDir()).filter((name) => fs.existsSync(path.join(migrationsDir(), name, "migration.sql"))).length;
    expect(checked.body.backup.dataVersion).toBe(5);
    expect(checked.body.backup.serverDataVersion).toBe(known);
    expect(checked.body.backup.dates).toEqual([]);
    expect(checked.body.backup.finishedMatches).toBeGreaterThan(0);

    const done = await post({ action: "restore", upload: checked.body.upload, eventCode: "RING42" });
    expect(done.status, JSON.stringify(done.body)).toBe(200);
    expect(done.body.upgraded).toBe(true);
    const now = await getDb();
    const applied = await now.$queryRawUnsafe<{ n: bigint }[]>(`SELECT COUNT(*) AS n FROM "_app_migrations"`);
    expect(Number(applied[0].n)).toBe(known);
    expect(await now.match.count({ where: { id: "demo-match-1", status: "finished" } })).toBe(1);
  });

  it("is for organisers only", async () => {
    const bytes = await downloadBackup();
    const nobody = await upload(bytes, "openring-backup-2026-12-13-21-46.db", "");
    expect(nobody.status).toBe(401);
    const restore = await post({ action: "restore", upload: "0".repeat(24), eventCode: "RING42" }, "");
    expect(restore.status).toBe(401);
    expect(filesInData().filter((name) => name.startsWith("restore-upload-"))).toEqual([]);
  });

  it("warns about a match being scored now, and says who stays signed in", async () => {
    const bytes = await downloadBackup();
    const staff = await db.staff.findFirstOrThrow();
    // A password change after the backup: the backup's sign-in is older.
    await db.staff.update({ where: { id: staff.id }, data: { signInEpoch: staff.signInEpoch + 1 } });
    const fresh = organiserCookie(staff.id, staff.signInEpoch + 1).split(";")[0];
    const match = await db.match.findFirstOrThrow({ where: { status: "queued", ring: { number: 2 } }, orderBy: { position: "asc" } });
    await db.match.update({ where: { id: match.id }, data: { startedAt: new Date() } });

    const checked = await upload(bytes, "openring-backup-2026-12-13-21-46.db", fresh);
    expect(checked.status).toBe(200);
    expect(checked.body.current.ringsScoring).toEqual([2]);
    expect(checked.body.backup.staysSignedIn).toBe(false);

    const done = await post({ action: "restore", upload: checked.body.upload, eventCode: "RING42" }, fresh);
    expect(done.status).toBe(200);
    // The newer sign-in is not in the backup; the older one works again.
    expect(await organiserFromToken(decodeURIComponent(fresh.split("=")[1]))).toBeNull();
    expect(await organiserFromToken(decodeURIComponent(cookie.split("=")[1]))).not.toBeNull();
  });

  it("keeps screens that had joined before the backup, and not ones that joined after", async () => {
    const before = await ringDevice(db, 1);
    const bytes = await downloadBackup();
    const after = await ringDevice(db, 2);
    const checked = await upload(bytes);
    expect(checked.body.backup.screens).toBe(1);
    expect((await post({ action: "restore", upload: checked.body.upload, eventCode: "RING42" })).status).toBe(200);
    const token = (value: string) => decodeURIComponent(value.split("=")[1]);
    expect(await deviceFromToken(token(before.cookie), false)).not.toBeNull();
    expect(await deviceFromToken(token(after.cookie), false)).toBeNull();
  });

  it("makes requests that arrive during the swap wait for the restored data", async () => {
    const bytes = await downloadBackup();
    await changeThings(db);
    const checked = await upload(bytes);
    const restoring = post({ action: "restore", upload: checked.body.upload, eventCode: "RING42" });
    // Asked for while the swap is under way.
    await new Promise((resolve) => setTimeout(resolve, 20));
    const during = getDb().then((client) => client.tournament.findUniqueOrThrow({ where: { id: "main" } }));
    expect((await restoring).status).toBe(200);
    expect((await during).name).toBe("Test event");
    expect(fs.existsSync(dbFile())).toBe(true);
  });

  it("refuses an upload id that is not waiting, and can throw an upload away", async () => {
    const gone = await post({ action: "restore", upload: "../scoring", eventCode: "RING42" });
    expect(gone.body.error).toBe(UPLOAD_GONE);
    const checked = await upload(await downloadBackup());
    expect((await post({ action: "cancel", upload: checked.body.upload })).status).toBe(200);
    expect(filesInData().filter((name) => name.startsWith("restore-upload-"))).toEqual([]);
    const after = await post({ action: "restore", upload: checked.body.upload, eventCode: "RING42" });
    expect(after.body.error).toBe(UPLOAD_GONE);
  });

  it("puts the old data file back when the new one cannot be opened", async () => {
    const aside = path.join(dataDir(), "aside.db");
    const swapping = swapDataFile((file) => {
      fs.renameSync(file, aside);
      fs.writeFileSync(file, "this is not a data file at all, and opening it fails");
      return () => {
        fs.rmSync(file, { force: true });
        fs.renameSync(aside, file);
      };
    });
    await expect(swapping).rejects.toThrow();
    const now = await getDb();
    expect((await now.tournament.findUniqueOrThrow({ where: { id: "main" } })).name).toBe("Test event");
    await now.person.create({ data: { tournamentId: "main", name: "Still Saving" } });
    expect(await now.person.count({ where: { name: "Still Saving" } })).toBe(1);
  });

  it("stops an upload that is too large and keeps nothing of it", async () => {
    const big = new Blob([new Uint8Array(64 * 1024)]).stream();
    await expect(receiveUpload(big, 1024)).rejects.toThrow("larger than 200 MB");
    expect(filesInData().filter((name) => name.startsWith("restore-upload-"))).toEqual([]);
  });

  it("reads when a backup was made from its name", () => {
    expect(madeAtFromName("openring-backup-2026-12-13-21-46.db")).toEqual({ date: "2026-12-13", time: "21:46" });
    expect(madeAtFromName("openring-backup-2026-12-13-21-46 (1).db")).toEqual({ date: "2026-12-13", time: "21:46" });
    expect(madeAtFromName("scoring.db")).toBeNull();
    expect(madeAtFromName("openring-backup-2026-13-13-21-46.db")).toBeNull();
  });
});
