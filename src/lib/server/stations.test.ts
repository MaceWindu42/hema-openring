// Ring stations asking for their settings, and the organiser changing them
// at the desk. Against a real (temporary) data file, through the same
// handlers the server uses.
import crypto from "node:crypto";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { GET as deskGet, POST as deskPost } from "@/app/api/desk/stations/route";
import { POST as registerPost } from "@/app/api/device/register/route";
import { GET as mePost } from "@/app/api/device/me/route";
import { GET as herePost } from "@/app/api/station/here/route";
import { POST as openPost } from "@/app/api/station/open-settings/route";
import { POST as pollPost } from "@/app/api/station/poll/route";
import { freshDb } from "@/test/helpers";
import { organiserCookie } from "./auth";
import { closeDb, type Db } from "./db";
import { setUpTournament, updateSettings } from "./desk";
import { forgetPresence } from "./presence";
import { clearFailures } from "./ratelimit";
import { codeMatches, forgetStationMemory, hashCode } from "./stations";

let db: Db;
let organiser: string;

const STATION_A = { id: "a".repeat(32), key: "1".repeat(64) };
const STATION_B = { id: "b".repeat(32), key: "2".repeat(64) };
const PASSWORD = "hall wifi password";

function call(handler: (request: Request) => Promise<Response>, address: string, options: { body?: object; cookie?: string; from?: string; origin?: string } = {}) {
  const headers: Record<string, string> = { host: "scores.test", "x-forwarded-for": options.from ?? "10.0.0.5" };
  if (options.body) headers["content-type"] = "application/json";
  if (options.cookie) headers.cookie = options.cookie;
  if (options.origin) headers.origin = options.origin;
  return handler(new Request(`http://scores.test${address}`, { method: options.body ? "POST" : "GET", headers, body: options.body ? JSON.stringify(options.body) : undefined }));
}

async function answer(response: Response) {
  return { status: response.status, body: (await response.json()) as Record<string, unknown> };
}

// The station asks, from its own address.
async function poll(station: { id: string; key: string }, from: string, extra: Record<string, unknown> = {}) {
  return answer(
    await call(pollPost, "/api/station/poll", {
      from,
      body: {
        ...station,
        name: station === STATION_A ? "ring1" : "ring2",
        version: "0.4.0",
        status: {
          addresses: [{ address: from, how: "Wi-Fi Hall" }],
          wifi: "Hall",
          server: "http://192.168.1.2:3400",
          screens: ["DSI-1", "HDMI-A-1"],
          touchscreen: "DSI-1",
          tvScreen: "HDMI-A-1",
          touchDevices: ["10-0038 generic ft5x06 (79)"],
          settings: { screen: "rpi-touch-7", touchscreen_rotation: "normal", tv: "on", wifi_password: "never shown" },
        },
        ...extra,
      },
    }),
  );
}

async function desk(body?: object) {
  return answer(await call(body ? deskPost : deskGet, "/api/desk/stations", { body, cookie: organiser }));
}

beforeEach(async () => {
  forgetStationMemory();
  forgetPresence();
  clearFailures("code:10.0.0.21");
  db = await freshDb();
  const { staffId } = await setUpTournament(db, { eventName: "Made-up Open", organiserName: "Avery", password: "made up first password", eventCode: "RING42" });
  organiser = organiserCookie(staffId).split(";")[0];
});

afterAll(async () => {
  await closeDb();
});

