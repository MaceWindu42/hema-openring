// The organiser desk asking ring stations to update now, restart, or send
// diagnostics, and the stations the desk lists that do not report here.
// Against a real (temporary) data file with the made-up tournament,
// through the same handlers the server uses.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { GET as deskGet, POST as deskPost } from "@/app/api/desk/stations/route";
import { POST as diagnosticsPost } from "@/app/api/station/diagnostics/route";
import { POST as pollPost } from "@/app/api/station/poll/route";
import { freshThreeRings, ringDevice } from "@/test/helpers";
import { organiserCookie, requireRingDevice, deviceFromRequest } from "./auth";
import { closeDb, type Db } from "./db";
import { forgetPresence } from "./presence";
import { DIAGNOSTICS_MAX_BYTES, forgetStationMemory, redactDiagnostics } from "./stations";
import { forgetStations, noteStation } from "./updates";

let db: Db;
let organiser: string;

const A = { id: "a".repeat(32), key: crypto.randomBytes(32).toString("hex") };
const B = { id: "b".repeat(32), key: crypto.randomBytes(32).toString("hex") };
const CAN = ["update-now", "restart", "diagnostics"];

function call(handler: (request: Request) => Promise<Response>, address: string, options: { body?: object; cookie?: string; from?: string } = {}) {
  const headers: Record<string, string> = { host: "scores.test", "x-forwarded-for": options.from ?? "10.0.0.5" };
  if (options.body) headers["content-type"] = "application/json";
  if (options.cookie) headers.cookie = options.cookie;
  return handler(new Request(`http://scores.test${address}`, { method: options.body ? "POST" : "GET", headers, body: options.body ? JSON.stringify(options.body) : undefined }));
}

async function answer(response: Response) {
  return { status: response.status, body: (await response.json()) as Record<string, unknown> };
}

async function poll(station: { id: string; key: string }, from: string, extra: Record<string, unknown> = {}) {
  return answer(await call(pollPost, "/api/station/poll", { from, body: { ...station, name: station === A ? "ring1" : "ring2", version: "0.4.0", can: CAN, ...extra } }));
}

const desk = async (body?: object, query = "") => answer(await call(body ? deskPost : deskGet, `/api/desk/stations${query}`, { body, cookie: organiser }));
const stranger = async (body?: object, query = "") => answer(await call(body ? deskPost : deskGet, `/api/desk/stations${query}`, { body }));

function holdStationUpdate(version: string) {
  const folder = path.join(process.env.DATA_DIR ?? "", "station-updates");
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, "manifest"), `openring-update 1\nkind ring-station\nversion ${version}\nbuilt 2026-12-01T10:00:00Z\n`);
  process.env.OPENRING_STATION_UPDATES_DIR = folder;
  forgetStationMemory();
}

// The scorekeeper page at an address scores a ring, as a ring station's
// browser does.
async function scoreFrom(address: string, ringNumber: number) {
  const device = await ringDevice(db, ringNumber);
  const request = new Request(`http://server:3400/api/rings/${ringNumber}/score`, { headers: { cookie: device.cookie, "x-forwarded-for": address } });
  await requireRingDevice(request, ringNumber);
  await deviceFromRequest(request);
}

beforeEach(async () => {
  forgetStationMemory();
  forgetStations();
  forgetPresence();
  db = await freshThreeRings();
  const staff = await db.staff.findFirstOrThrow();
  organiser = organiserCookie(staff.id).split(";")[0];
  holdStationUpdate("0.4.1");
});

afterAll(async () => {
  await closeDb();
});

describe("the poll answer", () => {
  it("names the ring station update the server holds, and none when it holds none", async () => {
    expect((await poll(A, "10.0.0.21")).body).toMatchObject({ updateVersion: "0.4.1", updateNow: false, restart: false, diagnostics: false });
    process.env.OPENRING_STATION_UPDATES_DIR = path.join(process.env.DATA_DIR ?? "", "nothing-here");
    forgetStationMemory();
    expect((await poll(A, "10.0.0.21")).body.updateVersion).toBeNull();
  });

  it("keeps what the station says about its update for the desk, and only known states", async () => {
    await poll(A, "10.0.0.21", { update: { state: "waiting", version: "0.4.1", text: "" } });
    let [station] = (await desk()).body.stations as Record<string, unknown>[];
    expect(station).toMatchObject({ can: CAN, update: { state: "waiting", version: "0.4.1" } });
    await poll(A, "10.0.0.21", { update: { state: "rm -rf", version: "x" } });
    [station] = (await desk()).body.stations as Record<string, unknown>[];
    expect(station.update).toBeNull();
    expect((await desk()).body.offered).toBe("0.4.1");
  });
});

