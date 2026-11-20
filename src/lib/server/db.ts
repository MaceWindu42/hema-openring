// The one connection to the data file.
//
// getDb() makes sure the data folder, the data file and the bundled rule sets
// exist before handing the connection out, so the first start needs no
// manual steps.
import fs from "node:fs";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "@/generated/prisma/client";
import { BUNDLED_RULESETS } from "@/lib/scoring/bundled";
import { runMigrations } from "./migrate";
import { dataDir, dbFile, migrationsDir } from "./paths";

export type Db = PrismaClient;
// The same client, or the one handed to the inside of a transaction.
export type DbOrTx = Parameters<Parameters<PrismaClient["$transaction"]>[0]>[0];

interface Holder {
  file: string;
  ready: Promise<PrismaClient>;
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
  const adapter = new PrismaBetterSqlite3({ url: `file:${file}` });
  const client = new PrismaClient({ adapter });
  await seedBundledRuleSets(client);
  return client;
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

// Closes the connection. Used by tests and before the data file is replaced.
export async function closeDb(): Promise<void> {
  const current = holder.__scoringDb;
  holder.__scoringDb = undefined;
  if (current) {
    const client = await current.ready.catch(() => null);
    await client?.$disconnect();
  }
}