describe("a station asking", () => {
  it("is known by the key it made, and nobody else can ask as it", async () => {
    const first = await poll(STATION_A, "10.0.0.21");
    expect(first.status).toBe(200);
    expect(first.body).toEqual({ pollSeconds: 5, settings: null, eventCode: null, openSettings: false, updateVersion: null, updateNow: false, restart: false, diagnostics: false });
    const row = await db.station.findUniqueOrThrow({ where: { id: STATION_A.id } });
    expect(row.keyHash).not.toContain(STATION_A.key);
    expect(row.name).toBe("ring1");
    expect(row.address).toBe("10.0.0.21");
    const thief = await poll({ id: STATION_A.id, key: "9".repeat(64) }, "10.0.0.99");
    expect(thief.status).toBe(403);
    expect((await poll({ id: "not an id", key: STATION_A.key }, "10.0.0.21")).status).toBe(400);
  });

  it("shows on the desk with what it said, never a password, and only to the organiser", async () => {
    await poll(STATION_A, "10.0.0.21");
    expect((await answer(await call(deskGet, "/api/desk/stations"))).status).toBe(401);
    const list = await desk();
    expect(list.status).toBe(200);
    const [station] = list.body.stations as Record<string, unknown>[];
    expect(station).toMatchObject({ name: "ring1", address: "10.0.0.21", version: "0.4.0", connected: true, hasEventCode: false, waiting: null });
    expect((station.status as Record<string, unknown>).screens).toEqual(["DSI-1", "HDMI-A-1"]);
    expect((station.status as Record<string, unknown>).touchDevices).toEqual(["10-0038 generic ft5x06 (79)"]);
    // Only the settings the desk shows: a password the station sent by mistake is dropped.
    expect((station.status as Record<string, Record<string, string>>).settings).toEqual({ screen: "rpi-touch-7", touchscreen_rotation: "normal", tv: "on" });
    expect(JSON.stringify(list.body)).not.toContain("never shown");
  });
});

