// Version 1.1 of the website link against the made-up website
// (scripts/fake-website.mjs): the club's class times in, with "only if
// something changed"; a division's schedule and a waiting match's rough
// time out; a website on version 1.0 (no class times, the schedule
// refused) said once and left alone; and the pool matches kept clear of a
// class at the draw, with the Day planner's warning when a late day pushes
// a match into one.
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { FAKE_CODE, checkData, commitment, createFakeWebsite } from "../../../scripts/fake-website.mjs";
import { classClashText } from "@/lib/commitments";
import { clockAt } from "@/lib/event-days";
import { freshThreeRings } from "@/test/helpers";
import { clearOfClassesText, keepClearOfClasses } from "./class-times";
import { closeDb, type Db } from "./db";
import { acceptDraw, makePoolMatches } from "./divisions";
import { loadPlanner } from "./planner";
import { loadCommitments } from "./website-link/commitments";
import { previewEntrants, saveEntrants } from "./website-link/entrants";
import { sendRound } from "./website-link/sender";
import { loadLinkStatus, saveLinkSettings } from "./website-link/settings";

type Fake = ReturnType<typeof createFakeWebsite>;
type Stored = { kind: string; id: string; seq: number; deleted: boolean; divisionId: string | null; data: Record<string, unknown> | null };

let db: Db;
let fake: Fake;
let address: string;
let now: number;

const OPEN = "demo-division";
const WEB_LONG = "fake-div-longsword";
const MIN = 60_000;
const HOUR = 60 * MIN;

const stored = (kind?: string): Stored[] => [...(fake.site.objects.values() as Iterable<Stored>)].filter((item) => !kind || item.kind === kind);
const held = (kind: string, id: string): Stored | undefined => (fake.site.objects as Map<string, Stored>).get(`${kind}|${id}`);
const asked = (path: string) => fake.site.requests.filter((request) => request.path.endsWith(path));
const round = (options: { force?: boolean; advance?: number } = {}) => {
  now += options.advance ?? 20_000;
  return sendRound(db, { now, force: options.force });
};
const iso = (at: number) => new Date(at).toISOString();

async function linkByFetching() {
  const preview = await previewEntrants(db, { again: true, choices: {}, now: new Date(now) });
  return saveEntrants(db, { fingerprint: preview.fingerprint, choices: {} });
}

// Marit Solberg (linked by name to the made-up tournament's demo-fighter-2)
// teaches a class. The website's tournament runs around now, so the class
// is inside the window it reports.
function maritTeaches(from: number, to: number, extra: object = {}) {
  fake.site.tournament = { ...fake.site.tournament, startsAt: iso(now - HOUR), endsAt: iso(now + 8 * HOUR) };
  fake.site.commitments = [
    commitment("fake-ent-marit", "instructor", "class-1", "Longsword basics", iso(from), iso(to), { location: "Studio B", ...extra }),
    // Withdrawn, and not an entrant: never listed.
    commitment("fake-ent-gone", "instructor", "class-2", "Rapier", iso(from), iso(to)),
    commitment("fake-ent-nobody", "volunteer", "class-3", "Kids' sabre", iso(from), iso(to)),
  ];
}

beforeEach(async () => {
  db = await freshThreeRings();
  // No planned start, so the plan starts from now whatever the hour.
  await db.event.updateMany({ data: { startTime: "" } });
  fake = createFakeWebsite();
  address = await fake.listen(0);
  now = Date.now();
  await saveLinkSettings(db, { baseUrl: address, accessCode: FAKE_CODE, enabled: true });
});

afterEach(async () => {
  await fake.close();
});

afterAll(async () => {
  await closeDb();
});

