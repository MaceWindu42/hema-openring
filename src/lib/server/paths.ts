// Where the app keeps its files. Everything that must survive a restart
// lives in one folder, "data", so a backup is a copy of that folder.
import path from "node:path";

export function dataDir(): string {
  return path.resolve(process.env.DATA_DIR || path.join(process.cwd(), "data"));
}

export function dbFile(): string {
  return path.join(dataDir(), "scoring.db");
}

export function secretFile(): string {
  return path.join(dataDir(), "secret.key");
}

export function migrationsDir(): string {
  return path.resolve(process.env.MIGRATIONS_DIR || path.join(process.cwd(), "prisma", "migrations"));
}
