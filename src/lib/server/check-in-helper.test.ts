// The check-in helper's sign-in: a volunteer's phone at the door can check
// people in, check gear, read Today and change its own password, and the
// server refuses it everything else. Every desk address is found on disk
// and tried, so a new one is refused to a helper unless it is meant to be
// allowed (see requireOrganiser and requireDeskUser in auth.ts). Against a
// real (temporary) data file, through the same handlers the server uses.
import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { GET as deskGet, POST as deskPost } from "@/app/api/desk/route";
import { GET as checkInGet, POST as checkInPost } from "@/app/api/desk/check-in/route";
import { GET as organisersGet, POST as organisersPost } from "@/app/api/desk/organisers/route";
import { GET as backupGet } from "@/app/api/desk/backup/route";
import { GET as updatesGet, POST as updatesPost } from "@/app/api/desk/updates/route";
import { POST as divisionPost } from "@/app/api/desk/divisions/[id]/route";
import { POST as signInPost } from "@/app/api/auth/sign-in/route";
import { POST as signOutPost } from "@/app/api/auth/sign-out/route";
import { POST as registerPost } from "@/app/api/device/register/route";
import { GET as deviceMeGet } from "@/app/api/device/me/route";
import { GET as scoreGet } from "@/app/api/rings/[ring]/score/route";
import { HELPER_REFUSED, HELPER_ROLE, ORGANISER_ROLE, helperMayOpen, staffRole } from "@/lib/staff-roles";
import { freshDemo, ringDevice } from "@/test/helpers";
import { deskUserFromToken, organiserCookie, organiserFromToken } from "./auth";
import { closeDb, type Db } from "./db";
import { addOrganiser, listOrganisers, removeOrganiser, setRole } from "./organisers";
import { clearFailures } from "./ratelimit";

const HELPER_PASSWORD = "made up door password";
const DESK_API = path.resolve(import.meta.dirname, "../../app/api/desk");

let db: Db;
let organiserId: string;
let helperId: string;
let organiser: string;
let helper: string;

const cookieOf = (setCookie: string) => setCookie.split(";")[0];
const tokenOf = (cookie: string) => decodeURIComponent(cookie.split("=").slice(1).join("="));

// Any route handler; "context" carries a dynamic address's params.
type Handler = (request: Request, context: never) => Promise<Response>;

function call(handler: Handler, address: string, options: { method?: string; body?: object; cookie?: string; context?: unknown } = {}) {
  const method = options.method ?? (options.body ? "POST" : "GET");
  const headers: Record<string, string> = { host: "scores.test", "x-forwarded-for": "10.0.0.9" };
  if (options.cookie) headers.cookie = options.cookie;
  if (method !== "GET") headers["content-type"] = "application/json";
  const request = new Request(`http://scores.test${address}`, { method, headers, body: method === "GET" ? undefined : JSON.stringify(options.body ?? {}) });
  return handler(request, (options.context ?? { params: Promise.resolve({ id: "demo-division", ring: "1" }) }) as never);
}

async function statusOf(response: Promise<Response>) {
  const answer = await response;
  return { status: answer.status, body: (await answer.json().catch(() => null)) as Record<string, unknown> | null };
}

// Every route file under src/app/api/desk, as its address.
function deskRoutes(): string[] {
  const found: string[] = [];
  const walk = (folder: string) => {
    for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
      const full = path.join(folder, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name === "route.ts") found.push(path.relative(DESK_API, folder).split(path.sep).join("/"));
    }
  };
  walk(DESK_API);
  return found.sort();
}

beforeEach(async () => {
  db = await freshDemo();
  organiserId = (await db.staff.findFirstOrThrow()).id;
  helperId = (await addOrganiser(db, { name: "Robin", password: HELPER_PASSWORD, role: HELPER_ROLE })).id;
  organiser = cookieOf(organiserCookie(organiserId));
  helper = cookieOf(organiserCookie(helperId));
  for (const key of ["sign-in:10.0.0.9", "code:10.0.0.9", `password:${helperId}`]) clearFailures(key);
  delete process.env.OPENRING_UPDATE_STATUS_DIR;
  delete process.env.OPENRING_REQUESTS_DIR;
});

