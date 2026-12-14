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
import { wallClock } from "@/lib/event-days";
import type { Db } from "./db";

// The date and time in a backup's file name, in the event's time zone, so
// a copy made at 9:46 pm is named 21-46 wherever the server's clock runs:
// "2026-12-13-21-46".
export function backupStamp(ms: number, zone: string): string {
  const wall = wallClock(ms, zone);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${wall.year}-${pad(wall.month)}-${pad(wall.day)}-${pad(wall.hour)}-${pad(wall.minute)}`;
}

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
