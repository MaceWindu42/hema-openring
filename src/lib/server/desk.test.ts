// Tests of the organiser's side against a real (temporary) data file: first
// start, setup, the made-up tournament, the people import, rule set files
// and sign-in tokens.
import fs from "node:fs";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { BUNDLED_RULESETS, DEFAULT_RULESET } from "@/lib/scoring/bundled";
import { freshDb, freshEvent, freshThreeRings } from "@/test/helpers";
import { deviceFromToken, organiserCookie, organiserFromToken } from "./auth";
import { closeDb, getDb, type Db } from "./db";
import { clearDemo, loadDemo } from "./demo";
import { addDivision, addMatch, exportRuleSet, importRuleSet, loadDeskData, setDivisionRuleSet, setUpTournament, updateSettings } from "./desk";
import { hashPassword, verifyPassword } from "./password";
import { dbFile, secretFile } from "./paths";
import { addPerson, applyImport, exportCsv, previewImport, templateCsv } from "./people";
import { receiveEntries } from "./receive";
import { signToken, verifyToken } from "./tokens";

let db: Db;

afterAll(async () => {
  await closeDb();
});

describe("first start", () => {
  beforeEach(async () => {
    db = await freshDb();
  });

  it("creates the data file and the bundled rule set with no manual steps", async () => {
    expect(fs.existsSync(dbFile())).toBe(true);
    const rules = await db.ruleSet.findMany({ orderBy: { key: "desc" } });
    expect(rules).toHaveLength(BUNDLED_RULESETS.length);
    expect(rules[0]).toMatchObject({ key: DEFAULT_RULESET.id, version: DEFAULT_RULESET.version, builtIn: true });
    expect(rules[1]).toMatchObject({ key: "fixed-afterblow-longsword", version: 3, builtIn: true });
    expect(await db.tournament.count()).toBe(0);
  });

  it("opens the same data file again without changing it", async () => {
    await closeDb();
    const again = await getDb();
    expect(await again.ruleSet.count()).toBe(BUNDLED_RULESETS.length);
  });

  it("makes a signing secret on first use and keeps using it", () => {
    const cookie = organiserCookie("someone");
    expect(fs.existsSync(secretFile())).toBe(true);
    expect(fs.readFileSync(secretFile(), "utf8").trim()).toMatch(/^[0-9a-f]{64}$/);
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Lax/);
  });

  it("sets the event up once only, and stores the password as a hash", async () => {
    const input = { eventName: "Test event", organiserName: "desk", password: "correct horse battery", eventCode: " ring 42 " };
    await setUpTournament(db, input);
    const tournament = await db.tournament.findUniqueOrThrow({ where: { id: "main" } });
    expect(tournament).toMatchObject({ name: "Test event", eventCode: "RING42", ringCount: 1 });
    const staff = await db.staff.findFirstOrThrow();
    expect(staff.passwordHash).not.toContain("correct horse");
    expect(await verifyPassword("correct horse battery", staff.passwordHash)).toBe(true);
    expect(await verifyPassword("wrong", staff.passwordHash)).toBe(false);
    await expect(setUpTournament(db, input)).rejects.toThrow(/already been set up/);
  });

  it("refuses an event code that is too short or has odd characters", async () => {
    const base = { eventName: "Test event", organiserName: "desk", password: "correct horse battery" };
    await expect(setUpTournament(db, { ...base, eventCode: "ab" })).rejects.toThrow(/4 to 12 letters or numbers/);
    await expect(setUpTournament(db, { ...base, eventCode: "ring-42!" })).rejects.toThrow(/4 to 12 letters or numbers/);
  });
});

