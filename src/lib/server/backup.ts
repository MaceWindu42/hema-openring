// Copies of the data file: the desk's backup download, and the copy kept
// before an upgrade.
//
// The data file runs in WAL mode, so the newest entries may still be in
// scoring.db-wal beside it: copying scoring.db on its own while the app runs
// could miss them, or catch the file half written. A copy is therefore made
// by the database itself (VACUUM INTO), which reads one consistent picture
// that includes the -wal file, and the copy is then switched to the classic
// single-file mode, so it is complete on its own and opens anywhere, even
// from a read-only USB stick.
import Database from "better-sqlite3";
import type { Db } from "./db";

export function vacuumIntoSql(target: string): string {
  return `VACUUM INTO '${target.replace(/'/g, "''")}'`;
}

// Makes a freshly written copy a single file that needs nothing beside it.
export function makeStandalone(target: string): void {
  const copy = new Database(target);
  try {
    copy.pragma("journal_mode = DELETE");
  } finally {
    copy.close();
  }
}

// Writes a complete, consistent copy of the data file to target, which
// must not exist yet.
export async function writeBackup(db: Db, target: string): Promise<void> {
  await db.$executeRawUnsafe(vacuumIntoSql(target));
  makeStandalone(target);
}