describe("the club's class times in", () => {
  it("reads them with the entrants, lists them for the desk, and asks again only to see whether they changed", async () => {
    maritTeaches(now + 2 * HOUR, now + 3.5 * HOUR);
    await linkByFetching();
    const status = await loadLinkStatus(db);
    expect(status.classTimes).toMatchObject({ state: "read", classesRunning: false, unlinked: 0 });
    expect(status.classTimes.list).toEqual([
      { personId: "demo-fighter-2", name: "Marit Solberg", role: "instructor", sessionId: "class-1", title: "Longsword basics", start: now + 2 * HOUR, end: now + 3.5 * HOUR, location: "Studio B" },
    ]);

    // The background check a minute later: nothing changed, so 304.
    await round({ advance: 61_000 });
    expect(asked("/commitments").map((request) => request.status)).toEqual([200, 304]);

    // The club moves the class: read again, and used from then on.
    maritTeaches(now + 4 * HOUR, now + 5 * HOUR);
    await round({ advance: 61_000 });
    expect(asked("/commitments").at(-1)?.status).toBe(200);
    expect((await loadCommitments(db)).map((item) => item.start)).toEqual([now - 61_000 + 4 * HOUR]);
  });

  it("treats a website on version 1.0 as having no class times: said once, never asked again, nothing stopped", async () => {
    fake.site.version = "1.0";
    await linkByFetching();
    expect((await loadLinkStatus(db)).classTimes.state).toBe("missing");
    for (let turn = 0; turn < 3; turn++) await round({ advance: 61_000 });
    expect(asked("/commitments")).toHaveLength(1);
    const status = await loadLinkStatus(db);
    expect(status.stoppedReason).toBeNull();
    expect(status.lastError).toBeNull();
    expect(status.tone).toBe("good");
    expect(stored("match").length).toBeGreaterThan(0);
  });
});

describe("the schedule and rough times out", () => {
  beforeEach(async () => {
    await linkByFetching();
  });

  it("sends each linked division's schedule for its day, tentative before the draw and from the day's plan after, with minutes a match", async () => {
    // Before the draw, with nothing of the division on the rings.
    await db.match.deleteMany({ where: { eventId: OPEN } });
    const report = await round();
    expect(report.rejected).toBe(0);
    const schedules = stored("division_schedule");
    expect(schedules).toHaveLength(1);
    const first = schedules[0];
    expect(first.divisionId).toBe(WEB_LONG);
    expect(first.id).toMatch(new RegExp(`^schedule-${OPEN}-\\d{4}-\\d{2}-\\d{2}$`));
    expect(first.data).toMatchObject({ tentative: true, note: "Times are a guess and may change.", minutesPerMatch: 4, ringNames: ["Ring 1", "Ring 2", "Ring 3"], ringIds: ["ring-1", "ring-2", "ring-3"], sortOrder: 1 });
    expect((first.data?.parts as { kind: string }[]).map((part) => part.kind)).toEqual(["pools", "bracket"]);
    expect(checkData("division_schedule", first.data).problems).toEqual([]);

    // Unchanged a little later: not sent again.
    await round();
    expect(held("division_schedule", first.id)?.seq).toBe(first.seq);

    // The draw, on the day: the times come from the plan.
    await acceptDraw(db, OPEN, { poolCount: 2, drawNumber: 424242 });
    await makePoolMatches(db, OPEN);
    await round();
    const after = held("division_schedule", first.id);
    expect(after?.seq).toBe(first.seq + 1);
    expect(after?.data).toMatchObject({ tentative: false, note: "Times are from the pace on the day and may change." });
    const pools = (after?.data?.parts as { kind: string; estimatedStart: string }[])[0];
    expect(Date.parse(pools.estimatedStart)).toBeLessThanOrEqual(now);
    expect(Date.parse(pools.estimatedStart) % (5 * MIN)).toBe(0);
    await round();
    expect(held("division_schedule", first.id)?.seq).toBe(first.seq + 1);
  });

  it("gives a waiting match a rough time, but not the one on deck, and sends it again only when it moves by five minutes or more", async () => {
    await round();
    const next = held("match", "demo-match-1");
    const later = held("match", "demo-match-3");
    expect(next?.data?.estimatedAt).toBeUndefined();
    const first = Date.parse(later?.data?.estimatedAt as string);
    expect(first % (5 * MIN)).toBe(0);
    expect(first).toBeGreaterThan(now - 5 * MIN);

    // A few seconds on, the plan moves a little: nothing is sent.
    await round({ advance: 30_000 });
    expect(held("match", "demo-match-3")?.seq).toBe(later?.seq);

    // Half an hour on with nothing fought: every time moves.
    await round({ advance: 30 * MIN });
    const moved = held("match", "demo-match-3");
    expect(moved?.seq).toBe((later?.seq ?? 0) + 1);
    expect(Date.parse(moved?.data?.estimatedAt as string)).toBeGreaterThanOrEqual(first + 25 * MIN);
    expect(checkData("match", moved?.data).problems).toEqual([]);
  });

  it("notes once that a version 1.0 website does not take the schedule, stops sending it, and tries again when the link is set up again", async () => {
    fake.site.version = "1.0";
    const report = await round();
    expect(report.rejected).toBe(0);
    expect(stored("division_schedule")).toEqual([]);
    expect(await db.linkObject.count({ where: { kind: "division_schedule" } })).toBe(0);
    let status = await loadLinkStatus(db);
    expect(status.scheduleRefused).toBe(true);
    expect(status.refused).toEqual([]);
    expect(status.headline).toBe("On. The website has everything.");

    // Results go on; the schedule is never sent again.
    const sentBefore = fake.site.received.length;
    await round({ advance: 30 * MIN });
    expect(fake.site.received.slice(sentBefore).join("\n")).not.toContain("division_schedule");

    // The website is updated, and the organiser saves the link again.
    fake.site.version = "1.1";
    await saveLinkSettings(db, { baseUrl: address });
    status = await loadLinkStatus(db);
    expect(status.scheduleRefused).toBe(false);
    await round();
    expect(stored("division_schedule")).toHaveLength(1);
  });
});