describe("Update now", () => {
  it("is for the organiser only, per station, and given once", async () => {
    await poll(A, "10.0.0.21");
    await poll(B, "10.0.0.22");
    expect((await stranger({ action: "update", stationId: A.id })).status).toBe(401);
    const asked = await desk({ action: "update", stationId: A.id });
    expect(asked.status).toBe(200);
    expect(((asked.body.stations as Record<string, unknown>[])[0] as Record<string, unknown>).updateAsked).toMatchObject({ collected: false });
    expect((await poll(B, "10.0.0.22")).body.updateNow).toBe(false);
    expect((await poll(A, "10.0.0.21")).body.updateNow).toBe(true);
    expect((await poll(A, "10.0.0.21")).body.updateNow).toBe(false);
    const [after] = (await desk()).body.stations as Record<string, unknown>[];
    expect(after.updateAsked).toMatchObject({ collected: true });
  });

  it("is refused for a station that is up to date, one too old to be asked, and with no update on the server", async () => {
    await poll(A, "10.0.0.21", { version: "0.4.1" });
    expect((await desk({ action: "update", stationId: A.id })).status).toBe(409);
    await poll(B, "10.0.0.22", { can: [] });
    const old = await desk({ action: "update", stationId: B.id });
    expect(old.status).toBe(409);
    expect(old.body.error).toMatch(/Restart it/);
    process.env.OPENRING_STATION_UPDATES_DIR = path.join(process.env.DATA_DIR ?? "", "nothing-here");
    forgetStationMemory();
    await poll(A, "10.0.0.21");
    expect((await desk({ action: "update", stationId: A.id })).status).toBe(409);
  });

  it("Update all stations asks only the stations that are behind and can be asked", async () => {
    await poll(A, "10.0.0.21");
    await poll(B, "10.0.0.22", { version: "0.4.1" });
    const all = await desk({ action: "update-all" });
    expect(all.status).toBe(200);
    expect(all.body.asked).toBe(1);
    expect((await poll(A, "10.0.0.21")).body.updateNow).toBe(true);
    expect((await poll(B, "10.0.0.22", { version: "0.4.1" })).body.updateNow).toBe(false);
    expect((await stranger({ action: "update-all" })).status).toBe(401);
  });

  it("goes by the version order: a test version is behind its release", async () => {
    await poll(A, "10.0.0.21", { version: "0.4.1-test.7" });
    expect((await desk({ action: "update", stationId: A.id })).status).toBe(200);
  });
});

describe("Restart", () => {
  it("is for the organiser only, given once, and the desk sees the station come back", async () => {
    await poll(A, "10.0.0.21", { up: 5000 });
    expect((await stranger({ action: "restart", stationId: A.id })).status).toBe(401);
    expect((await desk({ action: "restart", stationId: A.id })).status).toBe(200);
    expect((await poll(B, "10.0.0.22")).body.restart).toBe(false);
    expect((await poll(A, "10.0.0.21", { up: 5005 })).body.restart).toBe(true);
    expect((await poll(A, "10.0.0.21", { up: 5010 })).body.restart).toBe(false);
    let [station] = (await desk()).body.stations as Record<string, unknown>[];
    expect(station.restart).toMatchObject({ collected: true, restartedAt: null });
    // Back after the restart: running for less time than since it collected it.
    await new Promise((resolve) => setTimeout(resolve, 30));
    await poll(A, "10.0.0.21", { up: 0.001 });
    [station] = (await desk()).body.stations as Record<string, unknown>[];
    expect((station.restart as Record<string, unknown>).restartedAt).toEqual(expect.any(Number));
  });

  it("is refused while a match is running on the station's ring, unless the organiser says restart anyway", async () => {
    await poll(A, "10.0.0.21");
    await scoreFrom("10.0.0.21", 1);
    await db.match.update({ where: { id: "demo-match-1" }, data: { startedAt: new Date() } });
    const refused = await desk({ action: "restart", stationId: A.id });
    expect(refused.status).toBe(200);
    expect(refused.body.restartRefused).toMatch(/^A match is running/);
    expect(((refused.body.stations as Record<string, unknown>[])[0] as Record<string, unknown>).restart).toBeNull();
    expect((await poll(A, "10.0.0.21")).body.restart).toBe(false);
    expect((await desk({ action: "restart", stationId: A.id, anyway: true })).status).toBe(200);
    expect((await poll(A, "10.0.0.21")).body.restart).toBe(true);
  });

  it("is refused for a station too old to be asked", async () => {
    await poll(A, "10.0.0.21", { can: ["update-now"] });
    expect((await desk({ action: "restart", stationId: A.id })).status).toBe(409);
  });
});