describe("passwords and sign-in tokens", () => {
  it("hashes the same password differently each time", async () => {
    const [one, two] = await Promise.all([hashPassword("swordfish-1"), hashPassword("swordfish-1")]);
    expect(one).not.toBe(two);
    expect(await verifyPassword("swordfish-1", one)).toBe(true);
    expect(await verifyPassword("swordfish-1", "not a hash")).toBe(false);
  });

  it("accepts a token it signed and refuses a changed, expired or foreign one", () => {
    const secret = Buffer.from("a".repeat(64), "hex");
    const token = signToken({ t: "org", id: "abc", exp: 2_000 }, secret);
    expect(verifyToken(token, secret, 1_000)).toEqual({ t: "org", id: "abc", exp: 2_000 });
    expect(verifyToken(token, secret, 3_000)).toBeNull();
    expect(verifyToken(token, Buffer.from("b".repeat(64), "hex"), 1_000)).toBeNull();
    const [body, signature] = token.split(".");
    const forged = Buffer.from(JSON.stringify({ t: "org", id: "someone-else", exp: 2_000 })).toString("base64url");
    expect(verifyToken(`${forged}.${signature}`, secret, 1_000)).toBeNull();
    expect(verifyToken(`${body}.`, secret, 1_000)).toBeNull();
    expect(verifyToken("nonsense", secret, 1_000)).toBeNull();
    expect(verifyToken(null, secret, 1_000)).toBeNull();
  });

  it("does not let an organiser token pass as a device, or the other way round", async () => {
    db = await freshEvent();
    const staff = await db.staff.findFirstOrThrow();
    const cookie = organiserCookie(staff.id).split(";")[0].split("=")[1];
    expect(await organiserFromToken(decodeURIComponent(cookie))).toMatchObject({ name: "desk" });
    expect(await deviceFromToken(decodeURIComponent(cookie))).toBeNull();
  });
});

describe("the made-up tournament", () => {
  beforeEach(async () => {
    db = await freshThreeRings();
  });

  const counts = async () => ({
    people: await db.person.count(),
    events: await db.event.count(),
    matches: await db.match.count(),
    entries: await db.entry.count(),
  });

  it("adds twelve invented people in two divisions and spreads eleven matches over three rings", async () => {
    // Three of the twelve are entered in both divisions.
    expect(await counts()).toEqual({ people: 12, events: 3, matches: 11, entries: 15 });
    const desk = await loadDeskData(db, "desk");
    expect(desk.demoLoaded).toBe(true);
    expect(desk.tournament.ringCount).toBe(3);
    expect(desk.rings.map((ring) => ring.matches.length)).toEqual([4, 4, 3]);
    expect(desk.rings[0].matches.map((match) => match.status)).toEqual(["next", "waiting", "waiting", "waiting"]);
    const both = desk.fighters.filter((fighter) => fighter.divisions.length === 2).map((fighter) => fighter.name);
    expect(both.sort()).toEqual(["Ines Carvalho", "Linnea Storm", "Marit Solberg"]);
  });

  it("keeps a larger number of rings when the event already has more than three", async () => {
    await updateSettings(db, { ringCount: 5 });
    await loadDemo(db);
    expect((await db.tournament.findUniqueOrThrow({ where: { id: "main" } })).ringCount).toBe(5);
  });

  it("adds nothing when it is loaded a second and a third time", async () => {
    const before = await counts();
    await loadDemo(db);
    await loadDemo(db);
    expect(await counts()).toEqual(before);
  });

  it("clears completely, including scores entered while trying it, and leaves real data alone", async () => {
    await addPerson(db, { name: "Real Person", club: "Real Club" });
    await receiveEntries(db, {
      ringNumber: 1,
      deviceId: null,
      sentAt: 0,
      entries: [{ id: "demo-entry-0001", matchId: "demo-match-1", kind: "no_exchange", clockMs: 0, createdAt: 0 }],
    });
    await clearDemo(db);
    expect(await counts()).toEqual({ people: 1, events: 1, matches: 0, entries: 0 });
    expect(await db.exchange.count()).toBe(0);
    expect((await loadDeskData(db, "desk")).demoLoaded).toBe(false);
    // And it can be loaded again afterwards.
    await loadDemo(db);
    expect(await db.match.count()).toBe(11);
  });
});

