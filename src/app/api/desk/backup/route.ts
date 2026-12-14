// Downloads a copy of the data file. The copy is made by the database itself
// so that it is complete even while matches are being scored, including
// the newest entries still in the -wal file (see backup.ts).
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { APP_SHORT_NAME } from "@/lib/app";
import { eventZone } from "@/lib/event-days";
import { getTournament, requireOrganiser } from "@/lib/server/auth";
import { backupStamp, writeBackup } from "@/lib/server/backup";
import { getDb } from "@/lib/server/db";
import { noteDownload } from "@/lib/server/desk";
import { route } from "@/lib/server/http";
import { dataDir } from "@/lib/server/paths";

export const GET = route(async (request) => {
  await requireOrganiser(request);
  const db = await getDb();
  const folder = path.join(dataDir(), "backups");
  fs.mkdirSync(folder, { recursive: true });
  const temporary = path.join(folder, `download-${crypto.randomBytes(8).toString("hex")}.db`);
  try {
    await writeBackup(db, temporary);
    const bytes = fs.readFileSync(temporary);
    // For the guide's "Backup downloaded" step, and the Backup tab's "Last
    // backup downloaded at".
    const now = Date.now();
    await noteDownload(db, { backup: true }, now);
    // Named in the event's own time, not the server's clock (often UTC).
    const stamp = backupStamp(now, eventZone((await getTournament(db))?.timeZone));
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type": "application/vnd.sqlite3",
        "Content-Disposition": `attachment; filename="${APP_SHORT_NAME.toLowerCase()}-backup-${stamp}.db"`,
        "Content-Length": String(bytes.length),
        "Cache-Control": "no-store",
      },
    });
  } finally {
    fs.rmSync(temporary, { force: true });
  }
});