afterAll(async () => {
  await closeDb();
});

describe("every desk address", () => {
  // The only things a helper may do. Check-in's POST and the organisers' POST
  // depend on the action, so the sweep sends the action a helper may not do
  // and the tests below send the ones they may.
  const ALLOWED = new Set(["GET /api/desk", "GET /api/desk/check-in"]);
  const FORBIDDEN_BODY: Record<string, object> = {
    "POST /api/desk/check-in": { action: "withdrawEvent", personId: "demo-fighter-1", reason: "injury" },
    "POST /api/desk/organisers": { action: "add", name: "Quinn", password: "a long made-up one", role: ORGANISER_ROLE },
    "POST /api/desk": { action: "removeDivision", eventId: "demo-division" },
  };

  it("finds the desk's route files", () => {
    const routes = deskRoutes();
    expect(routes).toContain("");
    expect(routes).toContain("check-in");
    expect(routes).toContain("divisions/[id]");
    expect(routes.length).toBeGreaterThanOrEqual(16);
  });

  it("refuses a check-in helper everything but reading the desk and check-in, and still answers an organiser", async () => {
    const tried: string[] = [];
    for (const route of deskRoutes()) {
      const address = route ? `/api/desk/${route}` : "/api/desk";
      const handlers = (await import(/* @vite-ignore */ `@/app/api/desk/${route ? `${route}/` : ""}route`)) as Record<string, unknown>;
      for (const method of ["GET", "POST", "PUT", "PATCH", "DELETE"]) {
        const handler = handlers[method] as Handler | undefined;
        if (!handler) continue;
        const key = `${method} ${address}`;
        tried.push(key);
        const body = method === "GET" ? undefined : (FORBIDDEN_BODY[key] ?? {});
        const asHelper = await statusOf(call(handler, address, { method, body, cookie: helper }));
        if (ALLOWED.has(key)) expect(asHelper.status, key).toBe(200);
        else {
          expect(asHelper.status, key).toBe(403);
          expect(asHelper.body?.error ?? asHelper.body?.message ?? JSON.stringify(asHelper.body), key).toContain(HELPER_REFUSED);
        }
        const nobody = await statusOf(call(handler, address, { method, body, cookie: undefined }));
        expect(nobody.status, `${key} with nobody signed in`).toBe(401);
        if (method === "GET") {
          const asOrganiser = await statusOf(call(handler, address, { method, cookie: organiser }));
          expect([401, 403], `${key} as the organiser`).not.toContain(asOrganiser.status);
        }
      }
    }
    // The representative ones the owner named are among them.
    for (const key of ["POST /api/desk", "GET /api/desk/backup", "GET /api/desk/organisers", "POST /api/desk/organisers", "GET /api/desk/updates", "POST /api/desk/updates", "POST /api/desk/divisions/[id]"]) {
      expect(tried).toContain(key);
    }
    // Nothing was changed by the helper's tries.
    expect(await db.event.count({ where: { id: "demo-division" } })).toBe(1);
    expect((await listOrganisers(db)).map((row) => row.name)).toEqual(["desk", "Robin"]);
  });
});