describe("the organiser changing a station's settings", () => {
  it("stores them for that station only, which collects them when it asks", async () => {
    await poll(STATION_A, "10.0.0.21");
    await poll(STATION_B, "10.0.0.22");
    const changed = await desk({ action: "change", stationId: STATION_A.id, change: { rotation: "normal", tv: "off", touchscreen: "DSI-1", server: "192.168.1.10" } });
    expect(changed.status).toBe(200);
    const other = await poll(STATION_B, "10.0.0.22");
    expect(other.body.settings).toBeNull();
    const mine = await poll(STATION_A, "10.0.0.21");
    expect(mine.body.settings).toEqual({ rev: 1, lines: { server: "http://192.168.1.10:3400", touchscreen: "DSI-1", touchscreen_rotation: "normal", tv: "off" } });
    // Until it says it has them, it is given them again.
    expect((await poll(STATION_A, "10.0.0.21")).body.settings).not.toBeNull();
    const [waiting] = (await desk()).body.stations as Record<string, unknown>[];
    expect(waiting.waiting).toMatchObject({ rev: 1, by: "Avery", words: ["Server address: http://192.168.1.10:3400", "Scorekeeper screen: DSI-1", "Picture: as it comes", "TV: off"] });
    expect((await poll(STATION_A, "10.0.0.21", { got: 1 })).body.settings).toBeNull();
    const done = await poll(STATION_A, "10.0.0.21", { got: 1, result: { rev: "1", ok: true, text: "Saved. The TV is off." } });
    expect(done.body.settings).toBeNull();
    const [after] = (await desk()).body.stations as Record<string, unknown>[];
    expect(after.waiting).toBeNull();
    expect(after.result).toMatchObject({ rev: "1", ok: true, text: "Saved. The TV is off.", fromDesk: true });
  });

  it("sends a Wi-Fi password once, never back to the desk, and forgets it when the station has it", async () => {
    await poll(STATION_A, "10.0.0.21");
    const changed = await desk({ action: "change", stationId: STATION_A.id, change: { wifi: { name: "Hall", password: PASSWORD, country: "gb" } } });
    expect(changed.status).toBe(200);
    expect(JSON.stringify(changed.body)).not.toContain(PASSWORD);
    expect(JSON.stringify((await desk()).body)).not.toContain(PASSWORD);
    // Never in the data file.
    const row = await db.station.findUniqueOrThrow({ where: { id: STATION_A.id } });
    expect(JSON.stringify(row)).not.toContain(PASSWORD);
    // Another station never gets it.
    await poll(STATION_B, "10.0.0.22");
    expect(JSON.stringify((await poll(STATION_B, "10.0.0.22")).body)).not.toContain(PASSWORD);
    const collected = await poll(STATION_A, "10.0.0.21");
    expect(collected.body.settings).toEqual({ rev: 1, lines: { wifi_name: "Hall", wifi_password: PASSWORD, wifi_country: "GB" } });
    await poll(STATION_A, "10.0.0.21", { got: 1 });
    // Asking again with an old number gets nothing.
    expect(JSON.stringify((await poll(STATION_A, "10.0.0.21", { got: 0 })).body)).not.toContain(PASSWORD);
  });

  it("says so when the server restarted before the station collected the Wi-Fi, and still sends the rest", async () => {
    await poll(STATION_A, "10.0.0.21");
    await desk({ action: "change", stationId: STATION_A.id, change: { wifi: { name: "Hall", password: PASSWORD }, tv: "off" } });
    forgetStationMemory();
    const asked = await poll(STATION_A, "10.0.0.21");
    expect(asked.body.settings).toEqual({ rev: 1, lines: { tv: "off" } });
    const [station] = (await desk()).body.stations as Record<string, unknown>[];
    expect(station.result).toMatchObject({ ok: false, text: expect.stringContaining("Type the Wi-Fi again") });
  });

  it("adds to a change not collected yet, keeping its password, and can take it back", async () => {
    await poll(STATION_A, "10.0.0.21");
    await desk({ action: "change", stationId: STATION_A.id, change: { wifi: { name: "Hall", password: PASSWORD } } });
    await desk({ action: "change", stationId: STATION_A.id, change: { screen: "rpi-touch-7", rotation: "normal" } });
    const asked = await poll(STATION_A, "10.0.0.21");
    expect(asked.body.settings).toEqual({ rev: 2, lines: { wifi_name: "Hall", wifi_password: PASSWORD, screen: "rpi-touch-7", touchscreen_rotation: "normal" } });
    expect((await desk({ action: "cancel", stationId: STATION_A.id })).status).toBe(200);
    expect((await poll(STATION_A, "10.0.0.21")).body.settings).toBeNull();
    expect((await desk({ action: "cancel", stationId: STATION_A.id })).status).toBe(409);
  });

  it("refuses a change against the rules, and without the sign-in", async () => {
    await poll(STATION_A, "10.0.0.21");
    const bad = await desk({ action: "change", stationId: STATION_A.id, change: { wifi: { name: "Hall", password: "short" } } });
    expect(bad.status).toBe(400);
    expect(bad.body.error).toMatch(/8 to 63/);
    expect((await desk({ action: "change", stationId: STATION_A.id, change: { touchscreen: "DSI-1 && reboot" } })).status).toBe(400);
    expect((await desk({ action: "change", stationId: STATION_A.id, change: { screen: "hdmi" } })).status).toBe(400);
    expect((await desk({ action: "change", stationId: "c".repeat(32), change: { tv: "off" } })).status).toBe(404);
    const stranger = await answer(await call(deskPost, "/api/desk/stations", { body: { action: "change", stationId: STATION_A.id, change: { tv: "off" } } }));
    expect(stranger.status).toBe(401);
    const otherSite = await answer(await call(deskPost, "/api/desk/stations", { body: { action: "forget", stationId: STATION_A.id }, cookie: organiser, origin: "http://elsewhere.test" }));
    expect(otherSite.status).toBe(403);
    expect((await poll(STATION_A, "10.0.0.21")).body.settings).toBeNull();
  });

  it("forgets a station", async () => {
    await poll(STATION_A, "10.0.0.21");
    await desk({ action: "forget", stationId: STATION_A.id });
    expect((await desk()).body.stations).toEqual([]);
  });
});

