// Overview screens told from the desk what to show, and the scorecard of a
// finished match for the live page, against a real data file.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { GET as deviceMe } from "@/app/api/device/me/route";
import { GET as scorecardRoute } from "@/app/api/live/match/[id]/route";
import { EVERYTHING } from "@/lib/overview-view";
import type { DeviceInfo } from "@/lib/ring-types";
import { deviceCookie } from "./auth";
import { closeDb, type Db } from "./db";
import { loadDeskData, renameDevice, setOverviewView, updateSettings } from "./desk";
import { loadPublicScorecard, loadPublicState } from "./public-state";
import { receiveEntries } from "./receive";
import { freshThreeRings } from "@/test/helpers";
import { runToTheEnd } from "@/test/division-helpers";

let db: Db;
let overviewId: string;
let counter = 0;
const id = () => `screens-entry-${String(++counter).padStart(4, "0")}`;

beforeEach(async () => {
  db = await freshThreeRings();
  const tournament = await db.tournament.findUniqueOrThrow({ where: { id: "main" } });
  overviewId = (await db.device.create({ data: { label: "Screen 7", role: "overview", claimedAt: new Date(), codeEpoch: tournament.codeEpoch } })).id;
});

afterAll(async () => {
  await closeDb();
});

const me = async (deviceId: string): Promise<DeviceInfo> => {
  const response = await deviceMe(new Request("http://scores.test/api/device/me", { headers: { cookie: deviceCookie(deviceId).split(";")[0] } }));
  return response.json();
};

describe("an overview screen's setting", () => {
  it("is everything until the desk sets one, and the screen is told when it checks in", async () => {
    expect((await me(overviewId)).device?.overviewView).toEqual(EVERYTHING);
    const message = await setOverviewView(db, overviewId, { show: "rings", rings: [2, 3] });
    expect(message).toBe("Screen 7 now shows: Rings 2 and 3 only. It changes within a few seconds.");
    expect((await me(overviewId)).device?.overviewView).toEqual({ show: "rings", rings: [2, 3] });
    const desk = await loadDeskData(db, "desk");
    expect(desk.devices.find((device) => device.id === overviewId)).toMatchObject({ overviewView: { show: "rings", rings: [2, 3] }, overviewText: "Rings 2 and 3 only" });
  });

  it("is kept per screen, so two screens can show different things", async () => {
    const tournament = await db.tournament.findUniqueOrThrow({ where: { id: "main" } });
    const second = (await db.device.create({ data: { label: "Screen 8", role: "overview", claimedAt: new Date(), codeEpoch: tournament.codeEpoch } })).id;
    await setOverviewView(db, overviewId, { show: "rings", rings: [1] });
    await setOverviewView(db, second, { show: "divisions", divisionIds: ["demo-division-2"] });
    expect((await me(overviewId)).device?.overviewView).toEqual({ show: "rings", rings: [1] });
    expect((await me(second)).device?.overviewView).toEqual({ show: "divisions", divisionIds: ["demo-division-2"] });
    // Back to everything.
    await setOverviewView(db, second, EVERYTHING);
    expect((await db.device.findUniqueOrThrow({ where: { id: second } })).overviewView).toBeNull();
  });

  it("is refused for a ring screen, a ring the event does not have, or a division that is gone", async () => {
    const tournament = await db.tournament.findUniqueOrThrow({ where: { id: "main" } });
    const ring = (await db.device.create({ data: { label: "Ring screen", role: "ring", ringNumber: 1, codeEpoch: tournament.codeEpoch } })).id;
    await expect(setOverviewView(db, ring, EVERYTHING)).rejects.toThrow(/not an overview screen/);
    await expect(setOverviewView(db, overviewId, { show: "rings", rings: [7] })).rejects.toThrow(/no ring 7/);
    await expect(setOverviewView(db, overviewId, { show: "divisions", divisionIds: ["nope"] })).rejects.toThrow(/no longer there/);
  });

  it("can fix a screen on one section of a bracket, listed on the desk once the bracket is made", async () => {
    expect((await loadDeskData(db, "desk")).bracketSections).toEqual([]);
    await runToTheEnd(db, "demo-division", { bracketRing: 3 });
    const desk = await loadDeskData(db, "desk");
    expect(desk.bracketSections).toEqual([{ divisionId: "demo-division", division: "Try-it longsword", sections: [{ key: "whole", label: "the whole bracket" }] }]);
    await setOverviewView(db, overviewId, { show: "section", divisionId: "demo-division", section: "whole" });
    expect((await loadDeskData(db, "desk")).devices.find((device) => device.id === overviewId)?.overviewText).toBe("Try-it longsword bracket, the whole bracket, all the time");
  });
});

