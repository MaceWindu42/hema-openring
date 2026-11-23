// Corner names and colours, logos and saved looks, from the desk through to
// every screen that shows them.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { GET as getLogo } from "@/app/api/logos/[id]/route";
import { DEFAULT_LOOK } from "@/lib/look";
import { lookForDivision, type PublicState } from "@/lib/public-types";
import { freshThreeRings } from "@/test/helpers";
import { closeDb, type Db } from "./db";
import { loadDeskData } from "./desk";
import { divisionResultsCsv } from "./divisions";
import { checkSvg } from "./logo-file";
import { clearDemo, loadDemo } from "./demo";
import { applyLook, deleteLook, exportLook, forgetUnusedLogos, importLook, removeLogo, renameLook, saveLook, setCorners, setLogo } from "./looks";
import { loadPublicState } from "./public-state";
import { receiveEntries } from "./receive";
import { loadBoardState, loadRingSnapshot } from "./ring-state";

let db: Db;
let counter = 0;
const NOW = Date.UTC(2026, 10, 23, 10, 0, 0);
const EVENT = { kind: "event" } as const;
const WOMENS = { kind: "division", eventId: "demo-division-2" } as const;
const OPEN = { kind: "division", eventId: "demo-division" } as const;

// An en dash or an em dash, written by number so this file has none in it.
const LONG_DASH = new RegExp(`[${String.fromCharCode(0x2013)}${String.fromCharCode(0x2014)}]`);

const GOLD_SILVER ={ red: { name: "Gold", colour: "#f2c200" }, blue: { name: "Silver", colour: "#5a6270" } };

// The smallest PNG there is: one transparent pixel.
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64");
const SVG = Buffer.from('<?xml version="1.0"?>\n<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 10 10"><defs><linearGradient id="g"/></defs><rect width="10" height="10" fill="url(#g)"/><use xlink:href="#g"/></svg>');

const entry = (matchId: string, kind: string, extra: object = {}) => ({ id: `looks-${String(++counter).padStart(5, "0")}`, matchId, kind, clockMs: 0, createdAt: 9_000_000, ...extra });
const send = (ringNumber: number, entries: object[]) => receiveEntries(db, { ringNumber, deviceId: null, sentAt: 9_000_000, entries, now: NOW });

// The made-up tournament gives its divisions looks of their own. These
// tests start from an event where nothing has a look of its own yet.
async function plainEvent(): Promise<Db> {
  const fresh = await freshThreeRings();
  await fresh.event.updateMany({ data: { redName: null, redColour: null, blueName: null, blueColour: null, logoId: null } });
  await forgetUnusedLogos(fresh);
  return fresh;
}

beforeEach(async () => {
  db = await plainEvent();
});

afterAll(async () => {
  await closeDb();
});