describe("the event code's hash", () => {
  it("is a salted, slow hash that only the right code matches, in any capitals and spacing", () => {
    const salt = "00112233445566778899aabbccddeeff";
    const stored = hashCode("RING42", salt, 1000);
    expect(stored).toMatch(/^pbkdf2-sha256\$1000\$00112233445566778899aabbccddeeff\$[0-9a-f]{64}$/);
    expect(stored).not.toContain("RING42");
    expect(codeMatches("ring 42", stored)).toBe(true);
    expect(codeMatches("RING43", stored)).toBe(false);
    // The same hash as the station works it out (Python's hashlib.pbkdf2_hmac).
    const expected = crypto.pbkdf2Sync("RING42", Buffer.from(salt, "hex"), 1000, 32, "sha256").toString("hex");
    expect(stored.split("$")[3]).toBe(expected);
  });

  it("is given to a station only once a screen at its address has joined the event, and stops with a new code", async () => {
    expect((await poll(STATION_A, "10.0.0.21")).body.eventCode).toBeNull();
    // A screen at another address joining does not count.
    await call(registerPost, "/api/device/register", { body: { code: "RING42" }, from: "10.0.0.50" });
    expect((await poll(STATION_A, "10.0.0.21")).body.eventCode).toBeNull();
    // The station's own browser enters the code.
    const joined = await call(registerPost, "/api/device/register", { body: { code: "ring42" }, from: "10.0.0.21" });
    expect(joined.status).toBe(200);
    const cookie = (joined.headers.get("set-cookie") ?? "").split(";")[0];
    await call(mePost, "/api/device/me", { cookie, from: "10.0.0.21" });
    const given = (await poll(STATION_A, "10.0.0.21")).body.eventCode as string;
    expect(given).toMatch(/^pbkdf2-sha256\$100000\$[0-9a-f]{32}\$[0-9a-f]{64}$/);
    expect(codeMatches("RING42", given)).toBe(true);
    // The same one each time, and another station at another address gets none.
    expect((await poll(STATION_A, "10.0.0.21")).body.eventCode).toBe(given);
    expect((await poll(STATION_B, "10.0.0.22")).body.eventCode).toBeNull();
    // After a server restart, still the same one.
    forgetStationMemory();
    forgetPresence();
    expect((await poll(STATION_A, "10.0.0.21")).body.eventCode).toBe(given);
    // A new event code: none, until the station joins again with it.
    await updateSettings(db, { eventCode: "SWORD7" });
    expect((await poll(STATION_A, "10.0.0.21")).body.eventCode).toBeNull();
    await call(registerPost, "/api/device/register", { body: { code: "SWORD7" }, from: "10.0.0.21" });
    const again = (await poll(STATION_A, "10.0.0.21")).body.eventCode as string;
    expect(codeMatches("SWORD7", again)).toBe(true);
    expect(again).not.toBe(given);
    const [station] = (await desk()).body.stations as Record<string, unknown>[];
    expect(station.hasEventCode).toBe(true);
    expect(JSON.stringify(station)).not.toContain("pbkdf2");
  });
});

describe("opening the station's settings screen from a page", () => {
  it("only on a ring station, only for its own address, and once", async () => {
    expect((await answer(await call(herePost, "/api/station/here", { from: "10.0.0.21" }))).body).toEqual({ station: false });
    expect((await answer(await call(openPost, "/api/station/open-settings", { body: {}, from: "10.0.0.21" }))).status).toBe(404);
    await poll(STATION_A, "10.0.0.21");
    await poll(STATION_B, "10.0.0.22");
    expect((await answer(await call(herePost, "/api/station/here", { from: "10.0.0.21" }))).body).toEqual({ station: true });
    const asked = await answer(await call(openPost, "/api/station/open-settings", { body: {}, from: "10.0.0.21" }));
    expect(asked).toMatchObject({ status: 200, body: { asked: true, withinSeconds: 5 } });
    expect((await answer(await call(openPost, "/api/station/open-settings", { body: {}, from: "10.0.0.21", origin: "http://elsewhere.test" }))).status).toBe(403);
    expect((await poll(STATION_B, "10.0.0.22")).body.openSettings).toBe(false);
    expect((await poll(STATION_A, "10.0.0.21")).body.openSettings).toBe(true);
    expect((await poll(STATION_A, "10.0.0.21")).body.openSettings).toBe(false);
  });
});
