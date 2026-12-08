// The website link against a made-up website (scripts/fake-website.mjs)
// that implements the agreement: the seq rule, the limits, "too many
// requests", tombstones and the shapes of section 10. Entrants in, results
// out, check-ins out, and what never leaves the hall.
import fs from "node:fs";
import path from "node:path";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FAKE_CODE, checkData, createFakeWebsite } from "../../../scripts/fake-website.mjs";
import type { BuiltObject } from "@/lib/website-link/contract";
import { includeKey } from "@/lib/website-link/entrants";
import { playMatch, runDoubleToTheEnd, stageMatches, view } from "@/test/division-helpers";
import { freshThreeRings } from "@/test/helpers";
import { GET, POST } from "@/app/api/desk/website-link/route";
import { organiserCookie } from "./auth";
import { writeBackup } from "./backup";
import { setCheckedIn, setGear } from "./check-in";
import { closeDb, getDb, type Db } from "./db";
import { loadDeskData } from "./desk";
import { acceptDraw, confirmAdvancement, drawLots, divisionResultsCsv, makePoolMatches, markDivisionFinal, setDivisionFormat, undoAdvancement } from "./divisions";
import { dbFile } from "./paths";
import { loadPublicState } from "./public-state";
import { receiveEntries } from "./receive";
import { buildObjects } from "./website-link/build";
import { previewEntrants, saveEntrants, testLink } from "./website-link/entrants";
import { afterRestart, sendRound } from "./website-link/sender";
import { loadLinkStatus, saveLinkSettings } from "./website-link/settings";
import { undoWithdrawal, withdrawFromDivision } from "./withdrawals";

type Fake = ReturnType<typeof createFakeWebsite>;
type Stored = { kind: string; id: string; seq: number; deleted: boolean; divisionId: string | null; data: Record<string, unknown> | null };

let db: Db;
let fake: Fake;
let address: string;
let now: number;
let counter = 0;

const OPEN = "demo-division";
const WEB_LONG = "fake-div-longsword";

const stored = (kind?: string): Stored[] => [...(fake.site.objects.values() as Iterable<Stored>)].filter((item) => !kind || item.kind === kind);
const held = (kind: string, id: string): Stored | undefined => (fake.site.objects as Map<string, Stored>).get(`${kind}|${id}`);
const putCount = () => fake.site.requests.filter((request) => request.method === "PUT" && request.path.endsWith("/objects")).length;
const round = (options: { force?: boolean; advance?: number } = {}) => {
  now += options.advance ?? 20_000;
  return sendRound(db, { now, force: options.force });
};
const entry = (matchId: string, kind: string, extra: object = {}) => ({ id: `link-entry-${String(++counter).padStart(5, "0")}`, matchId, kind, clockMs: 0, createdAt: 9_000_000, ...extra });
const ringOf = async (matchId: string) => (await db.match.findUniqueOrThrow({ where: { id: matchId }, include: { ring: true } })).ring.number;
const send = async (matchId: string, entries: object[]) => receiveEntries(db, { ringNumber: await ringOf(matchId), deviceId: null, sentAt: 9_000_000, entries, now });

// Links the made-up tournament the way an organiser would with the default
// choices: the website's longsword division goes into the made-up one by
// name, and its rapier division becomes a new division.
async function linkByFetching(include: string[] = []) {
  const preview = await previewEntrants(db, { again: true, choices: { include } });
  return saveEntrants(db, { fingerprint: preview.fingerprint, choices: { include } });
}

beforeEach(async () => {
  db = await freshThreeRings();
  fake = createFakeWebsite();
  address = await fake.listen(0);
  now = Date.now();
  await saveLinkSettings(db, { baseUrl: address, accessCode: FAKE_CODE, enabled: true });
});

afterEach(async () => {
  await fake.close();
  vi.restoreAllMocks();
});

afterAll(async () => {
  await closeDb();
});

// ---------------------------------------------------------------------------

describe("the made-up website itself", () => {
  it("accepts the agreement's own example whole, then answers stale, and keeps the seq rule", async () => {
    const example = fs
      .readFileSync(path.resolve(import.meta.dirname, "../../../docs/website-link/scoring-link-example.json"), "utf8")
      .replaceAll("DIVISION_ID", WEB_LONG)
      .replaceAll("ENTRANT_1", "fake-ent-aldous")
      .replaceAll("ENTRANT_2", "fake-ent-marit")
      .replaceAll("ENTRANT_3", "fake-ent-ada");
    const put = (body: string) => fetch(`${address}/objects`, { method: "PUT", headers: { Authorization: `Bearer ${FAKE_CODE}`, "Content-Type": "application/json" }, body }).then((response) => response.json());
    const first = await put(example);
    expect(first.accepted).toBe(19);
    expect(first.results.every((item: { result: string }) => item.result === "accepted")).toBe(true);
    expect((await put(example)).stale).toBe(19);
    const lower = await put(JSON.stringify({ objects: [{ kind: "match", id: "final", seq: 1, divisionId: WEB_LONG, data: { a: { label: "x" }, b: { label: "y" }, status: "scheduled" } }] }));
    expect(lower.results[0].result).toBe("stale");
    const elsewhere = await put(JSON.stringify({ objects: [{ kind: "pool", id: "p", seq: 1, divisionId: "another-tournaments-division", data: { name: "Pool A", columns: [], rows: [] } }] }));
    expect(elsewhere.results[0].reason).toBe("unknown_division");
    const wrong = await fetch(`${address}/tournament`, { headers: { Authorization: "Bearer not-the-code" } });
    expect(wrong.status).toBe(401);
  });
});

