// More than one organiser, changing a password, signing someone out
// everywhere, and the reset code made at the server. Against a real
// (temporary) data file, through the same handlers the server uses, and
// with the real openring-reset-password script.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { POST as organisersPost, GET as organisersGet } from "@/app/api/desk/organisers/route";
import { POST as resetPost } from "@/app/api/auth/reset/route";
import { POST as screenPost } from "@/app/api/auth/reset/screen/route";
import { POST as signInPost } from "@/app/api/auth/sign-in/route";
import { freshDb } from "@/test/helpers";
import { organiserCookie, organiserFromToken } from "./auth";
import { closeDb, type Db } from "./db";
import { setUpTournament } from "./desk";
import { HttpError } from "./http";
import { addOrganiser, changeOwnPassword, listOrganisers, removeOrganiser } from "./organisers";
import { verifyPassword } from "./password";
import { clearFailures } from "./ratelimit";
import { RESET_FILE, SCREEN_REQUEST, requestScreenCode, resetCodeFile, resetWithCode } from "./reset-code";
import { getSecret } from "./secret";
import { signToken } from "./tokens";

const SCRIPT = path.resolve(import.meta.dirname, "../../../scripts/reset-password.mjs");
const FIRST_PASSWORD = "made up first password";

let db: Db;
let firstId: string;

// The cookie's value, as organiserFromToken reads it.
const tokenOf = (setCookie: string | null) => decodeURIComponent((setCookie ?? "").split(";")[0].split("=").slice(1).join("="));
const cookieHeader = (setCookie: string) => setCookie.split(";")[0];

function call(handler: (request: Request) => Promise<Response>, address: string, body?: object, cookie?: string, from = "10.0.0.5") {
  const headers: Record<string, string> = { host: "scores.test", "x-forwarded-for": from };
  if (body) headers["content-type"] = "application/json";
  if (cookie) headers.cookie = cookie;
  return handler(new Request(`http://scores.test${address}`, { method: body ? "POST" : "GET", headers, body: body ? JSON.stringify(body) : undefined }));
}

async function answer(response: Response) {
  return { status: response.status, body: (await response.json()) as Record<string, unknown>, cookie: response.headers.get("set-cookie") };
}

// Runs the real script, as "docker compose exec openring openring-reset-password" would.
function makeCode(screen = false): { code: string; output: string } {
  const run = spawnSync(process.execPath, [SCRIPT, ...(screen ? ["--screen"] : [])], { env: { ...process.env, DATA_DIR: process.env.DATA_DIR }, encoding: "utf8" });
  expect(run.status, run.stderr).toBe(0);
  const code = /([A-Z0-9]{4}-[A-Z0-9]{4})/.exec(run.stdout)?.[1];
  expect(code).toBeTruthy();
  return { code: code!, output: run.stdout };
}

beforeEach(async () => {
  db = await freshDb();
  const { staffId } = await setUpTournament(db, { eventName: "Made-up Open", organiserName: "Avery", password: FIRST_PASSWORD, eventCode: "RING42" });
  firstId = staffId;
  for (const key of ["reset:all", "reset:10.0.0.5", "reset:10.0.0.6", `password:${firstId}`, "sign-in:10.0.0.5"]) clearFailures(key);
  delete process.env.OPENRING_REQUESTS_DIR;
  delete process.env.OPENRING_UPDATE_STATUS_DIR;
});

afterAll(async () => {
  await closeDb();
});