describe("what the owner named", () => {
  it("refuses a helper deleting a division, the event settings, a backup, organisers and updates", async () => {
    expect((await statusOf(call(deskPost, "/api/desk", { body: { action: "removeDivision", eventId: "demo-division" }, cookie: helper }))).status).toBe(403);
    expect((await statusOf(call(deskPost, "/api/desk", { body: { action: "updateSettings", eventCode: "OPEN99" }, cookie: helper }))).status).toBe(403);
    expect((await statusOf(call(divisionPost, "/api/desk/divisions/demo-division", { body: { action: "rename", name: "Renamed" }, cookie: helper }))).status).toBe(403);
    expect((await statusOf(call(backupGet, "/api/desk/backup", { cookie: helper }))).status).toBe(403);
    expect((await statusOf(call(organisersGet, "/api/desk/organisers", { cookie: helper }))).status).toBe(403);
    expect((await statusOf(call(organisersPost, "/api/desk/organisers", { body: { action: "remove", staffId: organiserId }, cookie: helper }))).status).toBe(403);
    expect((await statusOf(call(organisersPost, "/api/desk/organisers", { body: { action: "role", staffId: helperId, role: ORGANISER_ROLE }, cookie: helper }))).status).toBe(403);
    expect((await statusOf(call(updatesGet, "/api/desk/updates", { cookie: helper }))).status).toBe(403);
    expect((await statusOf(call(updatesPost, "/api/desk/updates", { body: { action: "install" }, cookie: helper }))).status).toBe(403);
    // Nothing changed.
    expect(await db.event.count({ where: { id: "demo-division" } })).toBe(1);
    expect((await db.tournament.findUniqueOrThrow({ where: { id: "main" } })).eventCode).toBe("RING42");
    expect((await db.staff.findUniqueOrThrow({ where: { id: helperId } })).role).toBe(HELPER_ROLE);
  });

  it("lets a helper check people in and check gear", async () => {
    const person = await db.person.findFirstOrThrow({ where: { checkedIn: false }, include: { entries: true } });
    const checked = await statusOf(call(checkInPost, "/api/desk/check-in", { body: { action: "checkIn", personId: person.id, checkedIn: true }, cookie: helper }));
    expect(checked.status).toBe(200);
    expect((await db.person.findUniqueOrThrow({ where: { id: person.id } })).checkedIn).toBe(true);

    const gear = await statusOf(
      call(checkInPost, "/api/desk/check-in", { body: { action: "gear", personId: person.id, divisionId: person.entries[0].eventId, status: "passed" }, cookie: helper }),
    );
    expect(gear.status).toBe(200);
    const entry = await db.entry.findFirstOrThrow({ where: { personId: person.id, eventId: person.entries[0].eventId } });
    expect(entry.gearStatus).toBe("passed");
    // The gear check says who did it.
    expect(await db.gearCheck.findFirst({ where: { entryId: entry.id }, orderBy: { at: "desc" } })).toMatchObject({ by: "Robin" });

    expect((await statusOf(call(checkInGet, "/api/desk/check-in", { cookie: helper }))).status).toBe(200);
  });

  it("does not let a helper withdraw someone from the event, at the door or by asking what it would do", async () => {
    const person = await db.person.findFirstOrThrow();
    const asked = await statusOf(call(checkInGet, `/api/desk/check-in?withdraw=${person.id}`, { cookie: helper }));
    expect(asked.status).toBe(403);
    const withdrawn = await statusOf(call(checkInPost, "/api/desk/check-in", { body: { action: "withdrawEvent", personId: person.id, reason: "injury" }, cookie: helper }));
    expect(withdrawn.status).toBe(403);
    expect(await db.entry.count({ where: { personId: person.id, status: "withdrawn" } })).toBe(0);
    // The organiser still can.
    expect((await statusOf(call(checkInGet, `/api/desk/check-in?withdraw=${person.id}`, { cookie: organiser }))).status).toBe(200);
  });

  it("lets a helper read Today, without the event code, and an organiser with it", async () => {
    const asHelper = await statusOf(call(deskGet, "/api/desk", { cookie: helper }));
    expect(asHelper.status).toBe(200);
    expect(asHelper.body).toMatchObject({ helper: true, organiser: "Robin", tournament: { eventCode: "" } });
    expect(JSON.stringify(asHelper.body)).not.toContain("RING42");

    const asOrganiser = await statusOf(call(deskGet, "/api/desk", { cookie: organiser }));
    expect(asOrganiser.status).toBe(200);
    expect(asOrganiser.body).toMatchObject({ tournament: { eventCode: "RING42" } });
    expect(asOrganiser.body?.helper).toBeUndefined();
  });

  it("lets a helper change their own password, without being shown who else signs in", async () => {
    const changed = await statusOf(call(organisersPost, "/api/desk/organisers", { body: { action: "password", current: HELPER_PASSWORD, password: "a new door password" }, cookie: helper }));
    expect(changed.status).toBe(200);
    expect(changed.body).toMatchObject({ me: helperId, organisers: [] });
    // The old cookie is signed out, like an organiser's.
    expect(await deskUserFromToken(tokenOf(helper))).toBeNull();
  });

  it("signs a helper in and out, and says they are a helper", async () => {
    const signedIn = await call(signInPost, "/api/auth/sign-in", { body: { name: "robin", password: HELPER_PASSWORD } });
    expect(signedIn.status).toBe(200);
    expect(await signedIn.json()).toMatchObject({ role: HELPER_ROLE });
    const cookie = cookieOf(signedIn.headers.get("set-cookie") ?? "");
    expect(await deskUserFromToken(tokenOf(cookie))).toMatchObject({ name: "Robin", role: HELPER_ROLE });
    expect(await organiserFromToken(tokenOf(cookie))).toBeNull();
    expect((await call(signOutPost, "/api/auth/sign-out", { body: {}, cookie })).status).toBe(200);

    const organiserIn = await call(signInPost, "/api/auth/sign-in", { body: { name: "desk", password: "correct horse battery" } });
    expect(await organiserIn.json()).toMatchObject({ role: ORGANISER_ROLE });
  });
});