describe("settings and the test button", () => {
  it("says it is connected, by the website's name", async () => {
    const result = await testLink(db);
    expect(result).toEqual({ ok: true, message: "Connected to Example Autumn Open. The website has 2 divisions." });
    expect((await loadLinkStatus(db)).websiteName).toBe("Example Autumn Open");
  });

  it("says plainly when the code is wrong, the site cannot be reached, or it speaks another version", async () => {
    await saveLinkSettings(db, { accessCode: "hsl_wrong-code-entirely" });
    expect((await testLink(db)).message).toMatch(/did not accept the access code/);

    await saveLinkSettings(db, { baseUrl: address.replace("/api/scoring/v1", "/elsewhere"), accessCode: FAKE_CODE });
    expect((await testLink(db)).message).toMatch(/not as a scoring link, version 1/);

    const closed = createFakeWebsite();
    const gone = await closed.listen(0);
    await closed.close();
    await saveLinkSettings(db, { baseUrl: gone });
    expect((await testLink(db)).message).toMatch(/Could not reach the website/);
  });

  it("never sends the code back to the desk, and refuses an address or code that cannot be right", async () => {
    const status = await loadLinkStatus(db);
    expect(status.hasCode).toBe(true);
    expect(JSON.stringify(status)).not.toContain(FAKE_CODE);
    await expect(saveLinkSettings(db, { baseUrl: "club.example" })).rejects.toThrow(/not a web address/);
    await expect(saveLinkSettings(db, { accessCode: "two words" })).rejects.toThrow(/spaces/);
    await expect(saveLinkSettings(db, { sendSeconds: 1 })).rejects.toThrow(/Send every 5 to 600 seconds/);
    // A blank code box keeps the saved code.
    await saveLinkSettings(db, { accessCode: "  " });
    expect((await testLink(db)).ok).toBe(true);
  });

  it("does nothing at all while the link is off", async () => {
    await saveLinkSettings(db, { enabled: false });
    await linkByFetching();
    const before = fake.site.requests.length;
    const report = await round();
    expect(report.ran).toBe(false);
    expect(fake.site.requests.length).toBe(before);
    expect((await loadLinkStatus(db)).headline).toMatch(/The link is off/);
  });
});

// ---------------------------------------------------------------------------

describe("entrants in", () => {
  it("previews before saving: divisions matched by name, people found or added, held places shown, withdrawals left out", async () => {
    const { plan } = await previewEntrants(db, { again: true, choices: {} });
    expect(plan.tournamentName).toBe("Example Autumn Open");
    expect(plan.divisions.map((item) => [item.websiteId, item.choice])).toEqual([
      [WEB_LONG, OPEN],
      ["fake-div-rapier", "new"],
    ]);
    const byName = new Map(plan.people.map((item) => [item.name, item]));
    expect(byName.get("Aldous Venn")).toMatchObject({ personId: "demo-fighter-1", action: "change", enter: [] });
    expect(byName.get("Aldous Venn")?.changes).toEqual(["found on the website by name and club, and linked to it", "HEMA Ratings id set to 1001", "agreed to HEMA Ratings"]);
    expect(byName.get("Marit Solberg")?.changes).toContain("asked for no photos");
    expect(byName.get("Ada Example")).toMatchObject({ action: "add", enter: [OPEN, "new:fake-div-rapier"] });
    expect(byName.has("Cal Gone")).toBe(false);
    expect(plan.awaiting.map((item) => [item.name, item.included])).toEqual([["Bea Pending", false]]);
    // Nothing saved yet.
    expect(await db.person.count({ where: { websiteEntrantId: { not: null } } })).toBe(0);
  });

  it("saves it: links kept on people and divisions, a new person not checked in with gear not checked, and the website's answers", async () => {
    const message = await linkByFetching();
    expect(message).toMatch(/1 person added, 2 people changed, 2 entries made, 0 withdrawn/);
    expect(message).toMatch(/New divisions: Example rapier/);
    const ada = await db.person.findFirstOrThrow({ where: { websiteEntrantId: "fake-ent-ada" }, include: { entries: true } });
    expect(ada).toMatchObject({ name: "Ada Example", checkedIn: false, websiteCheckedIn: false, ratingsConsent: true });
    expect(ada.entries.map((item) => item.gearStatus)).toEqual(["notYet", "notYet"]);
    expect(await db.person.findUniqueOrThrow({ where: { id: "demo-fighter-1" } })).toMatchObject({ websiteEntrantId: "fake-ent-aldous", hemaRatingsId: "1001", ratingsConsent: true, checkedIn: true });
    expect(await db.person.findUniqueOrThrow({ where: { id: "demo-fighter-2" } })).toMatchObject({ websiteEntrantId: "fake-ent-marit", noPhotos: true, ratingsConsent: null });
    expect((await db.event.findUniqueOrThrow({ where: { id: OPEN } })).websiteDivisionId).toBe(WEB_LONG);
    expect((await db.event.findFirstOrThrow({ where: { name: "Example rapier" } })).websiteDivisionId).toBe("fake-div-rapier");
  });

  it("updates on a second fetch instead of adding again, asking the website only if something changed", async () => {
    await linkByFetching();
    const people = await db.person.count();
    const again = await previewEntrants(db, { again: true, choices: {} });
    expect(again.plan.canApply).toBe(false);
    // The tournament, the entrants and the class times: nothing changed.
    expect(fake.site.requests.filter((request) => request.status === 304).length).toBe(3);

    // The website renames Ada, and Bea pays.
    const list = fake.site.entrants[WEB_LONG];
    list[2] = { ...list[2], displayName: "Ada Example-Smith" };
    list[3] = { ...list[3], status: "confirmed" };
    const changed = await previewEntrants(db, { again: true, choices: {} });
    expect(changed.plan.people.find((item) => item.entrantId === "fake-ent-ada")?.changes).toEqual(["name changed from Ada Example to Ada Example-Smith"]);
    expect(changed.plan.summary).toMatchObject({ add: 1, newEntries: 1 });
    await saveEntrants(db, { fingerprint: changed.fingerprint, choices: {} });
    expect(await db.person.count()).toBe(people + 1);
    expect(await db.person.count({ where: { name: "Ada Example-Smith" } })).toBe(1);
  });

  it("enters a held place only when ticked, and refuses a save made from an older list", async () => {
    await linkByFetching([includeKey("fake-ent-held", WEB_LONG)]);
    const bea = await db.person.findFirstOrThrow({ where: { websiteEntrantId: "fake-ent-held" }, include: { entries: true } });
    expect(bea.entries.map((item) => [item.eventId, item.status])).toEqual([[OPEN, "entered"]]);

    const old = await previewEntrants(db, { again: true, choices: {} });
    fake.site.entrants[WEB_LONG].push({ entrantId: "fake-ent-late", displayName: "Lou Late", club: "", status: "confirmed", checkedIn: false, hemaRatingsId: null, ratingsConsent: "granted", noPhotos: false });
    await previewEntrants(db, { again: true, choices: {} });
    await expect(saveEntrants(db, { fingerprint: old.fingerprint, choices: {} })).rejects.toThrow(/changed since this preview/);
  });

  it("withdraws someone the website says withdrew before the draw, and only tells the organiser once they are drawn", async () => {
    await linkByFetching();
    const list = fake.site.entrants[WEB_LONG];
    list[2] = { ...list[2], status: "withdrawn" };
    const before = await previewEntrants(db, { again: true, choices: {} });
    expect(before.plan.people.find((item) => item.entrantId === "fake-ent-ada")?.withdraw).toEqual([OPEN]);
    await saveEntrants(db, { fingerprint: before.fingerprint, choices: {} });
    const ada = await db.person.findFirstOrThrow({ where: { websiteEntrantId: "fake-ent-ada" }, include: { entries: true } });
    expect(ada.entries.find((item) => item.eventId === OPEN)?.status).toBe("withdrawn");

    await acceptDraw(db, OPEN, { poolCount: 2, drawNumber: 99 });
    list[0] = { ...list[0], status: "withdrawn" };
    const after = await previewEntrants(db, { again: true, choices: {} });
    expect(after.plan.people.find((item) => item.entrantId === "fake-ent-aldous")?.withdraw ?? []).toEqual([]);
    expect(after.plan.notes.join(" ")).toMatch(/Aldous Venn withdrew from Try-it longsword, and they have been drawn into a pool or a bracket here/);
  });
});