describe("importing people", () => {
  beforeEach(async () => {
    db = await freshEvent();
    await clearDemo(db);
    await addDivision(db, { name: "Open longsword", ruleSetId: (await db.ruleSet.findFirstOrThrow()).id });
  });

  const file = [
    "name,club,Open longsword,Sabre,hema_ratings_id,tier,ratings_consent,no_photos",
    "Aldous Venn,Ironwood Fencing Guild,x,x,4411,A,yes,",
    "Marit Solberg,Harbour Lane Historical Fencing,x,,,,no,yes",
  ].join("\n");

  it("writes nothing while only checking", async () => {
    const plan = await previewImport(db, file, ["Sabre"]);
    expect(plan.summary).toMatchObject({ people: 2, add: 2 });
    expect(await db.person.count()).toBe(0);
    expect(await db.event.count()).toBe(2);
  });

  it("saves people once, with one entry per division, and creates a division that was ticked", async () => {
    await applyImport(db, file, ["Sabre"]);
    const people = await db.person.findMany({ orderBy: { name: "asc" }, include: { entries: { include: { event: true } } } });
    expect(people.map((person) => person.name)).toEqual(["Aldous Venn", "Marit Solberg"]);
    expect(people[0]).toMatchObject({ hemaRatingsId: "4411", ratingsConsent: true, noPhotos: false });
    expect(people[1]).toMatchObject({ hemaRatingsId: null, ratingsConsent: false, noPhotos: true });
    expect(people[0].entries.map((entry) => [entry.event.name, entry.tier, entry.status]).sort()).toEqual([
      ["Open longsword", "A", "entered"],
      ["Sabre", "A", "entered"],
    ]);
    expect(await db.event.findFirst({ where: { name: "Sabre" } })).not.toBeNull();
  });

  it("is safe to repeat: the same file again adds and changes nothing", async () => {
    await applyImport(db, file, ["Sabre"]);
    const again = await applyImport(db, file, []);
    expect(again.summary).toMatchObject({ add: 0, change: 0, same: 2 });
    expect(await db.person.count()).toBe(2);
    expect(await db.entry.count()).toBe(3);
  });

  it("updates a person from a corrected file instead of adding them again", async () => {
    await applyImport(db, file, ["Sabre"]);
    const corrected = [
      "name,club,Open longsword,Sabre,hema_ratings_id,tier,ratings_consent,no_photos",
      '"venn, aldous",ironwood fencing guild,,x,5000,B,,',
    ].join("\n");
    const plan = await applyImport(db, corrected, []);
    expect(plan.summary).toMatchObject({ add: 0, change: 1 });
    expect(await db.person.count()).toBe(2);
    const venn = await db.person.findFirstOrThrow({ where: { name: "Aldous Venn" }, include: { entries: { include: { event: true } } } });
    expect(venn.hemaRatingsId).toBe("5000");
    expect(venn.ratingsConsent).toBe(true);
    expect(venn.entries.map((entry) => [entry.event.name, entry.tier, entry.status]).sort()).toEqual([
      ["Open longsword", "A", "withdrawn"],
      ["Sabre", "B", "entered"],
    ]);
  });

  it("exports the list in the layout it imports, and the template has this tournament's divisions", async () => {
    await applyImport(db, file, ["Sabre"]);
    expect(await templateCsv(db)).toBe("name,club,Open,Open longsword,Sabre,hema_ratings_id,tier,ratings_consent,no_photos,checked_in\r\n");
    const exported = await exportCsv(db);
    const plan = await previewImport(db, exported, []);
    expect(plan.problems).toEqual([]);
    expect(plan.summary).toMatchObject({ people: 2, add: 0, change: 0, same: 2 });
  });

  it("counts only entered people in a division on the desk", async () => {
    await applyImport(db, file, ["Sabre"]);
    await applyImport(db, "name,club,Open longsword\nAldous Venn,Ironwood Fencing Guild,\n", []);
    const desk = await loadDeskData(db, "desk");
    expect(desk.divisions.find((division) => division.name === "Open longsword")?.fighters).toBe(1);
    const venn = desk.fighters.find((row) => row.name === "Aldous Venn");
    expect(venn).toMatchObject({ divisions: ["Sabre"], withdrawn: ["Open longsword"] });
  });
});