describe("changing your own password", () => {
  it("needs the current password, a long enough new one, and a different one", async () => {
    await expect(changeOwnPassword(db, firstId, { current: "not it at all", password: "a brand new one" })).rejects.toThrow("The current password is not right.");
    await expect(changeOwnPassword(db, firstId, { current: FIRST_PASSWORD, password: "short" })).rejects.toThrow("at least 8 characters");
    await expect(changeOwnPassword(db, firstId, { current: FIRST_PASSWORD, password: FIRST_PASSWORD })).rejects.toThrow("not the same as the current one");
    const staff = await db.staff.findUniqueOrThrow({ where: { id: firstId } });
    expect(await verifyPassword(FIRST_PASSWORD, staff.passwordHash)).toBe(true);
    expect(staff.signInEpoch).toBe(0);
  });

  it("signs the organiser out everywhere else and gives the asking browser a fresh cookie", async () => {
    const elsewhere = organiserCookie(firstId);
    expect(await organiserFromToken(tokenOf(elsewhere))).toMatchObject({ name: "Avery" });

    const changed = await answer(await call(organisersPost, "/api/desk/organisers", { action: "password", current: FIRST_PASSWORD, password: "a brand new one" }, cookieHeader(elsewhere)));
    expect(changed.status).toBe(200);
    expect(await organiserFromToken(tokenOf(elsewhere))).toBeNull();
    expect(await organiserFromToken(tokenOf(changed.cookie))).toMatchObject({ name: "Avery" });

    const staff = await db.staff.findUniqueOrThrow({ where: { id: firstId } });
    expect(await verifyPassword("a brand new one", staff.passwordHash)).toBe(true);
    expect(await verifyPassword(FIRST_PASSWORD, staff.passwordHash)).toBe(false);
  });

  it("slows down guessing the current password", async () => {
    const cookie = cookieHeader(organiserCookie(firstId));
    for (let tries = 0; tries < 8; tries++) {
      const wrong = await call(organisersPost, "/api/desk/organisers", { action: "password", current: `guess ${tries}`, password: "a brand new one" }, cookie);
      expect(wrong.status).toBe(400);
    }
    const blocked = await call(organisersPost, "/api/desk/organisers", { action: "password", current: FIRST_PASSWORD, password: "a brand new one" }, cookie);
    expect(blocked.status).toBe(429);
  });

  it("still accepts a cookie made before sign-in counts existed", async () => {
    const old = signToken({ t: "org", id: firstId, exp: Date.now() + 60_000 }, getSecret());
    expect(await organiserFromToken(old)).toMatchObject({ name: "Avery" });
    await changeOwnPassword(db, firstId, { current: FIRST_PASSWORD, password: "a brand new one" });
    expect(await organiserFromToken(old)).toBeNull();
  });
});

describe("more than one organiser", () => {
  it("adds one who can then sign in, and refuses the same name twice or a short password", async () => {
    await addOrganiser(db, { name: " Blake ", password: "blake's starting one" });
    await expect(addOrganiser(db, { name: "blake", password: "another long one" })).rejects.toThrow("Someone already signs in as blake");
    await expect(addOrganiser(db, { name: "Casey", password: "short" })).rejects.toThrow("at least 8 characters");
    await expect(addOrganiser(db, { name: "   ", password: "long enough here" })).rejects.toThrow("Choose a sign-in name.");
    expect((await listOrganisers(db)).map((row) => row.name)).toEqual(["Avery", "Blake"]);

    const signedIn = await answer(await call(signInPost, "/api/auth/sign-in", { name: "BLAKE", password: "blake's starting one" }));
    expect(signedIn.status).toBe(200);
    expect(await organiserFromToken(tokenOf(signedIn.cookie))).toMatchObject({ name: "Blake" });
  });

  it("never removes yourself or the last organiser", async () => {
    await expect(removeOrganiser(db, firstId, firstId)).rejects.toThrow("You cannot remove yourself.");
    // Someone no longer on the list asking to remove the only one left.
    await expect(removeOrganiser(db, "someone-removed", firstId)).rejects.toThrow("The last organiser cannot be removed.");
    expect(await db.staff.count()).toBe(1);
  });

  it("removes another, whose cookies stop working at once", async () => {
    const blake = await addOrganiser(db, { name: "Blake", password: "blake's starting one" });
    const blakeCookie = organiserCookie(blake.id);
    expect(await organiserFromToken(tokenOf(blakeCookie))).toMatchObject({ name: "Blake" });

    const removed = await answer(await call(organisersPost, "/api/desk/organisers", { action: "remove", staffId: blake.id }, cookieHeader(organiserCookie(firstId))));
    expect(removed.status).toBe(200);
    expect((removed.body.organisers as { name: string }[]).map((row) => row.name)).toEqual(["Avery"]);
    expect(await organiserFromToken(tokenOf(blakeCookie))).toBeNull();
    const refused = await call(organisersGet, "/api/desk/organisers", undefined, cookieHeader(blakeCookie));
    expect(refused.status).toBe(401);
  });

  it("refuses the list and every change without the organiser sign-in", async () => {
    expect((await call(organisersGet, "/api/desk/organisers")).status).toBe(401);
    expect((await call(organisersPost, "/api/desk/organisers", { action: "add", name: "Drew", password: "long enough here" })).status).toBe(401);
    expect(await db.staff.count()).toBe(1);
    const listed = await answer(await call(organisersGet, "/api/desk/organisers", undefined, cookieHeader(organiserCookie(firstId))));
    expect(listed.body).toMatchObject({ me: firstId, organisers: [{ id: firstId, name: "Avery" }] });
    // Nothing but the id, the name, the role and when: never a password hash.
    expect(Object.keys((listed.body.organisers as object[])[0]).sort()).toEqual(["createdAt", "id", "name", "role"]);
  });
});