describe("corners", () => {
  it("start as red and blue, the colours the screens always had", async () => {
    const board = await loadBoardState(db, 1, NOW);
    expect(board?.look).toEqual(DEFAULT_LOOK);
    expect(board?.current?.look).toEqual(DEFAULT_LOOK);
  });

  it("can be renamed and recoloured for the event, and every screen and its words follow", async () => {
    expect(await setCorners(db, EVENT, GOLD_SILVER)).toBe("The event now uses Gold and Silver.");
    await send(1, [entry("demo-match-1", "clock_start"), entry("demo-match-1", "hit", { side: "red", categoryId: "high", clockMs: 3_000 })]);
    const board = await loadBoardState(db, 1, NOW);
    expect(board?.current?.look).toEqual({ ...GOLD_SILVER, logo: null });
    expect(board?.current?.lastExchange).toBe("Gold: high priority, 3 points");
    expect(board?.onDeck?.look.blue.name).toBe("Silver");
    const snapshot = await loadRingSnapshot(db, 1, NOW);
    expect(snapshot?.look?.red.name).toBe("Gold");
    expect(snapshot?.matches[0].look?.blue).toEqual({ name: "Silver", colour: "#5a6270" });

    await send(1, [entry("demo-match-1", "result", { clockMs: 3_000, ending: "forfeit", side: "blue" })]);
    expect((await loadBoardState(db, 1, NOW))?.lastResult?.text).toBe("Aldous Venn (Gold) won by forfeit");
    const state = (await loadPublicState(db, NOW)) as PublicState;
    expect(state.look.red.name).toBe("Gold");
    expect(state.finished[0].text).toBe("Aldous Venn (Gold) won by forfeit");
    // The scoring record still says red: only the words changed.
    expect(await db.match.findUniqueOrThrow({ where: { id: "demo-match-1" } })).toMatchObject({ winner: "red", endSide: "blue" });
  });

  it("can be set for one division, which overrides the event's until taken back", async () => {
    await setCorners(db, WOMENS, GOLD_SILVER);
    const state = (await loadPublicState(db, NOW)) as PublicState;
    expect(lookForDivision(state, "demo-division-2").red.name).toBe("Gold");
    expect(lookForDivision(state, "demo-division").red.name).toBe("Red");
    expect(state.rings[1].current?.divisionId).toBe("demo-division-2");
    expect((await loadBoardState(db, 2, NOW))?.current?.look.red.name).toBe("Gold");
    expect((await loadBoardState(db, 1, NOW))?.current?.look.red.name).toBe("Red");

    // A change to the event's corners does not reach the division that has its own.
    await setCorners(db, EVENT, { red: { name: "Black", colour: "#111111" }, blue: { name: "White", colour: "#f2f2f2" } });
    expect((await loadBoardState(db, 2, NOW))?.current?.look.red.name).toBe("Gold");
    expect((await loadBoardState(db, 1, NOW))?.current?.look.red.name).toBe("Black");

    expect(await setCorners(db, WOMENS, null)).toBe("Try-it women's longsword now uses the event's corners.");
    expect((await loadBoardState(db, 2, NOW))?.current?.look.red.name).toBe("Black");
  });

  it("warns in plain words about colours that are hard to tell apart, and saves them anyway", async () => {
    const words = await setCorners(db, EVENT, { red: { name: "Red", colour: "#c8102e" }, blue: { name: "Green", colour: "#1b5e20" } });
    expect(words).toMatch(/^The event now uses Red and Green\. Saved, but take a look: .*colour blind/);
    expect((await loadDeskData(db, "desk")).looks.event.warnings).toHaveLength(1);
  });

  it("refuses names that are empty, too long or the same, and colours it cannot read", async () => {
    await expect(setCorners(db, EVENT, { ...GOLD_SILVER, red: { name: " ", colour: "#000000" } })).rejects.toThrow(/Give the first corner a name/);
    await expect(setCorners(db, EVENT, { ...GOLD_SILVER, red: { name: "A very long corner name", colour: "#000000" } })).rejects.toThrow(/at most 16/);
    await expect(setCorners(db, EVENT, { ...GOLD_SILVER, blue: { name: "gold", colour: "#000000" } })).rejects.toThrow(/different names/);
    await expect(setCorners(db, EVENT, { ...GOLD_SILVER, red: { name: "Gold", colour: "url(x)" } })).rejects.toThrow(/not one this app can read/);
  });

  it("name the results file's columns", async () => {
    await setCorners(db, OPEN, GOLD_SILVER);
    const csv = (await divisionResultsCsv(db, "demo-division")).text;
    expect(csv).toContain(`Corners,"Gold is the first corner (red in the data file), Silver the second (blue)"`);
    expect(csv).toContain("stage,round,ring,gold,gold club,silver,silver club,status,gold score,silver score,");
    expect(csv).not.toMatch(LONG_DASH);
  });
});

