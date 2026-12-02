// The event report for the developers. Mostly about what it must never
// contain: the organiser chooses to send it, from their own browser, to a
// public place, so nothing in it may name a person, a club, the event, a
// screen or a network, or say when the event was.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { GET, POST } from "@/app/api/desk/report/route";
import { GITHUB_URL_MAX, githubReportUrl, minutesSpread, namesInComment, reportFile, reportText, type EventReport } from "@/lib/event-report";
import { DEFAULT_RULESET } from "@/lib/scoring/bundled";
import { runToTheEnd } from "@/test/division-helpers";
import { freshDb, freshThreeRings } from "@/test/helpers";
import { organiserCookie } from "./auth";
import { closeDb, type Db } from "./db";
import { changeGuideStep, loadDeskData, setDivisionRuleSet } from "./desk";
import { addDay } from "./days";
import { markDivisionFinal } from "./divisions";
import { loadEventReport } from "./event-report";
import { receiveEntries } from "./receive";
import { forgetStations, noteStation } from "./updates";
import { addressPattern, errorKind, forgetUsage, noteServerError, noteUsage } from "./usage-counts";
import { withdrawFromDivision } from "./withdrawals";

let db: Db;
let counter = 0;
const NOW = Date.UTC(2026, 10, 21, 10, 0, 0);

const entry = (matchId: string, kind: string, ageMs: number, extra: object = {}) => ({
  id: `report-entry-${String(++counter).padStart(5, "0")}`,
  matchId,
  kind,
  clockMs: 0,
  // The screen says how long ago each entry was made.
  createdAt: 9_000_000 - ageMs,
  ...extra,
});
const send = (ringNumber: number, entries: object[]) => receiveEntries(db, { ringNumber, deviceId: null, sentAt: 9_000_000, entries, now: NOW });

// Everything private, planted below. None of it may come out.
const SECRETS = {
  event: "SECRET-EVENT Thornfield Spring Gathering",
  code: "QZX913",
  organiser: "secret-organiser-hilde",
  person: "SECRET-PERSON",
  club: "SECRET-CLUB",
  division: "SECRET-DIVISION",
  ruleSet: "SECRET-RULES of the Quillon Hall",
  ruleSetCopy: "SECRET-COPY of a bundled rule set",
  device: "SECRET-SCREEN by the bleachers",
  userAgent: "SECRET-AGENT-STRING",
  station: "secret-station-ring7",
  stationAddress: "192.168.77.66",
  deviceAddress: "10.20.30.40",
  penalty: "SECRET-PENALTY-REASON struck after halt",
  endNote: "SECRET-END-NOTE left wrist",
  withdrawNote: "SECRET-WITHDRAW-NOTE family matter",
  gearNote: "SECRET-GEAR-NOTE mask mesh torn",
  clock: "SECRET-CLOCK-REASON time back",
  ratings: "SECRET-RATINGS-77123",
  dayLabel: "SECRET-DAY Founders Saturday",
  zone: "Pacific/Chatham",
  websiteUrl: "https://secret-club-site.example/api/scoring/v1",
  websiteCode: "SECRET-ACCESS-CODE-991",
  websiteName: "SECRET-WEBSITE-NAME",
  logo: "SECRET-LOGO-FILE.png",
  look: "SECRET-LOOK house colours",
  corner: "SECRET-CORNER-GOLD",
  error: "SECRET-ERROR-MESSAGE about Aldous",
  errorPath: "secret-path-ckq81",
};