describe("the scorecard time", () => {
  it("is 8 seconds unless changed, and 0 turns scorecards off", async () => {
    expect((await loadPublicState(db))?.scorecardSeconds).toBe(8);
    await updateSettings(db, { scorecardSeconds: 0 });
    expect((await loadPublicState(db))?.scorecardSeconds).toBe(0);
    await expect(updateSettings(db, { scorecardSeconds: 31 })).rejects.toThrow(/0 for no scorecards/);
  });
});

describe("a finished match's scorecard on the live page", () => {
  it("lists every exchange that counted, in order, in the corner names, and nothing private", async () => {
    const send = (entries: object[]) =>
      receiveEntries(db, { ringNumber: 1, deviceId: null, sentAt: 5_000, entries: entries.map((entry) => ({ id: id(), matchId: "demo-match-1", clockMs: 0, createdAt: 5_000, ...entry })) });
    const undone = { id: "taken-back-hit-01", matchId: "demo-match-1", kind: "hit", side: "red", categoryId: "high", clockMs: 3_000, createdAt: 5_000 };
    await send([{ kind: "clock_start" }]);
    await receiveEntries(db, { ringNumber: 1, deviceId: null, sentAt: 5_000, entries: [undone] });
    await send([
      { kind: "undo", undoesId: undone.id, clockMs: 3_000 },
      { kind: "hit", side: "red", categoryId: "low", clockMs: 12_000 },
      { kind: "penalty", side: "blue", typeId: "penalty", reason: "PRIVATE reason", clockMs: 20_000 },
      { kind: "hit", side: "blue", categoryId: "high", afterblow: { higher: "blue" }, clockMs: 65_000 },
      { kind: "clock_stop", clockMs: 70_000 },
      { kind: "result", ending: "couldNotContinue", side: "blue", winner: "red", note: "PRIVATE note", clockMs: 70_000 },
    ]);
    expect(await loadPublicScorecard(db, "demo-match-2")).toBeNull();
    const card = await loadPublicScorecard(db, "demo-match-1");
    expect(card).toMatchObject({ ending: "A fighter could not continue", result: { id: "demo-match-1", winner: "red", score: { red: 1, blue: 1 } } });
    expect(card?.exchanges).toEqual([
      { clock: "0:12", text: "Red: low priority, 1 point" },
      { clock: "0:20", text: "Penalty against Blue: warning" },
      { clock: "1:05", text: "Blue: high priority. Afterblow by Red. 1 point to Blue" },
    ]);
    const response = await scorecardRoute(new Request("http://scores.test/api/live/match/demo-match-1"), { params: Promise.resolve({ id: "demo-match-1" }) });
    const text = await response.text();
    expect(text).not.toContain("PRIVATE");
    // The whole list of field names, so a new one has to be added on purpose.
    const keys = new Set<string>();
    const walk = (value: unknown) => {
      if (Array.isArray(value)) value.forEach(walk);
      else if (value && typeof value === "object") {
        for (const [key, inner] of Object.entries(value)) {
          keys.add(key);
          walk(inner);
        }
      }
    };
    walk(JSON.parse(text));
    expect([...keys].sort()).toEqual(
      ["result", "ending", "exchanges", "clock", "text", "id", "ringNumber", "division", "divisionId", "stage", "red", "blue", "name", "club", "score", "winner", "reason", "finishedAt"].sort(),
    );
    const missing = await scorecardRoute(new Request("http://scores.test/api/live/match/demo-match-2"), { params: Promise.resolve({ id: "demo-match-2" }) });
    expect(missing.status).toBe(404);
  });
});

describe("naming a screen (m24)", () => {
  it("gives a screen the organiser's name, trimmed, and shows it on the desk", async () => {
    expect(await renameDevice(db, overviewId, "  TV   by the door ")).toBe("Screen 7 is now called TV by the door.");
    const desk = await loadDeskData(db, "desk");
    expect(desk.devices.find((device) => device.id === overviewId)?.label).toBe("TV by the door");
  });

  it("refuses an empty name and a screen that has gone", async () => {
    await expect(renameDevice(db, overviewId, "   ")).rejects.toThrow("Enter a name for the screen.");
    await expect(renameDevice(db, "no-such-screen", "TV")).rejects.toThrow("no longer listed");
  });
});