describe("pool matches kept clear of a class", () => {
  it("moves a teacher's pool matches clear of their class at the draw, and warns on the day when a late ring pushes one into it", async () => {
    // A class an hour from now, ten minutes long: with the gap either side
    // Marit cannot fight from 45 to 85 minutes from now.
    maritTeaches(now + 60 * MIN, now + 70 * MIN);
    await linkByFetching();
    await acceptDraw(db, OPEN, { poolCount: 1, drawNumber: 7 });
    await makePoolMatches(db, OPEN);

    // In round order her matches would run into the class.
    const before = await loadPlanner(db, now);
    expect(before.classClashes.map((clash) => clash.name)).toEqual(["Marit Solberg"]);
    expect(before.classesToday).toHaveLength(1);

    const result = await keepClearOfClasses(db, OPEN, now);
    expect(result?.moved).toBeGreaterThan(0);
    expect(result?.stillClashing).toEqual([]);
    expect(clearOfClassesText(result)).toMatch(/^\d+ match(es were| was) moved down its ring's list to keep clear of a class someone in this division teaches or helps at\.$/);

    // The rings' own order now keeps her clear.
    const after = await loadPlanner(db, now);
    expect(after.classClashes).toEqual([]);
    const hers = after.rings.flatMap((ring) => ring.matches).filter((match) => match.red.id === "demo-fighter-2" || match.blue.id === "demo-fighter-2");
    for (const match of hers) expect(match.end! + 15 * MIN <= now + 60 * MIN || match.start! - 15 * MIN >= now + 70 * MIN, `${match.key} at ${(match.start! - now) / MIN}`).toBe(true);

    // Twenty minutes on with nothing fought, the day has slipped: the
    // planner says who, which class and by how much.
    const late = await loadPlanner(db, now + 20 * MIN);
    expect(late.classClashes.length).toBeGreaterThan(0);
    const clash = late.classClashes[0];
    expect(clash).toMatchObject({ name: "Marit Solberg", title: "Longsword basics", location: "Studio B" });
    expect(clash.overlapMinutes).toBeGreaterThan(0);
    expect(classClashText(clash, (at) => clockAt(at, "UTC", true))).toMatch(/^Marit Solberg teaches Longsword basics \(Studio B\) from \d\d:\d\d to \d\d:\d\d\. Their match on ring 1 \(.*\) is expected at about \d\d:\d\d, which runs into the class by \d+ minutes?, counting 15 minutes either side/);
  });

  it("says plainly when a class cannot be kept clear of", async () => {
    // A class over the whole pool: there is no other match to put first.
    maritTeaches(now, now + 3 * HOUR);
    await linkByFetching();
    await acceptDraw(db, OPEN, { poolCount: 2, drawNumber: 7 });
    await makePoolMatches(db, OPEN);
    const result = await keepClearOfClasses(db, OPEN, now);
    expect(result).toEqual({ moved: expect.any(Number), stillClashing: ["Marit Solberg"] });
    expect(clearOfClassesText(result)).toMatch(/The plan could not keep Marit Solberg clear of a class: see the Day planner, and move a match or ask the club to move the class\.$/);
  });

  it("does nothing for a division with nobody busy, or with no class times at all", async () => {
    await linkByFetching();
    await acceptDraw(db, OPEN, { poolCount: 2, drawNumber: 7 });
    await makePoolMatches(db, OPEN);
    expect(await keepClearOfClasses(db, OPEN, now)).toBeNull();
    expect(clearOfClassesText(null)).toBe("");
  });
});