describe("Diagnostics", () => {
  const REPORT = [
    "== openring.txt",
    "server=http://192.168.1.2:3400",
    "wifi_name=Hall",
    "wifi_password=hall secret 99",
    "# wifi_password=(saved)",
    "psk: another secret",
    "2026-12-05T10:00:01 ring1 test[2]: wifi_password=leaked from a log line",
    `station key ${A.key}`,
    "a hash that is not the key 0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
    "event code pbkdf2-sha256$100000$00112233445566778899aabbccddeeff$0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
  ].join("\n");

  it("is asked by the organiser only, sent once by the station with its own key, and read by the organiser only", async () => {
    await poll(A, "10.0.0.21");
    await poll(B, "10.0.0.22");
    expect((await stranger({ action: "diagnostics", stationId: A.id })).status).toBe(401);
    // Not asked yet: refused.
    expect((await answer(await call(diagnosticsPost, "/api/station/diagnostics", { body: { ...A, text: REPORT } }))).status).toBe(409);
    expect((await desk({ action: "diagnostics", stationId: A.id })).status).toBe(200);
    expect((await poll(B, "10.0.0.22")).body.diagnostics).toBe(false);
    expect((await poll(A, "10.0.0.21")).body.diagnostics).toBe(true);
    expect((await poll(A, "10.0.0.21")).body.diagnostics).toBe(false);
    // Another key: refused.
    expect((await answer(await call(diagnosticsPost, "/api/station/diagnostics", { body: { id: A.id, key: B.key, text: REPORT } }))).status).toBe(403);
    expect((await answer(await call(diagnosticsPost, "/api/station/diagnostics", { body: { ...A, text: REPORT } }))).status).toBe(200);
    // Once only.
    expect((await answer(await call(diagnosticsPost, "/api/station/diagnostics", { body: { ...A, text: "again" } }))).status).toBe(409);

    const [station] = (await desk()).body.stations as Record<string, unknown>[];
    expect(station.diagnostics).toMatchObject({ askedAt: null, at: expect.any(Number) });
    expect((await stranger(undefined, `?diagnostics=${A.id}`)).status).toBe(401);
    expect((await desk(undefined, "?diagnostics=not-an-id")).status).toBe(400);
    expect((await desk(undefined, `?diagnostics=${B.id}`)).status).toBe(404);
    const read = await desk(undefined, `?diagnostics=${A.id}`);
    expect(read.status).toBe(200);
    const text = read.body.text as string;
    expect(text).toContain("wifi_name=Hall");
    expect(text).toContain("wifi_password=(removed)");
    expect(text).toContain("# wifi_password=(saved)");
    expect(text).toContain("psk: (removed)");
    expect(text).not.toContain("hall secret");
    expect(text).not.toContain("another secret");
    expect(text).toContain("2026-12-05T10:00:01 ring1 test[2]: wifi_password=(removed)");
    expect(text).not.toContain(A.key);
    expect(text).toContain("0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef");
    expect(text).not.toContain("pbkdf2");
    // Gone when the server restarts.
    forgetStationMemory();
    expect((await desk(undefined, `?diagnostics=${A.id}`)).status).toBe(404);
  });

  it("is cut to 256 KB on a whole character, with a note", () => {
    const long = "é".repeat(DIAGNOSTICS_MAX_BYTES);
    const { text, cut } = redactDiagnostics(long);
    expect(cut).toBe(true);
    expect(Buffer.byteLength(text, "utf8")).toBeLessThanOrEqual(DIAGNOSTICS_MAX_BYTES);
    expect(text).toMatch(/cut short here/);
    expect(text).not.toContain("�");
    expect(redactDiagnostics("short").cut).toBe(false);
  });

  it("is refused for a station too old to send it", async () => {
    await poll(A, "10.0.0.21", { can: [] });
    expect((await desk({ action: "diagnostics", stationId: A.id })).status).toBe(409);
  });
});

describe("stations that do not report here", () => {
  it("lists a 0.3.0 station from its update asks, and a ring screen with no station, once each", async () => {
    // A station that polls also asks for its update: it is not listed twice.
    await poll(A, "10.0.0.21");
    noteStation({ name: "ring1", version: "0.4.0", address: "10.0.0.21" });
    // A 0.3.0 station, whose scorekeeper page is on ring 2.
    noteStation({ name: "ring2", version: "0.3.0", address: "10.0.0.30" });
    await scoreFrom("10.0.0.30", 2);
    // A laptop used as ring 3.
    await scoreFrom("10.0.0.40", 3);
    const view = (await desk()).body;
    expect((view.stations as unknown[]).length).toBe(1);
    const others = view.others as Record<string, unknown>[];
    expect(others.map((other) => [other.kind, other.name, other.address])).toEqual([
      ["old", "ring2", "10.0.0.30"],
      ["screen", "Test screen 3", "10.0.0.40"],
    ]);
    expect(others[0]).toMatchObject({ version: "0.3.0", connected: true, screen: { role: "ring", rings: [2] } });
    expect((await stranger()).status).toBe(401);
  });

  it("shows something when the only station is a 0.3.0 one", async () => {
    noteStation({ name: "ring1", version: "0.3.0", address: "10.0.0.30" });
    const view = (await desk()).body;
    expect(view.stations).toEqual([]);
    expect(view.others).toMatchObject([{ kind: "old", name: "ring1", version: "0.3.0", connected: false }]);
  });
});