describe("logos", () => {
  it("are kept in the data file and served to anyone, for good", async () => {
    await setLogo(db, EVENT, PNG, "club.png");
    const desk = await loadDeskData(db, "desk");
    const address = desk.looks.event.logo as string;
    expect(address).toMatch(/^\/api\/logos\/[0-9a-f]{32}$/);
    expect(desk.tournament.logo).toBe(address);
    const response = await getLogo(new Request(`http://scores.test${address}`), { params: Promise.resolve({ id: address.split("/").pop() as string }) });
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/png");
    expect(response.headers.get("cache-control")).toMatch(/immutable/);
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(Buffer.from(await response.arrayBuffer())).toEqual(PNG);
    const missing = await getLogo(new Request("http://scores.test/api/logos/x"), { params: Promise.resolve({ id: "0".repeat(32) }) });
    expect(missing.status).toBe(404);
  });

  it("show the event's logo for a division with none, and the division's own where it has one", async () => {
    await setLogo(db, EVENT, PNG, "event.png");
    await setLogo(db, WOMENS, SVG, "division.svg");
    const state = (await loadPublicState(db, NOW)) as PublicState;
    expect(lookForDivision(state, "demo-division").logo).toBe(state.look.logo);
    expect(lookForDivision(state, "demo-division-2").logo).not.toBe(state.look.logo);
    expect((await loadBoardState(db, 2, NOW))?.current?.look.logo).toBe(lookForDivision(state, "demo-division-2").logo);
    await removeLogo(db, WOMENS);
    expect((await loadBoardState(db, 2, NOW))?.current?.look.logo).toBe(state.look.logo);
    // The division's old logo is not used by anything now, so it is gone.
    expect(await db.logo.count()).toBe(1);
    await removeLogo(db, EVENT);
    expect(await db.logo.count()).toBe(0);
    expect((await loadBoardState(db, 2, NOW))?.current?.look.logo).toBeNull();
  });

  it("refuses files that are not pictures, too large, or SVG files with a script or outside links", async () => {
    await expect(setLogo(db, EVENT, Buffer.from("hello"), "a.txt")).rejects.toThrow(/not a picture this app can use/);
    await expect(setLogo(db, EVENT, Buffer.concat([PNG, Buffer.alloc(1024 * 1024)]), "big.png")).rejects.toThrow(/larger than 1 MB/);
    await expect(setLogo(db, EVENT, Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'), "a.svg")).rejects.toThrow(/contains a script/);
    expect(await db.logo.count()).toBe(0);
  });

  it("knows a safe SVG from an unsafe one", () => {
    expect(checkSvg(SVG.toString())).toBeNull();
    expect(checkSvg('<svg onload="x()"/>')).toBe("it contains a script");
    expect(checkSvg('<svg><a href="javascript:x()"/></svg>')).toBe("it contains a script");
    expect(checkSvg('<svg><image href="https://example.invalid/a.png"/></svg>')).toBe("it loads other files");
    expect(checkSvg('<svg><style>@import "x.css";</style></svg>')).toBe("it loads other files");
    expect(checkSvg('<svg><rect fill="url(https://x/y)"/></svg>')).toBe("it loads other files");
    expect(checkSvg('<svg><foreignObject/></svg>')).toBe("it contains something other than a picture");
    expect(checkSvg('<!DOCTYPE svg [<!ENTITY x "y">]><svg/>')).toBe("it contains settings a picture does not need");
    expect(checkSvg('<svg><image href="data:image/png;base64,AAAA"/></svg>')).toBeNull();
  });
});

describe("the made-up tournament", () => {
  it("gives its two divisions different looks, and takes its logos away again when cleared", async () => {
    await clearDemo(db);
    await loadDemo(db);
    const state = (await loadPublicState(db, NOW)) as PublicState;
    const open = lookForDivision(state, "demo-division");
    const womens = lookForDivision(state, "demo-division-2");
    expect(open).toMatchObject({ red: { name: "Red" }, blue: { name: "Blue" } });
    expect(womens).toMatchObject({ red: { name: "Black", colour: "#111111" }, blue: { name: "White", colour: "#f2f2f2" } });
    expect(open.logo).not.toBeNull();
    expect(womens.logo).not.toBeNull();
    expect(open.logo).not.toBe(womens.logo);
    expect(state.look.logo).toBeNull();
    expect(await db.logo.count()).toBe(2);
    await clearDemo(db);
    expect(await db.logo.count()).toBe(0);
  });
});

describe("saved looks", () => {
  it("save a look, put it on a division, rename it and delete it", async () => {
    await setCorners(db, EVENT, GOLD_SILVER);
    await setLogo(db, EVENT, PNG, "event.png");
    expect(await saveLook(db, "Club open look", EVENT)).toMatch(/^Saved as Club open look\./);
    await expect(saveLook(db, "club OPEN look", EVENT)).rejects.toThrow(/already a saved look/);
    // The event changes back: the saved look keeps what it had.
    await setCorners(db, EVENT, { red: { name: "Red", colour: "#c8102e" }, blue: { name: "Blue", colour: "#1d5fd6" } });
    await removeLogo(db, EVENT);
    expect(await db.logo.count()).toBe(1);

    const saved = (await loadDeskData(db, "desk")).looks.saved;
    expect(saved).toHaveLength(1);
    expect(saved[0].look).toMatchObject(GOLD_SILVER);
    expect(await applyLook(db, saved[0].id, WOMENS)).toBe("Try-it women's longsword now has the look Club open look.");
    const desk = await loadDeskData(db, "desk");
    expect(desk.looks.divisions.find((division) => division.id === "demo-division-2")).toMatchObject({ ownCorners: true, ownLogo: true, look: { ...GOLD_SILVER, logo: saved[0].look.logo } });
    expect(desk.looks.divisions.find((division) => division.id === "demo-division")).toMatchObject({ ownCorners: false, ownLogo: false, look: DEFAULT_LOOK });

    expect(await renameLook(db, saved[0].id, "Battle look")).toBe("Club open look is now called Battle look.");
    expect(await deleteLook(db, saved[0].id)).toBe("Battle look is deleted. The event and divisions keep the look they have.");
    // The division still uses the logo, so it is kept.
    expect(await db.logo.count()).toBe(1);
    expect((await loadBoardState(db, 2, NOW))?.current?.look.red.name).toBe("Gold");
  });

  it("go to a file and come back, logo and all", async () => {
    await setCorners(db, WOMENS, GOLD_SILVER);
    await setLogo(db, WOMENS, SVG, "division.svg");
    await saveLook(db, "Travelling look", WOMENS);
    const [look] = (await loadDeskData(db, "desk")).looks.saved;
    const file = await exportLook(db, look.id);
    expect(file.fileName).toBe("travelling-look.look.json");
    expect(JSON.parse(file.text)).toMatchObject({ kind: "openring-look", name: "Travelling look", red: GOLD_SILVER.red, logo: { type: "image/svg+xml" } });

    // On another server: a fresh data file.
    db = await plainEvent();
    expect(await importLook(db, file.text)).toBe("Travelling look was added to the saved looks. Use it for the event or a division.");
    expect(await importLook(db, file.text)).toMatch(/^Travelling look \(2\) was added/);
    const saved = (await loadDeskData(db, "desk")).looks.saved;
    expect(saved.map((item) => item.name)).toEqual(["Travelling look", "Travelling look (2)"]);
    expect(saved[0].look.logo).toBe(saved[1].look.logo);
    expect(await db.logo.count()).toBe(1);
    await expect(importLook(db, "{}")).rejects.toThrow(/not a look file/);
    await expect(importLook(db, "nonsense")).rejects.toThrow(/could not be read/);
  });
});