async function plantSecrets(): Promise<void> {
  await db.tournament.update({
    where: { id: "main" },
    data: { name: SECRETS.event, eventCode: SECRETS.code, timeZone: SECRETS.zone, redName: SECRETS.corner },
  });
  await db.staff.updateMany({ data: { name: SECRETS.organiser } });
  const people = await db.person.findMany({ orderBy: { id: "asc" } });
  for (const [index, person] of people.entries()) {
    await db.person.update({ where: { id: person.id }, data: { name: `${SECRETS.person}-${index} Quillfeather`, club: `${SECRETS.club}-${index} Guild`, hemaRatingsId: SECRETS.ratings } });
  }
  const events = await db.event.findMany({ orderBy: { createdAt: "asc" } });
  for (const [index, event] of events.entries()) await db.event.update({ where: { id: event.id }, data: { name: `${SECRETS.division}-${index}` } });
  await db.entry.updateMany({ data: { gearNote: SECRETS.gearNote } });

  // A custom rule set, and an imported copy of a bundled one under its key.
  const config = JSON.stringify({ ...DEFAULT_RULESET, id: "secret-house-rules", name: SECRETS.ruleSet });
  const custom = await db.ruleSet.create({ data: { key: "secret-house-rules", version: 1, name: SECRETS.ruleSet, formatVersion: 4, config, builtIn: false } });
  await setDivisionRuleSet(db, "demo-division-2", custom.id);
  await db.ruleSet.create({
    data: { key: DEFAULT_RULESET.id, version: 99, name: SECRETS.ruleSetCopy, formatVersion: 4, config: JSON.stringify({ ...DEFAULT_RULESET, version: 99, name: SECRETS.ruleSetCopy }), builtIn: false },
  });

  // Screens, a ring station, the website link, a logo and a saved look.
  const tournament = await db.tournament.findUniqueOrThrow({ where: { id: "main" } });
  await db.device.create({
    data: {
      label: SECRETS.device,
      userAgent: `Mozilla/5.0 (X11; Linux x86_64) Chrome/130.0 ${SECRETS.userAgent} ${SECRETS.deviceAddress}`,
      role: "ring",
      ringNumber: 1,
      codeEpoch: tournament.codeEpoch,
    },
  });
  await db.device.create({ data: { label: `${SECRETS.device} 2`, userAgent: "Mozilla/5.0 (Windows NT 10.0) Firefox/140.0", role: "overview", codeEpoch: tournament.codeEpoch } });
  forgetStations();
  noteStation({ name: SECRETS.station, version: "0.3.0", address: SECRETS.stationAddress });
  await db.websiteLink.create({ data: { baseUrl: SECRETS.websiteUrl, accessCode: SECRETS.websiteCode, enabled: true, websiteName: SECRETS.websiteName } });
  await db.logo.create({ data: { id: "a".repeat(64), mime: "image/png", data: Buffer.from([1, 2, 3]), fileName: SECRETS.logo } });
  await db.look.create({ data: { name: SECRETS.look, redName: "Gold", redColour: "#ffcc00", blueName: "Black", blueColour: "#111111" } });
  await addDay(db, { label: SECRETS.dayLabel });

  // Ring 1: a match with a penalty reason, a clock reason and a private
  // note, timed: started 4 minutes before it was confirmed. One entry
  // waited 90 seconds on the screen.
  await send(1, [
    entry("demo-match-1", "clock_start", 240_000),
    entry("demo-match-1", "hit", 200_000, { side: "red", categoryId: "high", clockMs: 5_000 }),
    entry("demo-match-1", "penalty", 180_000, { side: "blue", typeId: "penalty", clockMs: 8_000, reason: SECRETS.penalty }),
    entry("demo-match-1", "clock_stop", 120_000, { clockMs: 20_000 }),
    entry("demo-match-1", "clock_set", 110_000, { fromMs: 20_000, clockMs: 15_000, reason: SECRETS.clock }),
    entry("demo-match-1", "hit", 90_000, { side: "red", categoryId: "low", clockMs: 15_000 }),
    entry("demo-match-1", "result", 0, { clockMs: 15_000, ending: "couldNotContinue", side: "blue", winner: "red", note: SECRETS.endNote }),
  ]);
  // An undo on ring 3, in a match then confirmed as a draw.
  const hit = entry("demo-match-9", "hit", 30_000, { side: "red", categoryId: "high", clockMs: 2_000 });
  await send(3, [
    entry("demo-match-9", "clock_start", 60_000),
    hit,
    entry("demo-match-9", "undo", 20_000, { undoesId: hit.id, clockMs: 2_000 }),
    entry("demo-match-9", "clock_stop", 10_000, { clockMs: 2_000 }),
    entry("demo-match-9", "result", 0, { clockMs: 2_000 }),
  ]);

  // A whole division to the end, a withdrawal with a private note, and
  // guide ticks and skips, one of them on a division's own step.
  await runToTheEnd(db, "demo-division", { bracketRing: 3 });
  await markDivisionFinal(db, "demo-division", true);
  await withdrawFromDivision(db, "demo-division-2", { personId: "demo-fighter-9", reason: "other", note: SECRETS.withdrawNote });
  await changeGuideStep(db, "website", "skip");
  await changeGuideStep(db, "rings", "tick");
  await changeGuideStep(db, "demo-division-2:draw", "skip");

  // A server error whose message and address carry private words.
  noteServerError("POST", `/api/rings/3/${SECRETS.errorPath}`, new Error(SECRETS.error));
  noteUsage("helpOpens");
}