// ---------------------------------------------------------------------------

describe("results out", () => {
  beforeEach(async () => {
    await linkByFetching();
  });

  it("sends rings, matches and people added at the desk, every one accepted, and nothing again until something changes", async () => {
    const report = await round();
    expect(report).toMatchObject({ ran: true, rejected: 0, waiting: 0 });
    expect(report.accepted).toBeGreaterThan(5);
    expect(stored("ring").map((item) => item.id).sort()).toEqual(["ring-1", "ring-2", "ring-3"]);
    // Website entrants are pointed at by their id, never by name.
    const first = held("match", "demo-match-1");
    expect(first?.data).toMatchObject({ a: { entrantId: "fake-ent-aldous" }, b: { entrantId: "fake-ent-marit" }, status: "scheduled", ringId: "ring-1" });
    expect(JSON.stringify(first)).not.toContain("Aldous");
    // Someone who did not come from the website is a desk entrant.
    const desk = stored("desk_entrant");
    expect(desk.map((item) => item.data?.name)).toContain("Tobias Achterberg");
    expect(held("ring", "ring-1")?.data).toMatchObject({ name: "Ring 1", currentMatchId: null, nextMatchIds: ["demo-match-1", "demo-match-2", "demo-match-3", "demo-match-4"] });

    const puts = putCount();
    const quiet = await round();
    expect(quiet).toMatchObject({ ran: true, accepted: 0, waiting: 0 });
    expect(putCount()).toBe(puts);
    expect((await loadLinkStatus(db)).headline).toBe("On. The website has everything.");
  });

  it("raises a match's seq by one each time it changes, with the live score, then the result", async () => {
    await round();
    expect(held("match", "demo-match-1")?.seq).toBe(1);
    await send("demo-match-1", [entry("demo-match-1", "clock_start"), entry("demo-match-1", "hit", { side: "red", categoryId: "high", clockMs: 4_000 })]);
    await round();
    expect(held("match", "demo-match-1")).toMatchObject({ seq: 2, data: { status: "live", a: { entrantId: "fake-ent-aldous", score: 3 }, b: { score: 0 } } });
    expect(held("ring", "ring-1")?.data).toMatchObject({ currentMatchId: "demo-match-1" });
    await send("demo-match-1", [entry("demo-match-1", "clock_stop", { clockMs: 9_000 }), entry("demo-match-1", "result", { clockMs: 9_000 })]);
    await round();
    expect(held("match", "demo-match-1")).toMatchObject({ seq: 3, data: { status: "complete", winner: "a", stats: [{ label: "Doubles", value: 0 }] } });
  });

  it("sends a division's pools, bracket placeholders, the bracket and placings, and takes a bracket back with tombstones", async () => {
    await round();
    await acceptDraw(db, OPEN, { poolCount: 2, drawNumber: 424242 });
    await makePoolMatches(db, OPEN);
    await round();
    const pools = stored("pool");
    expect(pools).toHaveLength(2);
    expect(pools[0].data).toMatchObject({ name: "Pool A", sortOrder: 1 });
    expect(held("division_state", WEB_LONG)?.data).toMatchObject({ status: "live" });
    expect(held("tournament_state", "tournament")?.data).toMatchObject({ status: "live" });
    // The made-up practice matches were taken off the rings: tombstones.
    expect(held("match", "demo-match-1")?.deleted).toBe(true);

    for (const match of await stageMatches(db, OPEN, "pool")) await playMatch(db, match.id, { red: 2 });
    await drawLots(db, OPEN).catch(() => undefined);
    const seeds = (await view(db, OPEN)).advance?.expect ?? [];
    await confirmAdvancement(db, OPEN, { ringNumber: 1, expect: seeds });
    await round();
    const bracket = held("bracket", `${OPEN}.bracket`);
    expect(bracket?.data).toMatchObject({ name: "Elimination", rounds: [{ label: "Semi-finals", matchIds: [`${OPEN}.4:0`, `${OPEN}.4:1`] }, { label: "Final", matchIds: [`${OPEN}.2:0`] }] });
    const final = held("match", `${OPEN}.2:0`);
    expect(final?.data).toMatchObject({ status: "scheduled", a: { label: "Winner of semi-final 1" } });
    expect(held("bracket", `${OPEN}.bronze-bracket`)).toBeDefined();
    const semi = held("match", `${OPEN}.4:0`);
    expect(semi?.data).toMatchObject({ label: "Semi-final", round: "Semi-finals", status: "scheduled", ringId: "ring-1" });
    expect(semi?.deleted).toBe(false);

    // Taken back before any bracket match started.
    await undoAdvancement(db, OPEN);
    const report = await round();
    expect(report.rejected).toBe(0);
    expect(held("bracket", `${OPEN}.bracket`)).toMatchObject({ deleted: true, seq: 2 });
    expect(held("bracket", `${OPEN}.bronze-bracket`)?.deleted).toBe(true);
    expect(held("match", `${OPEN}.4:0`)?.deleted).toBe(true);
    expect(held("match", `${OPEN}.2:0`)?.deleted).toBe(true);
    // Made again: the same places come back, one higher.
    await confirmAdvancement(db, OPEN, { ringNumber: 1, expect: seeds });
    await round();
    expect(held("bracket", `${OPEN}.bracket`)).toMatchObject({ deleted: false, seq: 3 });
  });

  it("sends a double elimination bracket as three brackets, with byes drawn as empty places and the second grand final while it may be needed", async () => {
    await db.event.updateMany({ where: { websiteDivisionId: "fake-div-rapier" }, data: { websiteDivisionId: null } });
    await db.event.update({ where: { id: "demo-division-2" }, data: { websiteDivisionId: "fake-div-rapier" } });
    const { fought } = await runDoubleToTheEnd(db, "demo-division-2", {
      rings: [2],
      // The losers bracket champion wins the first grand final.
      pick: ({ red, blue, part, seedOf }) => (part === "grandFinal" ? "blue" : seedOf(red) < seedOf(blue) ? "red" : "blue"),
    });
    expect(fought.some((match) => match.part === "reset")).toBe(true);
    const report = await round();
    expect(report.rejected).toBe(0);
    const winners = held("bracket", "demo-division-2.winners");
    const losers = held("bracket", "demo-division-2.losers");
    const grand = held("bracket", "demo-division-2.grand-final");
    expect(winners?.data).toMatchObject({ name: "Winners bracket", sortOrder: 1 });
    expect(losers?.data).toMatchObject({ name: "Losers bracket", sortOrder: 2 });
    expect(grand?.data).toMatchObject({ name: "Grand final", rounds: [{ label: "Grand final" }, { label: "Grand final, second match" }] });
    const ids = [winners, losers, grand].flatMap((item) => (item?.data?.rounds as { matchIds: string[] }[]).flatMap((one) => one.matchIds));
    const missing = ids.filter((id) => !held("match", id));
    // Seven people in a bracket of eight: one bye in the first round, and
    // the losers bracket place it would have fed.
    expect(missing.length).toBeGreaterThanOrEqual(1);
    expect(missing.every((id) => id.startsWith("demo-division-2.8:") || id.startsWith("demo-division-2.losers:"))).toBe(true);
    expect(stored("match").filter((item) => item.id.startsWith("demo-division-2.") && item.data?.status === "complete")).toHaveLength(fought.length);
    expect(stored("placing").filter((item) => item.divisionId === "fake-div-rapier")).toHaveLength(7);
  });

  it("changes the placings when a withdrawal is taken back while the division is not final, and marks it final only when the organiser does", async () => {
    await setDivisionFormat(db, OPEN, { format: "poolsOnly" });
    await acceptDraw(db, OPEN, { poolCount: 2, drawNumber: 31337 });
    await makePoolMatches(db, OPEN);
    const leaving = (await view(db, OPEN)).pools[0].members[0].id;
    for (const match of await stageMatches(db, OPEN, "pool")) {
      if (match.redFighterId !== leaving && match.blueFighterId !== leaving) await playMatch(db, match.id, { blue: 2 });
    }
    await withdrawFromDivision(db, OPEN, { personId: leaving, reason: "injury", note: "PRIVATE-WITHDRAW-NOTE ankle", pools: "forfeit" });
    await round();
    const placings = stored("placing").filter((item) => !item.deleted);
    expect(placings.length).toBeGreaterThanOrEqual(7);
    const theirs = held("placing", `${OPEN}.place.${leaving}`);
    expect(theirs?.data).toMatchObject({ note: "Withdrawn" });
    expect(held("division_state", WEB_LONG)?.data).toMatchObject({ status: "live" });

    await undoWithdrawal(db, OPEN, leaving);
    await round();
    // Their forfeits are open again, so nobody's place is known.
    expect(stored("placing").every((item) => item.deleted)).toBe(true);
    expect(held("placing", `${OPEN}.place.${leaving}`)?.seq).toBe(2);
    expect(held("division_state", WEB_LONG)?.data).toMatchObject({ status: "live" });

    for (const match of await stageMatches(db, OPEN, "pool")) if (match.status === "queued") await playMatch(db, match.id, { red: 4 });
    await round();
    const back = held("placing", `${OPEN}.place.${leaving}`);
    expect(back).toMatchObject({ deleted: false, seq: 3 });
    expect(back?.data?.note).toBeUndefined();
    expect(held("division_state", WEB_LONG)?.data).toMatchObject({ status: "live" });

    await markDivisionFinal(db, OPEN, true);
    await round();
    expect(held("division_state", WEB_LONG)).toMatchObject({ seq: 2, data: { status: "final" } });
    // The other linked division has not started, so the tournament is not final.
    expect(held("tournament_state", "tournament")?.data).toMatchObject({ status: "live" });
    await markDivisionFinal(db, OPEN, false);
    await round();
    expect(held("division_state", WEB_LONG)).toMatchObject({ seq: 3, data: { status: "live" } });
  });

  it("tells the website about check-ins at the door, and takes the website's own changes", async () => {
    const ada = await db.person.findFirstOrThrow({ where: { websiteEntrantId: "fake-ent-ada" } });
    await setCheckedIn(db, ada.id, true);
    const report = await round();
    // Ada, and Marit Solberg, who was checked in here before the website
    // was linked while the website said she was not: the door's answer.
    expect(report.checkIns).toBe(2);
    expect(fake.site.checkins.get("fake-ent-ada")).toMatchObject({ checkedIn: true });
    expect(fake.site.checkins.get("fake-ent-marit")).toMatchObject({ checkedIn: true });
    expect((await round()).checkIns).toBe(0);
    // Unchecked on the website by its organisers: taken at the next look.
    fake.site.checkins.set("fake-ent-ada", { checkedIn: false });
    await round({ advance: 61_000 });
    expect((await db.person.findUniqueOrThrow({ where: { id: ada.id } })).checkedIn).toBe(false);
    // People added at the desk are never sent.
    const sent = JSON.stringify([...fake.site.checkins.keys()]);
    expect(sent).not.toContain("demo-fighter");
  });

  it("keeps seqs rising across a restart, and starts above the website's numbers after a restore from an older backup", async () => {
    await round();
    const backup = path.join(path.dirname(dbFile()), "older-copy.db");
    // The desk's backup copy: copying scoring.db itself while the app runs
    // would miss what is still in the -wal file beside it.
    await writeBackup(db, backup);
    await send("demo-match-1", [entry("demo-match-1", "clock_start"), entry("demo-match-1", "hit", { side: "blue", categoryId: "high", clockMs: 2_000 })]);
    await round();
    await send("demo-match-1", [entry("demo-match-1", "hit", { side: "blue", categoryId: "high", clockMs: 4_000 })]);
    await round();
    expect(held("match", "demo-match-1")?.seq).toBe(3);

    // A plain restart: the numbers are in the data file.
    await closeDb();
    db = await getDb();
    await afterRestart(db);
    await send("demo-match-1", [entry("demo-match-1", "hit", { side: "blue", categoryId: "high", clockMs: 6_000 })]);
    const after = await round();
    expect(after.rejected).toBe(0);
    expect(held("match", "demo-match-1")).toMatchObject({ seq: 4, data: { b: { score: 9 } } });

    // Put back from the copy made at seq 1: the website holds 4.
    await closeDb();
    fs.copyFileSync(backup, dbFile());
    db = await getDb();
    await afterRestart(db);
    expect((await db.linkObject.findUniqueOrThrow({ where: { kind_objectId: { kind: "match", objectId: "demo-match-1" } } })).seq).toBe(1);
    await send("demo-match-1", [entry("demo-match-1", "clock_start"), entry("demo-match-1", "hit", { side: "red", categoryId: "low", clockMs: 2_000 })]);
    const restored = await round();
    expect(restored).toMatchObject({ rejected: 0, stale: 0 });
    expect(held("match", "demo-match-1")).toMatchObject({ seq: 5, data: { a: { score: 1 }, b: { score: 0 } } });
  });

  it("waits longer each time the website cannot be reached, keeps scoring as normal, and catches up after a long gap", async () => {
    await round();
    fake.site.offline = true;
    const waits: number[] = [];
    await send("demo-match-1", [entry("demo-match-1", "clock_start")]);
    for (let index = 0; index < 4; index++) {
      await send("demo-match-1", [entry("demo-match-1", "hit", { side: "red", categoryId: "low", clockMs: 1_000 * (index + 1) })]);
      const report = await round({ force: true });
      expect(report.error).toMatch(/Could not reach the website/);
      const link = await db.websiteLink.findUniqueOrThrow({ where: { id: "main" } });
      waits.push((link.retryAt?.getTime() ?? 0) - now);
    }
    expect(waits).toEqual([15_000, 30_000, 60_000, 120_000]);
    // The hall carries on: a whole pool round is drawn and scored offline.
    await acceptDraw(db, OPEN, { poolCount: 2, drawNumber: 5 });
    await makePoolMatches(db, OPEN);
    for (const match of (await stageMatches(db, OPEN, "pool")).slice(0, 6)) await playMatch(db, match.id, { red: 1, blue: 2 });
    // Before the wait is over nothing is tried, but what is waiting is
    // counted.
    expect((await round({ advance: 1_000 })).ran).toBe(false);
    expect((await loadDeskData(db, "desk")).rings.length).toBe(3);
    expect(await loadPublicState(db, now)).not.toBeNull();
    const status = await loadLinkStatus(db, now);
    expect(status.headline).toMatch(/Waiting to try again: Could not reach the website/);
    expect(status.waiting).toBeGreaterThan(20);

    fake.site.offline = false;
    const before = fake.site.requests.length;
    const back = await round({ advance: 10 * 60_000 });
    expect(back).toMatchObject({ ran: true, rejected: 0, waiting: 0, error: null });
    // It first asked what the website holds.
    expect(fake.site.requests.slice(before)[0]).toMatchObject({ method: "GET", path: "/api/scoring/v1/objects" });
    expect(stored("pool")).toHaveLength(2);
    expect(stored("match").filter((item) => item.data?.status === "complete")).toHaveLength(6);
    expect((await loadLinkStatus(db)).lastError).toBeNull();
  });

  it("honours too many requests and Retry-After, and sends smaller batches when the website says a send is too large", async () => {
    fake.site.forced.push({ status: 429, retryAfterSeconds: 30 });
    const limited = await round();
    expect(limited.error).toMatch(/fewer requests, for 30 seconds/);
    const link = await db.websiteLink.findUniqueOrThrow({ where: { id: "main" } });
    expect(link.retryAt?.getTime()).toBe(now + 30_000);
    expect((await round({ advance: 20_000 })).ran).toBe(false);
    expect((await round({ advance: 11_000 })).waiting).toBe(0);

    // A website whose batch limit is lower than the agreement's.
    await fake.close();
    fake = createFakeWebsite({ limits: { batch: 15 } });
    await saveLinkSettings(db, { baseUrl: await fake.listen(0) });
    for (let index = 0; index < 8; index++) {
      const report = await round({ advance: 2_000 });
      if (report.ran && report.waiting === 0 && !report.error) break;
    }
    const status = await loadLinkStatus(db);
    expect(status.waiting).toBe(0);
    expect(stored().length).toBeGreaterThan(15);
  });

  it("stops after the website refuses the code, says so plainly, and starts again on Send now once it is fixed", async () => {
    fake.site.code = "hsl_the-website-made-a-new-code";
    const report = await round();
    expect(report.error).toMatch(/did not accept the access code/);
    expect((await round()).ran).toBe(false);
    expect((await loadLinkStatus(db)).headline).toMatch(/^Sending has stopped: The website did not accept the access code/);
    await saveLinkSettings(db, { accessCode: "hsl_the-website-made-a-new-code" });
    expect((await round({ force: true })).error).toBeNull();
    expect(stored("ring")).toHaveLength(3);
  });
});