describe("the reset code made at the server", () => {
  it("is shown only by the script, and only its salted hash is kept", async () => {
    const { code, output } = makeCode();
    expect(output).toContain(`Organiser password reset code: ${code}`);
    const stored = fs.readFileSync(resetCodeFile(), "utf8");
    expect(stored).not.toContain(code);
    expect(stored).not.toContain(code.replace("-", ""));
    expect(Object.keys(JSON.parse(stored)).sort()).toEqual(["expires", "hash", "id"]);
  });

  it("sets a new password once, signs this browser in and everyone else out", async () => {
    const before = organiserCookie(firstId);
    const { code } = makeCode();
    const reset = await answer(await call(resetPost, "/api/auth/reset", { code: code.toLowerCase().replace("-", " "), name: "avery", password: "a fresh password" }));
    expect(reset.status).toBe(200);
    expect(JSON.stringify(reset.body)).not.toContain(code);
    expect(await organiserFromToken(tokenOf(reset.cookie))).toMatchObject({ name: "Avery" });
    expect(await organiserFromToken(tokenOf(before))).toBeNull();
    const staff = await db.staff.findUniqueOrThrow({ where: { id: firstId } });
    expect(await verifyPassword("a fresh password", staff.passwordHash)).toBe(true);
    expect(fs.existsSync(resetCodeFile())).toBe(false);

    // Signing in afresh on another browser with the new password works.
    const elsewhere = await answer(await call(signInPost, "/api/auth/sign-in", { name: "Avery", password: "a fresh password" }, undefined, "10.0.0.6"));
    expect(elsewhere.status).toBe(200);
    expect(await organiserFromToken(tokenOf(elsewhere.cookie))).toMatchObject({ name: "Avery" });

    // Used once: the same code does nothing the second time.
    const again = await answer(await call(resetPost, "/api/auth/reset", { code, name: "Avery", password: "yet another one" }));
    expect(again.status).toBe(400);
    expect(await verifyPassword("a fresh password", (await db.staff.findUniqueOrThrow({ where: { id: firstId } })).passwordHash)).toBe(true);
  });

  it("refuses a wrong code, and a code that has run out", async () => {
    const { code } = makeCode();
    const wrong = code === "AAAA-AAAA" ? "BBBB-BBBB" : "AAAA-AAAA";
    await expect(resetWithCode(db, { code: wrong, name: "Avery", password: "a fresh password" }, "10.0.0.5")).rejects.toThrow("That reset code is not right.");
    // Still there for the right one, until it runs out 15 minutes later.
    const later = Date.now() + 16 * 60 * 1000;
    await expect(resetWithCode(db, { code, name: "Avery", password: "a fresh password" }, "10.0.0.5", later)).rejects.toThrow("has run out");
    expect(fs.existsSync(resetCodeFile())).toBe(false);
    expect(await verifyPassword(FIRST_PASSWORD, (await db.staff.findUniqueOrThrow({ where: { id: firstId } })).passwordHash)).toBe(true);
  });

  it("refuses when no code has been made", async () => {
    await expect(resetWithCode(db, { code: "ABCD-EFGH", name: "Avery", password: "a fresh password" }, "10.0.0.5")).rejects.toThrow("no reset code waiting");
  });

  it("keeps the code when the name or the new password is wrong, and lists the organisers to the holder", async () => {
    await addOrganiser(db, { name: "Blake", password: "blake's starting one" });
    const { code } = makeCode();
    await expect(resetWithCode(db, { code, name: "Nobody", password: "a fresh password" }, "10.0.0.5")).rejects.toThrow('The organisers are: Avery, Blake.');
    await expect(resetWithCode(db, { code, name: "Blake", password: "short" }, "10.0.0.5")).rejects.toThrow("at least 8 characters");
    const done = await resetWithCode(db, { code, name: "Blake", password: "a fresh password" }, "10.0.0.5");
    expect(done.epoch).toBe(1);
  });

  it("a newer code replaces the older one", async () => {
    const first = makeCode().code;
    const second = makeCode().code;
    if (first !== second) {
      await expect(resetWithCode(db, { code: first, name: "Avery", password: "a fresh password" }, "10.0.0.5")).rejects.toThrow("not right");
    }
    await resetWithCode(db, { code: second, name: "Avery", password: "a fresh password" }, "10.0.0.5");
  });

  it("slows down guessing from one address, and from many addresses together", async () => {
    const { code } = makeCode();
    const wrong = code === "AAAA-AAAA" ? "BBBB-BBBB" : "AAAA-AAAA";
    for (let tries = 0; tries < 8; tries++) {
      expect((await call(resetPost, "/api/auth/reset", { code: wrong, name: "Avery", password: "a fresh password" }, undefined, "10.0.0.5")).status).toBe(400);
    }
    const blocked = await answer(await call(resetPost, "/api/auth/reset", { code, name: "Avery", password: "a fresh password" }, undefined, "10.0.0.5"));
    expect(blocked.status).toBe(429);
    expect(blocked.body.error).toBe("Too many wrong tries. Wait a minute, then try again.");
    // Another address is held up too: the count for everyone together is
    // full, so changing the address (which a browser can claim) does not help.
    expect((await call(resetPost, "/api/auth/reset", { code, name: "Avery", password: "a fresh password" }, undefined, "10.0.0.6")).status).toBe(429);
    // A minute later the right code still works.
    clearFailures("reset:all");
    clearFailures("reset:10.0.0.5");
    expect((await call(resetPost, "/api/auth/reset", { code, name: "Avery", password: "a fresh password" }, undefined, "10.0.0.6")).status).toBe(200);
  });

  it("a wrong try counts after a minute no more", async () => {
    const { code } = makeCode();
    const start = Date.now();
    for (let tries = 0; tries < 8; tries++) {
      await expect(resetWithCode(db, { code: "WRONGONE", name: "Avery", password: "a fresh password" }, "10.0.0.5", start)).rejects.toBeInstanceOf(HttpError);
    }
    await expect(resetWithCode(db, { code, name: "Avery", password: "a fresh password" }, "10.0.0.5", start + 1000)).rejects.toThrow("Too many wrong tries");
    await resetWithCode(db, { code, name: "Avery", password: "a fresh password" }, "10.0.0.5", start + 61_000);
  });
});

