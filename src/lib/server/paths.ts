// Where the app keeps its files. Everything that must survive a restart
// lives in one folder, "data", so a backup is a copy of that folder.
import path from "node:path";

// The "turbopackIgnore" notes below tell the build tool that these folders
// are only known when the app runs, so it should not try to bundle them.

export function dataDir(): string {
  return path.resolve(/*turbopackIgnore: true*/ process.env.DATA_DIR || path.join(/*turbopackIgnore: true*/ process.cwd(), "data"));
}

export function dbFile(): string {
  return path.join(dataDir(), "scoring.db");
}

export function secretFile(): string {
  return path.join(dataDir(), "secret.key");
}

export function migrationsDir(): string {
  return path.resolve(
    /*turbopackIgnore: true*/ process.env.MIGRATIONS_DIR || path.join(/*turbopackIgnore: true*/ process.cwd(), "prisma", "migrations"),
  );
}