beforeEach(async () => {
  db = await freshThreeRings();
  forgetUsage();
});

afterAll(async () => {
  forgetStations();
  await closeDb();
});

// Everything that could leave the hall: the report itself, its words, the
// downloaded file and the GitHub address (read back as text).
function everythingSent(report: EventReport): string {
  const link = githubReportUrl(report, "");
  return [JSON.stringify(report), reportText(report), reportFile(report, "").text, decodeURIComponent(link.url)].join("\n");
}

function keysOf(value: unknown, keys = new Set<string>()): Set<string> {
  if (Array.isArray(value)) value.forEach((inner) => keysOf(inner, keys));
  else if (value && typeof value === "object") {
    for (const [key, inner] of Object.entries(value)) {
      keys.add(key);
      keysOf(inner, keys);
    }
  }
  return keys;
}

describe("what the report must never contain", () => {
  beforeEach(plantSecrets);

  it("has the private things really in the data file, where the organiser can read them", async () => {
    // If this fails, the tests below prove nothing.
    const desk = JSON.stringify(await loadDeskData(db, SECRETS.organiser));
    expect(desk).toContain(SECRETS.event);
    expect(desk).toContain(SECRETS.person);
    expect(desk).toContain(SECRETS.code);
    expect(JSON.stringify(await db.exchange.findMany())).toContain(SECRETS.clock);
    expect((await db.match.findUniqueOrThrow({ where: { id: "demo-match-1" } })).endNote).toBe(SECRETS.endNote);
  });

  it("names no person, club, event, division, screen, network or rule set of the organiser's own", async () => {
    const report = await loadEventReport(db, NOW);
    const sent = everythingSent(report);
    for (const secret of Object.values(SECRETS)) expect(sent.toLowerCase(), secret).not.toContain(secret.toLowerCase());
    expect(sent.toLowerCase()).not.toContain("secret");
    // No division's id, no network address, no date and no time of day.
    expect(sent).not.toContain("demo-division");
    expect(sent).not.toContain("demo-fighter");
    expect(sent).not.toMatch(/\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/);
    expect(sent).not.toMatch(/\d{4}-\d{2}-\d{2}/);
    expect(sent).not.toMatch(/\b(January|February|March|April|May|June|July|August|September|October|November|December|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\b/i);
    expect(sent).not.toMatch(/\b\d{1,2}:\d{2}\b/);
    const days = await db.eventDay.findMany();
    for (const day of days) expect(sent).not.toContain(day.date);
  });

  it("says what it is for: the custom rule set as custom, the bundled one by its name", async () => {
    const report = await loadEventReport(db, NOW);
    // In the order they were added: the empty division a new event starts
    // with, the open division, then the women's division on the custom rules.
    const bundled = `${DEFAULT_RULESET.name}, version ${DEFAULT_RULESET.version}`;
    expect(report.divisions.map((division) => division.ruleSet)).toEqual([bundled, bundled, "custom"]);
    expect(report.screens).toMatchObject({ scorekeepers: 1, overviews: 1, ringStations: [{ version: "0.3.0", count: 1 }] });
    expect(report.screens.browsers).toEqual([
      { kind: "Chrome on Linux", count: 1 },
      { kind: "Firefox on Windows", count: 1 },
    ]);
    expect(report.errors).toEqual([{ where: "POST /api/rings/n/n", kind: "Error", count: 1 }]);
    expect(report.confusion).toMatchObject({ undos: 1, clockCorrections: 1, withdrawals: 1, guideSkipped: ["website"], guideTicked: ["rings"], helpOpens: 1 });
    expect(report.event).toMatchObject({ days: 2, rings: 3, divisions: 3, websiteLink: true, madeUpData: true });
    expect(report.happenings).toMatchObject({ penalties: 1, medicalHolds: 0 });
    expect(report.endings).toContainEqual({ ending: "couldNotContinue", count: 1 });
    // The open division ran from the draw to the final.
    expect(report.divisions[1]).toMatchObject({ number: 2, day: 1, format: "poolsThenElimination", bracket: "single", pools: 2, final: true });
    expect(report.divisions[1].poolSizes.reduce((sum, size) => sum + size, 0)).toBe(report.divisions[1].people);
    expect(report.divisions[2]).toMatchObject({ number: 3, withdrawn: 1 });
    // The two timed matches took 4 minutes and 1 minute (the scripted
    // division's matches all take no time at all).
    expect(report.timing.matchMinutes).toMatchObject({ matches: 2, median: 2.5, shortest: 1, longest: 4 });
    expect(report.connection.entriesWaited).toBeGreaterThanOrEqual(1);
  });

  it("holds only the fields on this list", async () => {
    const keys = keysOf(await loadEventReport(db, NOW));
    // The whole list, so that a new field has to be added here on purpose.
    expect([...keys].sort()).toEqual(
      [
        "format",
        "version",
        // How the server runs, its size, and how its storage does.
        "server",
        "runsOn",
        "system",
        "processors",
        "memoryGb",
        "appMemoryMb",
        "upHours",
        "storage",
        "now",
        "writeMs",
        "checks",
        "slowChecks",
        "worstWriteMs",
        "worstPauseMs",
        // Screens by kind, never by name.
        "screens",
        "scorekeepers",
        "overviews",
        "notChosen",
        "browsers",
        "kind",
        "count",
        "ringStations",
        // The event's shape.
        "event",
        "days",
        "rings",
        "divisions",
        "people",
        "matchesFinished",
        "matchesByHand",
        "madeUpData",
        "restMinutes",
        "gearEachDay",
        "websiteLink",
        // Each division, by number.
        "number",
        "day",
        "bracket",
        "bracketSize",
        "bronzeMatch",
        "ruleSet",
        "recordingLevel",
        "gearCheck",
        "withdrawn",
        "pools",
        "poolSizes",
        "matchMinutes",
        "matches",
        "median",
        "middleFrom",
        "middleTo",
        "shortest",
        "longest",
        "poolMinutes",
        "bracketMinutes",
        "finalPoolMinutes",
        "final",
        // Timing, as lengths of time.
        "timing",
        "firstToLastHours",
        "endings",
        "ending",
        "happenings",
        "penalties",
        "medicalHolds",
        "finalCalls",
        "gearChecksFailedAtRing",
        "connection",
        "entries",
        "entriesWaited",
        "longestWaitSeconds",
        "confusion",
        "undos",
        "reopened",
        "clockCorrections",
        "withdrawals",
        "guideSkipped",
        "guideTicked",
        "helpOpens",
        "wizardOpens",
        "wizardFinished",
        "errors",
        "where",
      ].sort(),
    );
  });
});

describe("the report's address", () => {
  const ask = async (signedIn: boolean, body?: object) => {
    const staff = await db.staff.findFirstOrThrow();
    const headers: Record<string, string> = { Host: "localhost:3400", Origin: "http://localhost:3400" };
    if (signedIn) headers.Cookie = organiserCookie(staff.id).split(";")[0];
    if (body) headers["Content-Type"] = "application/json";
    const request = new Request("http://localhost:3400/api/desk/report", { method: body ? "POST" : "GET", headers, body: body ? JSON.stringify(body) : undefined });
    const response = body ? await POST(request) : await GET(request);
    return { status: response.status, json: await response.json() };
  };

  it("needs the organiser sign-in", async () => {
    expect((await ask(false)).status).toBe(401);
    expect((await ask(false, { action: "noted" })).status).toBe(401);
  });

  it("gives the report, and notes when it was sent for the guide", async () => {
    const answer = await ask(true);
    expect(answer.status).toBe(200);
    expect(answer.json.report.event.divisions).toBe(3);
    expect(JSON.stringify(answer.json)).not.toContain("Test event");
    expect((await ask(true, { action: "noted" })).status).toBe(200);
    expect((await loadDeskData(db, "desk")).guide.reportAt).not.toBeNull();
  });

  it("refuses before the event is set up", async () => {
    db = await freshDb();
    const request = new Request("http://localhost:3400/api/desk/report");
    expect((await GET(request)).status).toBe(401);
  });
});

describe("the report in words and on GitHub", () => {
  it("works out the spread of match lengths", () => {
    expect(minutesSpread([])).toBeNull();
    expect(minutesSpread([60_000, 120_000, 180_000, 240_000, 300_000])).toEqual({ matches: 5, median: 3, middleFrom: 2, middleTo: 4, shortest: 1, longest: 5 });
  });

  it("puts the whole report in the GitHub address when it fits, and a summary when it does not", async () => {
    const report = await loadEventReport(db, NOW);
    const whole = githubReportUrl(report, "It went well.");
    expect(whole.full).toBe(true);
    expect(whole.url.startsWith("https://github.com/MaceWindu42/hema-openring/issues/new?template=event-report.yml&")).toBe(true);
    expect(decodeURIComponent(whole.url)).toContain("It went well.");
    expect(decodeURIComponent(whole.url)).toContain("### Software and server");
    // Many divisions make the report too long for the address.
    const big: EventReport = { ...report, divisions: Array.from({ length: 60 }, (_, index) => ({ ...report.divisions[0], number: index + 1 })) };
    const short = githubReportUrl(big, "It went well.");
    expect(short.full).toBe(false);
    expect(short.url.length).toBeLessThanOrEqual(GITHUB_URL_MAX);
    expect(decodeURIComponent(short.url)).toContain("drag that file into this box");
    // Very long comments are cut to fit.
    const long = githubReportUrl(big, "word ".repeat(3000));
    expect(long.url.length).toBeLessThanOrEqual(GITHUB_URL_MAX);
    expect(decodeURIComponent(long.url)).toContain("cut short here");
    // The file has the whole report, the comments and the machine copy.
    const file = reportFile(big, "It went well.");
    expect(file.name).toMatch(/^openring-event-report-[0-9.]+\.txt$/);
    expect(file.text).toContain("Division 60");
    expect(file.text).toContain("It went well.");
    expect(JSON.parse(file.text.split("```json\n")[1].split("\n```")[0])).toEqual(big);
  });

  it("warns about names in the comments", () => {
    const people = ["Aldous Venn", "Marit Solberg", "Al Bo"];
    const whole = ["Ironwood Fencing Guild", "Spring Open"];
    expect(namesInComment("Aldous was brilliant in the final", people, whole)).toEqual(["Aldous Venn"]);
    expect(namesInComment("Thanks to everyone at ironwood fencing guild!", people, whole)).toEqual(["Ironwood Fencing Guild"]);
    expect(namesInComment("The fencing was great, also the open pools", people, whole)).toEqual([]);
    expect(namesInComment("Also the bo staff", people, whole)).toEqual([]);
  });

  it("keeps a server error as the kind of address and the kind of error only", () => {
    expect(addressPattern("/api/rings/12/exchanges")).toBe("/api/rings/n/exchanges");
    expect(addressPattern("/api/desk/divisions/ckq81abc/results")).toBe("/api/desk/divisions/n/results");
    expect(errorKind(new TypeError("Aldous Venn"))).toBe("TypeError");
    expect(errorKind(Object.assign(new Error("Unique constraint failed on Marit"), { code: "P2002" }))).toBe("P2002");
    expect(errorKind(Object.assign(new Error("x"), { code: "Marit Solberg" }))).toBe("Error");
  });
});