describe("a code on the server stick's own screen", () => {
  const stick = () => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), "scoring-requests-"));
    fs.mkdirSync(path.join(folder, "requests"));
    fs.mkdirSync(path.join(folder, "status"));
    process.env.OPENRING_REQUESTS_DIR = path.join(folder, "requests");
    process.env.OPENRING_UPDATE_STATUS_DIR = path.join(folder, "status");
    return path.join(folder, "requests");
  };

  it("is only offered on the server stick", async () => {
    expect(() => requestScreenCode()).toThrow("no screen of its own");
    const refused = await call(screenPost, "/api/auth/reset/screen", {});
    expect(refused.status).toBe(409);
  });

  it("leaves an empty request for the screen, which makes the code itself", async () => {
    const requests = stick();
    const asked = await answer(await call(screenPost, "/api/auth/reset/screen", {}));
    expect(asked).toMatchObject({ status: 200, body: { until: null } });
    const request = path.join(requests, SCREEN_REQUEST);
    expect(fs.readFileSync(request, "utf8")).toBe("");
    expect(fs.readdirSync(requests)).toEqual([SCREEN_REQUEST]);
    // The app made no code: the screen does, with the script.
    expect(fs.existsSync(resetCodeFile())).toBe(false);

    // What openring-console runs once it sees the request.
    fs.rmSync(request);
    const { output } = makeCode(true);
    const [shown, until, id] = output.trim().split(" ");
    expect(shown).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    expect(Number(until) * 1000).toBeGreaterThan(Date.now() + 14 * 60 * 1000);
    expect(fs.readFileSync(path.join(process.env.DATA_DIR!, RESET_FILE), "utf8")).toContain(`"${id}"`);

    // While that code works, asking again leaves it on the screen.
    const second = requestScreenCode();
    expect(second.until).toBeGreaterThan(Date.now());
    expect(fs.existsSync(request)).toBe(false);
  });
});