// ---------------------------------------------------------------------------
// What leaves the hall
// ---------------------------------------------------------------------------

// Every field name each kind may carry, at every level. Each is a field of
// that kind in section 10 of the agreement. A new one must be added here on
// purpose, after checking it is not private.
const ALLOWED: Record<string, Record<string, string[]>> = {
  ring: { "": ["name", "currentMatchId", "nextMatchIds", "sortOrder"] },
  match: {
    "": ["label", "round", "poolId", "ringId", "a", "b", "status", "winner", "startedAt", "finishedAt", "estimatedAt", "note", "stats"],
    a: ["entrantId", "deskId", "label", "score"],
    b: ["entrantId", "deskId", "label", "score"],
    stats: ["label", "value"],
  },
  pool: { "": ["name", "columns", "rows", "matchIds", "sortOrder"], columns: ["key", "label"], rows: ["rank", "entrant", "values"], "rows.entrant": ["entrantId", "deskId"], "rows.values": ["*"] },
  bracket: { "": ["name", "rounds", "sortOrder"], rounds: ["label", "matchIds"] },
  placing: { "": ["place", "entrant", "placeLabel", "note"], entrant: ["entrantId", "deskId"] },
  desk_entrant: { "": ["name", "club"] },
  division_state: { "": ["status", "at"] },
  tournament_state: { "": ["status", "at"] },
  division_schedule: {
    "": ["date", "dayName", "plannedStart", "estimatedFinish", "parts", "ringIds", "ringNames", "tentative", "note", "sortOrder", "minutesPerMatch"],
    parts: ["kind", "estimatedStart", "estimatedFinish"],
  },
};