describe("rule set files", () => {
  beforeEach(async () => {
    db = await freshEvent();
  });

  const changed = (version: number, lead: number) =>
    JSON.stringify({ ...DEFAULT_RULESET, version, end: { ...DEFAULT_RULESET.end, leadToWin: lead } });
  // The version the app ships with, and the one an organiser would save next.
  const SHIPPED = DEFAULT_RULESET.version;
  const NEXT = SHIPPED + 1;

  it("exports a rule set that imports again as already there", async () => {
    const row = await db.ruleSet.findFirstOrThrow({ where: { key: DEFAULT_RULESET.id } });
    const file = await exportRuleSet(db, row.id);
    expect(file.fileName).toBe(`priority-targets-longsword-v${SHIPPED}.ruleset.json`);
    expect(await importRuleSet(db, file.text)).toMatchObject({ alreadyThere: true });
    expect(await db.ruleSet.count()).toBe(BUNDLED_RULESETS.length);
  });

  it("adds a new version beside the old one", async () => {
    expect(await importRuleSet(db, changed(NEXT, 5))).toMatchObject({ version: NEXT, alreadyThere: false });
    expect(await db.ruleSet.count()).toBe(BUNDLED_RULESETS.length + 1);
  });

  it("refuses different settings under a version number that is already used", async () => {
    await expect(importRuleSet(db, changed(SHIPPED, 5))).rejects.toThrow(/Raise the version number/);
  });

  it("refuses a file with a contradiction, in plain words", async () => {
    const bad = JSON.stringify({ ...DEFAULT_RULESET, version: NEXT + 1, end: { ...DEFAULT_RULESET.end, pointsCap: 2 } });
    await expect(importRuleSet(db, bad)).rejects.toThrow(/points cap \(2\) is lower than the biggest single hit/);
    await expect(importRuleSet(db, "not json")).rejects.toThrow(/could not be read/);
  });

  it("changes the rules of matches that have not started, and never of ones that have", async () => {
    await importRuleSet(db, changed(NEXT, 5));
    const versionTwo = await db.ruleSet.findFirstOrThrow({ where: { version: NEXT } });
    const versionOne = await db.ruleSet.findFirstOrThrow({ where: { version: SHIPPED } });
    await receiveEntries(db, {
      ringNumber: 1,
      deviceId: null,
      sentAt: 0,
      entries: [{ id: "rules-entry-0001", matchId: "demo-match-1", kind: "clock_start", clockMs: 0, createdAt: 0 }],
    });
    await setDivisionRuleSet(db, "demo-division", versionTwo.id);
    expect((await db.match.findUniqueOrThrow({ where: { id: "demo-match-1" } })).ruleSetId).toBe(versionOne.id);
    expect((await db.match.findUniqueOrThrow({ where: { id: "demo-match-2" } })).ruleSetId).toBe(versionTwo.id);
  });
});

describe("rings and matches", () => {
  beforeEach(async () => {
    db = await freshEvent();
  });

  it("adds rings, and will not take away a ring that still has matches waiting", async () => {
    await updateSettings(db, { ringCount: 3 });
    expect(await db.ring.count()).toBe(3);
    await addMatch(db, { ringNumber: 3, eventId: "demo-division", redFighterId: "demo-fighter-1", blueFighterId: "demo-fighter-3" });
    await expect(updateSettings(db, { ringCount: 2 })).rejects.toThrow(/Ring 3 still has matches waiting/);
  });

  it("will not put a fighter against themselves", async () => {
    await expect(
      addMatch(db, { ringNumber: 1, eventId: "demo-division", redFighterId: "demo-fighter-1", blueFighterId: "demo-fighter-1" }),
    ).rejects.toThrow(/two different fighters/);
  });

  it("puts a new match at the end of its ring's list", async () => {
    await addMatch(db, { ringNumber: 1, eventId: "demo-division", redFighterId: "demo-fighter-1", blueFighterId: "demo-fighter-3" });
    const desk = await loadDeskData(db, "desk");
    expect(desk.rings[0].matches).toHaveLength(5);
    expect(desk.rings[0].matches[4]).toMatchObject({ red: "Aldous Venn", blue: "Tobias Achterberg", status: "waiting" });
  });
});
