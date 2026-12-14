// The one connection to the data file.
//
// getDb() makes sure the data folder, the data file and the bundled rule sets
// exist before handing the connection out, so the first start needs no
// manual steps.
//
// The data file is kept in WAL mode (set by runMigrations, and kept in the
// file): a saved entry is one append to the scoring.db-wal file beside it
// and one wait for the storage, instead of the several the classic mode
// needs. That matters on a slow USB stick, where each wait can be long and
// the server answers nobody meanwhile. The -wal and -shm files belong with
// the data file and must stay in the same folder.
//
// "synchronous = FULL": an entry the server has said it stored is on the
// storage before the answer goes out, so it survives a power cut. NORMAL
// would skip that wait, and a power cut could lose the last entries even
// though the scorekeeper was told they were safe.
import fs from "node:fs";
import Database from "better-sqlite3";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "@/generated/prisma/client";
import { BUNDLED_RULESETS } from "@/lib/scoring/bundled";
import { startCheckpointer, type Checkpointer } from "./checkpointer";
import { ensureFirstDay } from "./days";
import { runMigrations } from "./migrate";
import { dataDir, dbFile, migrationsDir } from "./paths";

export type Db = PrismaClient;
// The same client, or the one handed to the inside of a transaction.
export type DbOrTx = Parameters<Parameters<PrismaClient["$transaction"]>[0]>[0];

interface Holder {
  file: string;
  ready: Promise<PrismaClient>;
  checkpointer?: Checkpointer;
}

// Kept on globalThis so that the development server's reloads reuse it.
const holder = globalThis as unknown as { __scoringDb?: Holder };

async function open(file: string): Promise<PrismaClient> {
  fs.mkdirSync(dataDir(), { recursive: true });
  const report = runMigrations(file, migrationsDir());
  if (report.applied.length > 0) {
    console.log(`[data] Applied ${report.applied.length} database upgrade(s) to ${file}`);
    if (report.backupFile) console.log(`[data] A copy from before the upgrade is at ${report.backupFile}`);
  }
  // How long to wait for another program holding the data file (someone
  // reading it with a database tool), before giving up.
  const adapter = new PrismaBetterSqlite3({ url: `file:${file}`, timeout: BUSY_TIMEOUT_MS });
  const client = new PrismaClient({ adapter });
  await client.$executeRawUnsafe("PRAGMA synchronous = FULL");
  const [mode] = await client.$queryRawUnsafe<{ journal_mode: string }[]>("PRAGMA journal_mode");
  if (mode?.journal_mode !== "wal") console.warn(`[data] The data file is in ${mode?.journal_mode} mode, not WAL. Saving will be slower.`);
  // Copying the -wal file's pages into the data file happens in a worker,
  // off the server's one thread (see checkpointer.ts).
  await client.$queryRawUnsafe("PRAGMA wal_autocheckpoint = 0");
  const checkpointer = startCheckpointer(file, (error) => {
    console.warn(`[data] Background checkpoints stopped, so saving does them again: ${error instanceof Error ? error.message : String(error)}`);
    void client.$queryRawUnsafe("PRAGMA wal_autocheckpoint = 1000").catch(() => undefined);
  });
  if (holder.__scoringDb?.file === file) holder.__scoringDb.checkpointer = checkpointer;
  else void checkpointer.stop();
  checkpointOnExit();
  await seedBundledRuleSets(client);
  // An event from an earlier version is given its one day.
  await ensureFirstDay(client);
  return client;
}

export const BUSY_TIMEOUT_MS = 5000;

// When the app stops (Docker sends it a stop signal, and Next.js then ends
// the process), everything in scoring.db-wal is moved into scoring.db and
// the -wal file emptied. Then scoring.db on its own is the whole event, so
// copying or replacing just that file while the app is stopped is safe.
// After a power cut the -wal file is kept and read back at the next start.
function checkpointOnExit(): void {
  const flags = globalThis as unknown as { __scoringDbExit?: boolean };
  if (flags.__scoringDbExit) return;
  flags.__scoringDbExit = true;
  process.once("exit", () => {
    const file = holder.__scoringDb?.file;
    if (file) checkpointNow(file);
  });
}

// Moves everything in the -wal file into the data file and empties it.
export function checkpointNow(file: string): void {
  try {
    if (!fs.existsSync(file)) return;
    const db = new Database(file, { timeout: 1000 });
    try {
      db.pragma("wal_checkpoint(TRUNCATE)");
    } finally {
      db.close();
    }
  } catch {
    // Stopping anyway: the -wal file is read back at the next start.
  }
}

async function seedBundledRuleSets(db: PrismaClient): Promise<void> {
  for (const rules of BUNDLED_RULESETS) {
    const found = await db.ruleSet.findUnique({ where: { key_version: { key: rules.id, version: rules.version } } });
    if (!found) {
      await db.ruleSet.create({
        data: {
          key: rules.id,
          version: rules.version,
          name: rules.name,
          formatVersion: rules.formatVersion,
          config: JSON.stringify(rules),
          builtIn: true,
        },
      });
    }
  }
}

export function getDb(): Promise<PrismaClient> {
  const file = dbFile();
  if (!holder.__scoringDb || holder.__scoringDb.file !== file) {
    const ready = open(file);
    holder.__scoringDb = { file, ready };
    // If opening fails, forget the attempt so the next request tries again.
    ready.catch(() => {
      if (holder.__scoringDb?.ready === ready) holder.__scoringDb = undefined;
    });
  }
  return holder.__scoringDb.ready;
}

// How long requests already under way get to finish with the old
// connection before it is closed, when the data file is swapped.
export const SWAP_GRACE_MS = 300;

// Puts another data file in place while the app runs: the desk's Restore
// (see restore.ts). From the start, every request that asks for the
// connection waits, so nothing reads or writes a half swapped file. Requests
// already under way get a moment to finish, then the old connection and its
// checkpoint worker are closed. "replace" swaps the files on disk and gives
// back a way to undo that. The new file is then opened as at a start, which
// upgrades an older one. If it cannot be opened, the swap is undone, the
// old file is opened again and the error is passed on. If "replace" itself
// fails, it must leave the old file where it was.
export async function swapDataFile(replace: (file: string) => () => void): Promise<void> {
  const file = dbFile();
  const current = holder.__scoringDb;
  const oldClient = current ? await current.ready.catch(() => null) : null;
  let settle!: (client: PrismaClient) => void;
  let refuse!: (error: unknown) => void;
  const ready = new Promise<PrismaClient>((resolve, reject) => {
    settle = resolve;
    refuse = reject;
  });
  const next: Holder = { file, ready };
  holder.__scoringDb = next;
  ready.catch(() => {
    if (holder.__scoringDb === next) holder.__scoringDb = undefined;
  });
  await new Promise((resolve) => setTimeout(resolve, SWAP_GRACE_MS));
  await current?.checkpointer?.stop();
  await oldClient?.$disconnect().catch(() => undefined);
  let undo: (() => void) | null = null;
  try {
    undo = replace(file);
    settle(await open(file));
  } catch (error) {
    await next.checkpointer?.stop();
    next.checkpointer = undefined;
    try {
      undo?.();
      settle(await open(file));
    } catch (again) {
      refuse(again);
    }
    throw error;
  }
}

// Closes the connection. Used by tests and before the data file is replaced.
export async function closeDb(): Promise<void> {
  const current = holder.__scoringDb;
  holder.__scoringDb = undefined;
  if (current) {
    const client = await current.ready.catch(() => null);
    await current.checkpointer?.stop();
    await client?.$disconnect();
  }
}