function fieldsOf(value: unknown, at = "", out = new Map<string, Set<string>>()): Map<string, Set<string>> {
  if (Array.isArray(value)) value.forEach((item) => fieldsOf(item, at, out));
  else if (value && typeof value === "object") {
    for (const [key, inner] of Object.entries(value)) {
      const names = out.get(at) ?? new Set<string>();
      names.add(key);
      out.set(at, names);
      if (at.endsWith("values")) continue;
      fieldsOf(inner, at ? `${at}.${key}` : key, out);
    }
  }
  return out;
}

const SECRETS = {
  injuryNote: "PRIVATE-NOTE left wrist, seen by the medic",
  penaltyReason: "PRIVATE-REASON struck after the halt",
  clockReason: "PRIVATE-CLOCK referee asked for time back",
  withdrawNote: "PRIVATE-WITHDRAW-NOTE knee",
  gearNote: "PRIVATE-GEAR gorget missing",
  ratingsId: "PRIVATE-RATINGS-99817",
};

describe("what leaves the hall", () => {
  beforeEach(async () => {
    await linkByFetching();
    // Plant everything private, then run a whole division and more.
    await db.person.update({ where: { id: "demo-fighter-3" }, data: { hemaRatingsId: SECRETS.ratingsId, noPhotos: true, ratingsConsent: false } });
    await setGear(db, "demo-fighter-5", OPEN, "needsFixing", SECRETS.gearNote);
    await setGear(db, "demo-fighter-5", OPEN, "passed");
    await setGear(db, "demo-fighter-6", OPEN, "needsFixing", SECRETS.gearNote);
    await send("demo-match-10", [
      entry("demo-match-10", "clock_start"),
      entry("demo-match-10", "penalty", { side: "red", typeId: "penalty", clockMs: 3_000, reason: SECRETS.penaltyReason }),
      entry("demo-match-10", "clock_stop", { clockMs: 9_000 }),
      entry("demo-match-10", "clock_set", { fromMs: 9_000, clockMs: 7_000, reason: SECRETS.clockReason }),
      entry("demo-match-10", "hold_start", { clockMs: 7_000 }),
      entry("demo-match-10", "result", { clockMs: 7_000, ending: "couldNotContinue", side: "blue", winner: "red", note: SECRETS.injuryNote }),
    ]);
    await setGear(db, "demo-fighter-6", OPEN, "passed");
    await acceptDraw(db, OPEN, { poolCount: 2, drawNumber: 2024 });
    await makePoolMatches(db, OPEN);
    const members = (await view(db, OPEN)).pools[1].members.map((member) => member.id);
    await withdrawFromDivision(db, OPEN, { personId: members[3], reason: "injury", note: SECRETS.withdrawNote, pools: "forfeit" });
    for (const match of await stageMatches(db, OPEN, "pool")) if (match.status === "queued") await playMatch(db, match.id, { red: 3, doubles: 1 });
    await drawLots(db, OPEN).catch(() => undefined);
    const seeds = (await view(db, OPEN)).advance?.expect ?? [];
    await confirmAdvancement(db, OPEN, { ringNumber: 2, expect: seeds });
    for (let turn = 0; turn < 6; turn++) {
      const open = [...(await stageMatches(db, OPEN, "bracket")), ...(await stageMatches(db, OPEN, "bronze"))].filter((match) => match.status === "queued");
      if (open.length === 0) break;
      for (const match of open) await playMatch(db, match.id, { blue: 2 });
    }
    await markDivisionFinal(db, OPEN, true);
    // A match under way, so live scores are in it too.
    const waiting = await db.match.findFirstOrThrow({ where: { status: "queued", eventId: OPEN } }).catch(() => null);
    if (waiting) await send(waiting.id, [entry(waiting.id, "clock_start")]);
  });

  it("has no private note, reason, gear check, HEMA Ratings id, or name of a website entrant in anything sent", async () => {
    const report = await round();
    expect(report.rejected).toBe(0);
    const wire = fake.site.received.join("\n");
    for (const secret of Object.values(SECRETS)) expect(wire).not.toContain(secret);
    expect(wire).not.toContain("PRIVATE");
    for (const field of ["hemaRatingsId", "ratingsConsent", "noPhotos", "withdrawReason", "withdrawNote", "gearStatus", "gearNote", "endNote", "checkedInAt", "eventCode"]) {
      expect(wire, field).not.toContain(`"${field}"`);
    }
    // Website entrants are never named: the website names them itself.
    for (const name of ["Aldous Venn", "Marit Solberg", "Ada Example"]) expect(wire).not.toContain(name);
    // The withdrawn person shows as withdrawn, and the match stopped for an
    // injury says only that.
    expect(stored("placing").some((item) => item.data?.note === "Withdrawn")).toBe(true);
    expect(held("match", "demo-match-10")?.data?.note).toBe("A fighter could not continue");
  });

  it("uses only the allowed field names for every kind, and every object fits the agreement's shapes and the example's", async () => {
    await round();
    const example = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, "../../../docs/website-link/scoring-link-example.json"), "utf8")) as { objects: { kind: string; data: Record<string, unknown> }[] };
    const objects = await buildObjects(db, now);
    const kinds = new Set(objects.map((item) => item.kind));
    expect([...kinds].sort()).toEqual(["bracket", "desk_entrant", "division_schedule", "division_state", "match", "placing", "pool", "ring", "tournament_state"]);
    for (const object of objects) {
      const fields = fieldsOf(object.data);
      for (const [at, names] of fields) {
        const allowed = ALLOWED[object.kind][at];
        expect(allowed, `${object.kind} ${at}`).toBeDefined();
        if (allowed.includes("*")) continue;
        for (const name of names) expect(allowed, `${object.kind} has a "${at ? `${at}.` : ""}${name}" field`).toContain(name);
      }
      expect(checkData(object.kind, object.data).problems, `${object.kind} ${object.id}`).toEqual([]);
      // Fields the example has carry the same kind of value.
      const sample = example.objects.find((item) => item.kind === object.kind);
      for (const [key, value] of Object.entries(object.data)) {
        if (!sample || !(key in sample.data) || value === null || sample.data[key] === null) continue;
        expect(Array.isArray(value), `${object.kind}.${key}`).toBe(Array.isArray(sample.data[key]));
        expect(typeof value, `${object.kind}.${key}`).toBe(typeof sample.data[key]);
      }
    }
    // Everything the website holds was accepted under the same checks.
    expect(stored().every((item: Stored) => item.deleted || checkData(item.kind, item.data).problems.length === 0)).toBe(true);
  });

  it("never lets the access code out: not in a log, the desk, an error, the results file, or anything sent but the header", async () => {
    const logged: string[] = [];
    for (const method of ["log", "info", "warn", "error"] as const) {
      vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
        logged.push(args.map(String).join(" "));
      });
    }
    await round();
    fake.site.offline = true;
    await round({ force: true });
    fake.site.offline = false;
    fake.site.code = "hsl_another";
    await round({ force: true });
    await testLink(db);
    await previewEntrants(db, { again: true, choices: {} }).catch((problem: Error) => logged.push(problem.message));

    const desk = JSON.stringify(await loadDeskData(db, "desk"));
    const status = JSON.stringify(await loadLinkStatus(db));
    const csv = (await divisionResultsCsv(db, OPEN)).text;
    const publicPicture = JSON.stringify(await loadPublicState(db, now));
    const link = await db.websiteLink.findUniqueOrThrow({ where: { id: "main" } });
    for (const [where, text] of Object.entries({ logged: logged.join("\n"), desk, status, csv, publicPicture, lastError: link.lastError ?? "", stopped: link.stoppedReason ?? "", wire: fake.site.received.join("\n") })) {
      expect(text, where).not.toContain(FAKE_CODE);
    }
    // The code is there, where it is needed: in the data file.
    expect(link.accessCode).toBe(FAKE_CODE);
  });
});