describe("roles", () => {
  it("adds a person as either, lists the role, and counts a change of role at once", async () => {
    const added = await statusOf(call(organisersPost, "/api/desk/organisers", { body: { action: "add", name: "Sasha", password: "sasha's long one", role: HELPER_ROLE }, cookie: organiser }));
    expect(added.status).toBe(200);
    expect((added.body?.organisers as { name: string; role: string }[]).map((row) => [row.name, row.role])).toEqual([
      ["desk", ORGANISER_ROLE],
      ["Robin", HELPER_ROLE],
      ["Sasha", HELPER_ROLE],
    ]);
    // Without a role, an organiser, as before.
    await call(organisersPost, "/api/desk/organisers", { body: { action: "add", name: "Toni", password: "toni's long one" }, cookie: organiser });
    expect((await listOrganisers(db)).find((row) => row.name === "Toni")?.role).toBe(ORGANISER_ROLE);

    // Made an organiser: the same cookie opens the whole desk at once.
    expect((await statusOf(call(backupGet, "/api/desk/backup", { cookie: helper }))).status).toBe(403);
    expect((await statusOf(call(organisersPost, "/api/desk/organisers", { body: { action: "role", staffId: helperId, role: ORGANISER_ROLE }, cookie: organiser }))).status).toBe(200);
    expect((await statusOf(call(organisersGet, "/api/desk/organisers", { cookie: helper }))).status).toBe(200);

    // And made a helper again: refused at once.
    expect((await statusOf(call(organisersPost, "/api/desk/organisers", { body: { action: "role", staffId: helperId, role: HELPER_ROLE }, cookie: organiser }))).status).toBe(200);
    expect((await statusOf(call(organisersGet, "/api/desk/organisers", { cookie: helper }))).status).toBe(403);
  });

  it("never demotes or removes the last organiser, and nobody changes their own role", async () => {
    // Only "desk" is an organiser. Asked by anyone, it cannot be made a helper or removed.
    await expect(setRole(db, helperId, organiserId, HELPER_ROLE)).rejects.toThrow("The last organiser cannot be made a check-in helper.");
    await expect(removeOrganiser(db, helperId, organiserId)).rejects.toThrow("The last organiser cannot be removed.");
    await expect(setRole(db, organiserId, organiserId, HELPER_ROLE)).rejects.toThrow("You cannot change your own role.");
    const own = await statusOf(call(organisersPost, "/api/desk/organisers", { body: { action: "role", staffId: organiserId, role: HELPER_ROLE }, cookie: organiser }));
    expect(own.status).toBe(400);
    expect((await db.staff.findUniqueOrThrow({ where: { id: organiserId } })).role).toBe(ORGANISER_ROLE);

    // With a second organiser, one of them can be made a helper, and then
    // the other is the last again.
    const second = await addOrganiser(db, { name: "Uma", password: "uma's long password" });
    expect((await setRole(db, organiserId, second.id, HELPER_ROLE)).role).toBe(HELPER_ROLE);
    await expect(setRole(db, second.id, organiserId, HELPER_ROLE)).rejects.toThrow("The last organiser");

    // A helper can always be removed, even with one organiser.
    await removeOrganiser(db, organiserId, helperId);
    expect((await listOrganisers(db)).map((row) => row.name)).toEqual(["desk", "Uma"]);
  });

  it("reads a role this version does not know as a check-in helper", async () => {
    expect(staffRole("organiser")).toBe(ORGANISER_ROLE);
    expect(staffRole("check-in")).toBe(HELPER_ROLE);
    expect(staffRole("referee")).toBe(HELPER_ROLE);
    expect(staffRole("")).toBe(HELPER_ROLE);
    await db.staff.update({ where: { id: helperId }, data: { role: "something newer" } });
    expect((await statusOf(call(backupGet, "/api/desk/backup", { cookie: helper }))).status).toBe(403);
    expect((await statusOf(call(deskGet, "/api/desk", { cookie: helper }))).status).toBe(200);
  });

  it("says which desk pages a helper may open", () => {
    for (const href of ["/desk", "/desk/", "/desk?day=x", "/desk/check-in", "/desk/check-in?show=gearToCheck", "/desk/help", "/desk/help/cards", "/desk/not-allowed"]) {
      expect(helperMayOpen(href), href).toBe(true);
    }
    for (const href of ["/desk/matches?ring=1", "/desk/rings", "/desk/division/x", "/desk/settings", "/desk/check-in-extra", "/desk/helpful", "/live"]) {
      expect(helperMayOpen(href), href).toBe(false);
    }
  });
});

