// Upgrading a data file from before check-in helpers to this version, which
// reads each person's role to decide what they may do at the desk. The file
// needs no change of layout: the role column was always there, and every
// sign-in made before is an organiser. This checks they keep the whole desk.
//
// It starts from the latest fixture, src/test/fixtures/sixteenth-slice.db
// (the made-up tournament, one organiser signed in before the upgrade).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { GET as deskGet, POST as deskPost } from "@/app/api/desk/route";
import { GET as backupGet } from "@/app/api/desk/backup/route";
import { GET as checkInGet } from "@/app/api/desk/check-in/route";
import { GET as organisersGet } from "@/app/api/desk/organisers/route";
import { GET as updatesGet } from "@/app/api/desk/updates/route";
import { ORGANISER_ROLE } from "@/lib/staff-roles";
import { organiserFromToken, ORGANISER_COOKIE } from "./auth";
import { closeDb, getDb } from "./db";
import { dbFile } from "./paths";
import { getSecret } from "./secret";
import { signToken } from "./tokens";

const FIXTURE = path.resolve(import.meta.dirname, "../../test/fixtures/sixteenth-slice.db");

beforeEach(async () => {
  await closeDb();
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "scoring-upgrade-helper-role-"));
  process.env.DATA_DIR = folder;
  fs.copyFileSync(FIXTURE, path.join(folder, "scoring.db"));
  delete process.env.OPENRING_UPDATE_STATUS_DIR;
});

afterAll(async () => {
  await closeDb();
});

function call(handler: (request: Request) => Promise<Response>, address: string, cookie: string, body?: object) {
  const headers: Record<string, string> = { host: "scores.test", cookie };
  if (body) headers["content-type"] = "application/json";
  return handler(new Request(`http://scores.test${address}`, { method: body ? "POST" : "GET", headers, body: body ? JSON.stringify(body) : undefined }));
}

describe("an organiser from before check-in helpers", () => {
  it("is stored as an organiser, with no change of layout needed", () => {
    const raw = new Database(dbFile(), { readonly: true });
    try {
      expect(raw.prepare(`SELECT DISTINCT "role" FROM "Staff"`).all()).toEqual([{ role: ORGANISER_ROLE }]);
    } finally {
      raw.close();
    }
  });

  it("keeps the whole desk after the upgrade, with a cookie from before it", async () => {
    const raw = new Database(dbFile(), { readonly: true });
    const staff = raw.prepare(`SELECT "id", "name", "signInEpoch" FROM "Staff"`).get() as { id: string; name: string; signInEpoch: number };
    raw.close();
    // A cookie as the version before made it.
    const token = signToken({ t: "org", id: staff.id, exp: Date.now() + 60_000, e: staff.signInEpoch }, getSecret());
    const cookie = `${ORGANISER_COOKIE}=${encodeURIComponent(token)}`;

    // Opening the data file runs any newer layouts.
    await getDb();
    expect(await organiserFromToken(token)).toMatchObject({ id: staff.id, name: staff.name, role: ORGANISER_ROLE });

    const desk = await call(deskGet, "/api/desk", cookie);
    expect(desk.status).toBe(200);
    const data = (await desk.json()) as { helper?: boolean; tournament: { eventCode: string } };
    expect(data.helper).toBeUndefined();
    expect(data.tournament.eventCode).not.toBe("");

    for (const [handler, address] of [
      [backupGet, "/api/desk/backup"],
      [organisersGet, "/api/desk/organisers"],
      [updatesGet, "/api/desk/updates"],
      [checkInGet, "/api/desk/check-in"],
    ] as const) {
      expect((await call(handler, address, cookie)).status, address).toBe(200);
    }
    const listed = (await (await call(organisersGet, "/api/desk/organisers", cookie)).json()) as { organisers: { role: string }[] };
    expect(listed.organisers.map((row) => row.role)).toEqual([ORGANISER_ROLE]);

    // And can still change things: the guide's tick is a harmless change.
    const changed = await call(deskPost, "/api/desk", cookie, { action: "guide", step: "made-up-step", change: "tick" });
    expect(changed.status).toBe(200);
  });
});
