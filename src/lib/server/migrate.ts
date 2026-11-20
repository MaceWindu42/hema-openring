// Creates the data file on first start and upgrades it on later starts.
//
// The SQL files in prisma/migrations are applied in name order, each one
// once, and the names of the ones applied are remembered in the data file.
// Nobody has to run a database command by hand.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import Database from "better-sqlite3";

export interface MigrationReport {
  applied: string[];
  backupFile: string | null;
}

export function runMigrations(dbPath: string, migrationsPath: string): MigrationReport {
  if (!fs.existsSync(migrationsPath)) {
    throw new Error(`The folder of database upgrades is missing: ${migrationsPath}`);
  }
  const names = fs
    .readdirSync(migrationsPath, { withFileTypes: true })
    .filter((item) => item.isDirectory() && fs.existsSync(path.join(migrationsPath, item.name, "migration.sql")))
    .map((item) => item.name)
    .sort();

  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const existed = fs.existsSync(dbPath);
  const db = new Database(dbPath);
  try {
    db.exec(
      `CREATE TABLE IF NOT EXISTS "_app_migrations" (
        "name" TEXT NOT NULL PRIMARY KEY,
        "checksum" TEXT NOT NULL,
        "appliedAt" TEXT NOT NULL
      )`,
    );
    const done = new Set(
      (db.prepare(`SELECT "name" FROM "_app_migrations"`).all() as { name: string }[]).map((row) => row.name),
    );
    const pending = names.filter((name) => !done.has(name));
    if (pending.length === 0) return { applied: [], backupFile: null };

    // Keep a copy of a data file that already holds something before
    // changing its layout.
    let backupFile: string | null = null;
    if (existed && done.size > 0) {
      const backups = path.join(path.dirname(dbPath), "backups");
      fs.mkdirSync(backups, { recursive: true });
      const stamp = new Date().toISOString().replace(/[:.]/g, "-");
      backupFile = path.join(backups, `before-upgrade-${stamp}.db`);
      db.exec(`VACUUM INTO '${backupFile.replace(/'/g, "''")}'`);
    }

    for (const name of pending) {
      const sql = fs.readFileSync(path.join(migrationsPath, name, "migration.sql"), "utf8");
      const checksum = crypto.createHash("sha256").update(sql).digest("hex");
      // Table rebuilds need foreign key checks off while they run. They are
      // checked by hand before the change is kept.
      db.pragma("foreign_keys = OFF");
      db.exec("BEGIN");
      try {
        db.exec(sql);
        const broken = db.pragma("foreign_key_check") as unknown[];
        if (broken.length > 0) {
          throw new Error(`Upgrade ${name} would leave ${broken.length} broken links between tables.`);
        }
        db.prepare(`INSERT INTO "_app_migrations" ("name", "checksum", "appliedAt") VALUES (?, ?, ?)`).run(
          name,
          checksum,
          new Date().toISOString(),
        );
        db.exec("COMMIT");
      } catch (error) {
        if (db.inTransaction) db.exec("ROLLBACK");
        throw error;
      }
    }
    return { applied: pending, backupFile };
  } finally {
    db.close();
  }
}
