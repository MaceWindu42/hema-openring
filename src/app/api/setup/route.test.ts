// Setup sent twice: on a server running from a slow USB stick the page can
// give up waiting while the first try is still working, and the person
// presses the button again. Run against a real (temporary) data file
// through the same handler the server uses.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb, type Db } from "@/lib/server/db";
import { clearFailures } from "@/lib/server/ratelimit";
import { freshDb } from "@/test/helpers";
import { POST as signInPost } from "../auth/sign-in/route";
import { POST } from "./route";

let db: Db;

const form = { eventName: "Retry Open", organiserName: "Desk", password: "correct horse battery", eventCode: "RETRY42", loadDemo: false };

async function send(body: object): Promise<{ status: number; body: { ok?: boolean; alreadySetUp?: boolean; error?: string }; cookie: string | null }> {
  const request = new Request("http://scores.test/api/setup", {
    method: "POST",
    headers: { "content-type": "application/json", host: "scores.test" },
    body: JSON.stringify(body),
  });
  const response = await POST(request);
  return { status: response.status, body: await response.json(), cookie: response.headers.get("set-cookie") };
}

beforeEach(async () => {
  clearFailures("sign-in:unknown");
  db = await freshDb();
});

afterAll(async () => {
  await closeDb();
});

describe("setup sent a second time", () => {
  it("sets the event up the first time", async () => {
    const first = await send(form);
    expect(first.status).toBe(200);
    expect(first.body.alreadySetUp).toBeUndefined();
    expect(first.cookie).toMatch(/HttpOnly/);
    expect(await db.tournament.count()).toBe(1);
  });

  it("opens the desk when the same name and password are sent again", async () => {
    await send(form);
    const again = await send({ ...form, organiserName: " desk " });
    expect(again.status).toBe(200);
    expect(again.body).toMatchObject({ ok: true, alreadySetUp: true });
    expect(again.cookie).toMatch(/HttpOnly/);
    // Nothing was made twice.
    expect(await db.tournament.count()).toBe(1);
    expect(await db.staff.count()).toBe(1);
  });

  it("does not let a different password in, and says to sign in", async () => {
    await send(form);
    const other = await send({ ...form, password: "someone else entirely" });
    expect(other.status).toBe(409);
    expect(other.body.error).toBe("This server has already been set up. Sign in instead.");
    expect(other.cookie).toBeNull();
  });

  it("is no way around the limit on guessing passwords, even with many sent at once", async () => {
    await send(form);
    const tries = await Promise.all(Array.from({ length: 20 }, (_, i) => send({ ...form, password: `a wrong guess ${i}` })));
    expect(tries.filter((one) => one.status === 409)).toHaveLength(8);
    expect(tries.filter((one) => one.status === 429)).toHaveLength(12);
    // Not even the right one now, here or on the sign-in page.
    expect((await send(form)).status).toBe(429);
    const signIn = await signInPost(
      new Request("http://scores.test/api/auth/sign-in", { method: "POST", headers: { host: "scores.test" }, body: JSON.stringify({ name: form.organiserName, password: form.password }) }),
    );
    expect(signIn.status).toBe(429);
  });

  it("does not let a different name in either", async () => {
    await send(form);
    const other = await send({ ...form, organiserName: "someone" });
    expect(other.status).toBe(409);
    expect(other.cookie).toBeNull();
  });
});