describe("ring stations and the scorekeeper", () => {
  it("still score with the device's own sign-in, and a helper's sign-in does not stand in for it", async () => {
    const ring = await ringDevice(db, 1);
    expect((await statusOf(call(scoreGet, "/api/rings/1/score", { cookie: ring.cookie, context: { params: Promise.resolve({ ring: "1" }) } }))).status).toBe(200);
    expect((await statusOf(call(scoreGet, "/api/rings/1/score", { cookie: helper, context: { params: Promise.resolve({ ring: "1" }) } }))).status).toBe(401);
  });

  it("asks a helper's phone for the event code, as for anyone, where an organiser's sign-in skips it", async () => {
    const asHelper = await statusOf(call(registerPost, "/api/device/register", { body: {}, cookie: helper }));
    expect(asHelper.status).toBe(401);
    const me = await statusOf(call(deviceMeGet, "/api/device/me", { cookie: helper }));
    expect(me.body).toMatchObject({ organiser: false, admitted: false });

    const withCode = await statusOf(call(registerPost, "/api/device/register", { body: { code: "RING42" }, cookie: helper }));
    expect(withCode.status).toBe(200);

    const asOrganiser = await statusOf(call(registerPost, "/api/device/register", { body: {}, cookie: organiser }));
    expect(asOrganiser.status).toBe(200);
  });
});