describe("objects built with nothing linked", () => {
  it("are none, so an event that never links sends nothing", async () => {
    const objects: BuiltObject[] = await buildObjects(db, now);
    expect(objects).toEqual([]);
  });
});

describe("the desk's address for the link", () => {
  const call = async (body?: object, signedIn = true) => {
    const staff = await db.staff.findFirstOrThrow();
    const headers: Record<string, string> = { Host: "localhost:3400", Origin: "http://localhost:3400" };
    if (signedIn) headers.Cookie = organiserCookie(staff.id).split(";")[0];
    if (body) headers["Content-Type"] = "application/json";
    const request = new Request("http://localhost:3400/api/desk/website-link", { method: body ? "POST" : "GET", headers, body: body ? JSON.stringify(body) : undefined });
    const response = body ? await POST(request) : await GET(request);
    return { status: response.status, text: await response.text() };
  };

  it("needs the organiser sign-in", async () => {
    expect((await call(undefined, false)).status).toBe(401);
    expect((await call({ action: "test" }, false)).status).toBe(401);
  });

  it("takes the code in and never gives it back, and tests and sends from the desk", async () => {
    const saved = await call({ action: "saveSettings", baseUrl: address, accessCode: FAKE_CODE, enabled: true, sendSeconds: 30 });
    expect(saved.status).toBe(200);
    expect(saved.text).not.toContain(FAKE_CODE);
    expect(JSON.parse(saved.text).status).toMatchObject({ hasCode: true, enabled: true, sendSeconds: 30 });
    const read = await call();
    expect(read.text).not.toContain(FAKE_CODE);
    expect(JSON.parse((await call({ action: "test" })).text).message).toMatch(/^Connected to Example Autumn Open/);
    const preview = JSON.parse((await call({ action: "previewEntrants", again: true })).text);
    expect(preview.preview.plan.divisions).toHaveLength(2);
    const saving = JSON.parse((await call({ action: "saveEntrants", fingerprint: preview.preview.fingerprint })).text);
    expect(saving.message).toMatch(/^Saved from the website/);
    const sent = JSON.parse((await call({ action: "sendNow" })).text);
    expect(sent.message).toMatch(/^Sent. The website took \d+ changes/);
    expect(JSON.parse((await call({ action: "sendNow" })).text).message).toBe("Nothing new to send: the website has everything.");
    const refused = await call({ action: "saveSettings", baseUrl: "not an address", accessCode: FAKE_CODE });
    expect(refused.status).toBe(400);
    expect(refused.text).not.toContain(FAKE_CODE);
  });
});

describe("the desk's note that the website's list changed", () => {
  it("shows for a new entrant, not for check-in marks", async () => {
    await linkByFetching();
    expect((await loadLinkStatus(db)).entrantsChanged).toBe(false);
    const ada = await db.person.findFirstOrThrow({ where: { websiteEntrantId: "fake-ent-ada" } });
    await setCheckedIn(db, ada.id, true);
    await round({ advance: 61_000 });
    await round({ advance: 61_000 });
    expect((await loadLinkStatus(db)).entrantsChanged).toBe(false);
    fake.site.entrants[WEB_LONG].push({ entrantId: "fake-ent-late", displayName: "Lou Late", club: "", status: "confirmed", checkedIn: false, hemaRatingsId: null, ratingsConsent: "granted", noPhotos: false });
    await round({ advance: 61_000 });
    expect((await loadLinkStatus(db)).entrantsChanged).toBe(true);
  });
});
