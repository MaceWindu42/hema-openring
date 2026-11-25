// Try-it mode: a made-up tournament so that someone can score a match within
// a minute of starting the app, with no hardware. Every name here is
// invented. Everything it adds is marked as demo data and can be cleared
// again without touching real fighters or matches.
//
// It is spread over three rings, and three of the invented fighters are
// entered in both divisions, so the rule that nobody fights on two rings at
// once can be seen: start ring 1's first match, and ring 2 passes over its
// own first match (it needs Marit Solberg, who is fighting on ring 1) and
// offers the next one instead.
//
// Not everyone has arrived. Oscar Whitlow and Yuki Tanabe are not checked in
// yet, and Rowan Pike's mask needs fixing before his longsword gear passes,
// so the check-in page and the draw (which leaves them out until they are
// ready) have something to show. Everyone else is checked in with their
// gear passed.
//
// Each of the two divisions has a format, so a whole division can be tried
// from the draw to the final. The eleven matches listed below were added by
// hand, for scoring straight away: they count towards no pool and no bracket.
//
// The two divisions also look different, so colours and logos can be seen:
// the longsword division keeps the event's red and blue with a logo of its
// own, and the women's division fights in black and white with another.
// Both logos are drawn here and belong to nobody.
import type { RuleSet } from "@/lib/scoring/ruleset-schema";
import { computeMatchState, otherSide, type LogEntry, type Side } from "@/lib/scoring/score";
import { madeUpPeople } from "@/lib/made-up-names";
import { poolName } from "@/lib/tournament/pools";
import { makeRandom } from "@/lib/tournament/random";
import type { Db } from "./db";
import { TOURNAMENT_ID, defaultLevel, defaultRuleSetRow, ensureRings } from "./desk";
import { loadDivision, matchStatus, rulesOfDivision } from "./division-data";
import { HttpError } from "./http";
import { getTournament } from "./auth";
import { forgetUnusedLogos, keepLogo } from "./looks";
import { receiveEntries } from "./receive";
import { dayName } from "@/lib/event-days";
import { addDay, ensureFirstDay, loadDays } from "./days";

export const DEMO_RINGS = 3;

const OPEN = "demo-division";
const WOMENS = "demo-division-2";
export const DEMO_DIVISION_NAME = "Try-it longsword";
export const DEMO_SECOND_DIVISION_NAME = "Try-it women's longsword";

// Eight people: two pools of four, then the best four in a bracket with a
// bronze match. Seven people: a bracket from the start, so the top seed has
// a bye, with no bronze match, so there are two thirds.
// Two invented logos: a shield with crossed swords, and a round badge with
// a flower. Plain shapes, no writing, nothing taken from anyone.
const SHIELD_LOGO = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">
<path d="M60 6 L108 22 V58 C108 86 88 104 60 114 C32 104 12 86 12 58 V22 Z" fill="#1b2a4a" stroke="#e0b84a" stroke-width="6"/>
<g stroke="#f2f2f2" stroke-width="7" stroke-linecap="round"><line x1="32" y1="28" x2="88" y2="92"/><line x1="88" y1="28" x2="32" y2="92"/></g>
<g stroke="#e0b84a" stroke-width="7" stroke-linecap="round"><line x1="83" y1="68" x2="65" y2="84"/><line x1="37" y1="68" x2="55" y2="84"/></g>
</svg>
`;
const FLOWER_LOGO = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">
<circle cx="60" cy="60" r="54" fill="#3a1f5c" stroke="#f2f2f2" stroke-width="6"/>
<g fill="#e86a9a"><circle cx="60" cy="40" r="14"/><circle cx="79" cy="53.8" r="14"/><circle cx="71.8" cy="76.2" r="14"/><circle cx="48.2" cy="76.2" r="14"/><circle cx="41" cy="53.8" r="14"/></g>
<circle cx="60" cy="60" r="10" fill="#f2c200"/>
</svg>
`;

// "corners" null keeps the event's. Each division has a logo of its own.
const DEMO_DIVISIONS = [
  {
    id: OPEN,
    name: DEMO_DIVISION_NAME,
    format: "poolsThenElimination",
    bronzeMatch: true,
    advanceMode: "overall",
    advanceCount: 4,
    corners: null,
    logo: SHIELD_LOGO,
    gearAtRing: "none",
  },
  {
    id: WOMENS,
    name: DEMO_SECOND_DIVISION_NAME,
    format: "eliminationOnly",
    bronzeMatch: false,
    advanceMode: "overall",
    advanceCount: 8,
    corners: { redName: "Black", redColour: "#111111", blueName: "White", blueColour: "#f2f2f2" },
    logo: FLOWER_LOGO,
    // The ring checks each fighter's gear sticker before every match, so
    // that can be tried on ring 2.
    gearAtRing: "sticker",
  },
];

const DEMO_FIGHTERS: { id: string; name: string; club: string; divisions: string[]; away?: boolean }[] = [
  { id: "demo-fighter-1", name: "Aldous Venn", club: "Ironwood Fencing Guild", divisions: [OPEN] },
  { id: "demo-fighter-2", name: "Marit Solberg", club: "Harbour Lane Historical Fencing", divisions: [OPEN, WOMENS] },
  { id: "demo-fighter-3", name: "Tobias Achterberg", club: "Three Rivers Sword School", divisions: [OPEN] },
  { id: "demo-fighter-4", name: "Ines Carvalho", club: "Greywater Fencing Society", divisions: [OPEN, WOMENS] },
  { id: "demo-fighter-5", name: "Rowan Pike", club: "Ironwood Fencing Guild", divisions: [OPEN] },
  { id: "demo-fighter-6", name: "Kaveh Darzi", club: "Harbour Lane Historical Fencing", divisions: [OPEN] },
  { id: "demo-fighter-7", name: "Linnea Storm", club: "Three Rivers Sword School", divisions: [OPEN, WOMENS] },
  { id: "demo-fighter-8", name: "Oscar Whitlow", club: "Greywater Fencing Society", divisions: [OPEN], away: true },
  { id: "demo-fighter-9", name: "Freya Lindqvist", club: "Ironwood Fencing Guild", divisions: [WOMENS] },
  { id: "demo-fighter-10", name: "Noor Haddad", club: "Harbour Lane Historical Fencing", divisions: [WOMENS] },
  { id: "demo-fighter-11", name: "Beatrix Thorne", club: "Three Rivers Sword School", divisions: [WOMENS] },
  { id: "demo-fighter-12", name: "Yuki Tanabe", club: "Greywater Fencing Society", divisions: [WOMENS], away: true },
];

// Gear that failed its check, by person and division.
const DEMO_GEAR_TO_FIX: { personId: string; eventId: string; note: string }[] = [
  { personId: "demo-fighter-5", eventId: OPEN, note: "Mask back strap worn through" },
];

// Each match: its id, ring, division, then the red and blue fighter.
const DEMO_MATCHES: [string, number, string, string, string][] = [
  ["demo-match-1", 1, OPEN, "demo-fighter-1", "demo-fighter-2"],
  ["demo-match-2", 1, OPEN, "demo-fighter-3", "demo-fighter-4"],
  ["demo-match-3", 1, OPEN, "demo-fighter-5", "demo-fighter-6"],
  ["demo-match-4", 1, OPEN, "demo-fighter-7", "demo-fighter-8"],
  ["demo-match-5", 2, WOMENS, "demo-fighter-2", "demo-fighter-9"],
  ["demo-match-6", 2, WOMENS, "demo-fighter-10", "demo-fighter-11"],
  ["demo-match-7", 2, WOMENS, "demo-fighter-4", "demo-fighter-12"],
  ["demo-match-8", 2, WOMENS, "demo-fighter-7", "demo-fighter-9"],
  ["demo-match-9", 3, OPEN, "demo-fighter-6", "demo-fighter-8"],
  ["demo-match-10", 3, OPEN, "demo-fighter-1", "demo-fighter-3"],
  ["demo-match-11", 3, OPEN, "demo-fighter-5", "demo-fighter-7"],
];

// Loads the made-up tournament. Loading it again adds nothing new: every row
// has a fixed id and is only created if it is missing. The event is given
// three rings if it has fewer.
export async function loadDemo(db: Db): Promise<void> {
  await db.$transaction(async (tx) => {
    const tournament = await getTournament(tx);
    if (!tournament) throw new HttpError(409, "Set the event up first.");
    const ringCount = Math.max(tournament.ringCount, DEMO_RINGS);
    await ensureRings(tx, ringCount);
    if (ringCount !== tournament.ringCount) {
      await tx.tournament.update({ where: { id: TOURNAMENT_ID }, data: { ringCount } });
    }
    const rules = await defaultRuleSetRow(tx);

    for (const division of DEMO_DIVISIONS) {
      if (await tx.event.findUnique({ where: { id: division.id } })) continue;
      const clash = await tx.event.findUnique({
        where: { tournamentId_name: { tournamentId: TOURNAMENT_ID, name: division.name } },
      });
      const logoId = await keepLogo(tx, Buffer.from(division.logo), `${division.name} logo.svg`);
      await tx.event.create({
        data: {
          id: division.id,
          tournamentId: TOURNAMENT_ID,
          name: clash ? `${division.name} (made up)` : division.name,
          ruleSetId: rules.id,
          recordingLevel: defaultLevel(rules.config),
          format: division.format,
          bronzeMatch: division.bronzeMatch,
          advanceMode: division.advanceMode,
          advanceCount: division.advanceCount,
          gearAtRing: division.gearAtRing,
          ...(division.corners ?? {}),
          logoId,
          isDemo: true,
        },
      });
    }

    const arrived = new Date();
    for (const { divisions, away, ...fighter } of DEMO_FIGHTERS) {
      await tx.person.upsert({
        where: { id: fighter.id },
        create: { ...fighter, tournamentId: TOURNAMENT_ID, isDemo: true, checkedIn: !away, checkedInAt: away ? null : arrived },
        update: {},
      });
      for (const eventId of divisions) {
        const toFix = DEMO_GEAR_TO_FIX.find((item) => item.personId === fighter.id && item.eventId === eventId);
        await tx.entry.upsert({
          where: { eventId_personId: { eventId, personId: fighter.id } },
          create: {
            eventId,
            personId: fighter.id,
            gearStatus: away ? "notYet" : toFix ? "needsFixing" : "passed",
            gearNote: toFix?.note ?? "",
            gearCheckedAt: away ? null : arrived,
          },
          update: {},
        });
      }
    }

    for (const [id, ringNumber, eventId, redFighterId, blueFighterId] of DEMO_MATCHES) {
      if (await tx.match.findUnique({ where: { id } })) continue;
      // Practice matches are taken off once a division's pools or bracket
      // are on the rings; loading again must not put them back.
      if (await tx.match.count({ where: { eventId, stage: { not: null } } })) continue;
      const ring = await tx.ring.findUniqueOrThrow({
        where: { tournamentId_number: { tournamentId: TOURNAMENT_ID, number: ringNumber } },
      });
      const event = await tx.event.findUniqueOrThrow({ where: { id: eventId } });
      const last = await tx.match.findFirst({ where: { ringId: ring.id }, orderBy: { position: "desc" } });
      await tx.match.create({
        data: {
          id,
          eventId,
          ringId: ring.id,
          // A made-up division loaded by an earlier version keeps the rule
          // set it already has.
          ruleSetId: event.ruleSetId,
          redFighterId,
          blueFighterId,
          position: (last?.position ?? 0) + 1,
          isDemo: true,
        },
      });
    }
  });
}

// Try a two-day event: the made-up tournament over two days, the longsword
// division on the first and the women's division on the second, so the
// rings, check-in, the planner and the guide can be seen working one day
// at a time. A second day is added when the event has only one. Its
// matches on ring 2 belong to the second day, so ring 2 offers nothing
// until the second day is made the running day.
export async function loadTwoDayDemo(db: Db, now = Date.now()): Promise<string> {
  await loadDemo(db);
  await ensureFirstDay(db, now);
  let days = await loadDays(db, now);
  if (days.length < 2) {
    await addDay(db, {}, now);
    days = await loadDays(db, now);
  }
  const [first, second] = days;
  for (const [eventId, dayId] of [
    [OPEN, first.id],
    [WOMENS, second.id],
  ] as const) {
    const event = await db.event.findUnique({ where: { id: eventId } });
    if (!event) continue;
    const fought = await db.match.count({ where: { eventId, OR: [{ startedAt: { not: null } }, { status: "finished" }] } });
    if (fought === 0) await db.event.update({ where: { id: eventId }, data: { dayId, bracketDayId: null, startTime: eventId === OPEN ? "09:30" : "10:00" } });
  }
  return `The made-up tournament is now over two days: ${DEMO_DIVISION_NAME} on ${dayName(first, days)}, ${DEMO_SECOND_DIVISION_NAME} on ${dayName(second, days)}. The rings only offer the running day's matches. Change the running day at the top of Today. Clearing the made-up tournament keeps the days: remove one under Settings, Event.`;
}

// Removes the made-up tournament, including any scores entered while trying
// it out, and any match a made-up fighter was put into by hand. The number of
// rings is left as it is.
export async function clearDemo(db: Db): Promise<void> {
  await db.$transaction(async (tx) => {
    await tx.match.deleteMany({
      where: {
        OR: [{ isDemo: true }, { event: { isDemo: true } }, { red: { isDemo: true } }, { blue: { isDemo: true } }],
      },
    });
    await tx.person.deleteMany({ where: { isDemo: true } });
    await tx.event.deleteMany({ where: { isDemo: true } });
    await forgetUnusedLogos(tx);
  });
}

// ---------------------------------------------------------------------------
// Made-up results, for the made-up tournament only
// ---------------------------------------------------------------------------

// A whole match's worth of invented entries: the clock starts, hits are
// exchanged until the rules end the match (or time runs out), and the result
// is confirmed. The same match always gets the same invented result.
export function madeUpEntries(matchId: string, rules: RuleSet): (LogEntry & { matchId: string })[] {
  let seed = 0;
  for (const char of matchId) seed = (Math.imul(seed, 31) + char.charCodeAt(0)) >>> 0;
  const random = makeRandom(seed);
  const entries: LogEntry[] = [];
  let clockMs = 0;
  const add = (kind: string, extra: object = {}) => {
    entries.push({ id: `madeup-${matchId}-${String(entries.length + 1).padStart(2, "0")}`, kind, clockMs, ...extra } as LogEntry);
  };
  const limitMs = rules.end.timeLimitSeconds === null ? null : rules.end.timeLimitSeconds * 1000;
  const scoring = rules.categories.filter((category) => category.points > 0);
  const stronger: Side = random() < 0.5 ? "red" : "blue";

  add("clock_start");
  for (let exchange = 0; exchange < 16; exchange++) {
    clockMs += 4000 + Math.floor(random() * 4000);
    if (limitMs !== null && clockMs >= limitMs) break;
    const side = random() < 0.7 ? stronger : otherSide(stronger);
    const category = scoring[Math.floor(random() * scoring.length)];
    const answer = scoring[Math.floor(random() * scoring.length)];
    const roll = random();
    if (roll < 0.08) add("double", { higher: "equal" });
    else if (roll < 0.25 && category.afterblow && rules.afterblow.mode !== "none") add("hit", { side, categoryId: category.id, afterblow: { categoryId: answer.id } });
    else add("hit", { side, categoryId: category.id });
    if (computeMatchState(rules, entries).finish) break;
  }
  if (!computeMatchState(rules, entries).finish && limitMs !== null) clockMs = limitMs;
  add("clock_stop");
  add("result");
  return entries.map((entry) => ({ ...entry, matchId }));
}

// Gives every match of one pool that has not started a made-up result, so
// that someone trying the app out can reach the bracket without scoring
// every pool match by hand. It only ever works on the made-up tournament.
export async function fillPoolWithMadeUpResults(db: Db, eventId: string, poolNumber: number, now = Date.now()): Promise<string> {
  const { row, computed } = await loadDivision(db, eventId);
  if (!row.isDemo) throw new HttpError(403, "Made-up results are only for the made-up tournament.");
  const pool = row.pools.find((item) => item.number === poolNumber);
  if (!pool) throw new HttpError(404, "There is no pool with that letter.");
  if (!computed.poolMatchesMade) throw new HttpError(409, "Put the pool matches on the rings first.");
  const matches = row.matches.filter((match) => match.poolId === pool.id && match.stage === "pool");
  const waiting = matches.filter((match) => matchStatus(match) === "waiting");
  const underWay = matches.filter((match) => matchStatus(match) === "on").length;
  let filled = 0;
  for (const match of waiting) {
    const rules = await rulesOfDivision(db, match);
    // Sent as entries that were made a minute ago, the way a ring that had
    // been offline sends them, so that a made-up result is never refused
    // because one of the fighters is in a real match on another ring.
    const entries = madeUpEntries(match.id, rules).map((entry) => ({ ...entry, createdAt: now - 60_000 }));
    const verdicts = await receiveEntries(db, { ringNumber: match.ring.number, deviceId: null, sentAt: now, entries, now });
    const refused = verdicts.find((verdict) => verdict.status === "rejected");
    if (refused && refused.status === "rejected") throw new HttpError(500, `A made-up result could not be saved: ${refused.reason}`);
    filled += 1;
  }
  const name = poolName(pool.number);
  if (filled === 0 && underWay === 0) return `${name} has no matches left to fill in.`;
  const done = filled === 1 ? "1 match was given a made-up result" : `${filled} matches were given made-up results`;
  const left = underWay === 0 ? "" : ` ${underWay === 1 ? "1 match is" : `${underWay} matches are`} on now at a ring: finish ${underWay === 1 ? "it" : "them"} there.`;
  return `${name}: ${done}.${left}`;
}

// ---------------------------------------------------------------------------
// More made-up fighters, for trying the app with as many people as a real
// event
// ---------------------------------------------------------------------------

export const MADE_UP_FIGHTERS = { min: 1, max: 200 };

// Adds "count" made-up people with invented names and clubs, entered in
// each of the chosen divisions, and, when "ready", checked in with their
// gear passed. They are marked as made up, so clearing the made-up
// tournament removes them with everything else. A name already on the list
// is never used again. Returns a line for the desk.
export async function addMadeUpFighters(
  db: Db,
  input: { count: number; divisionIds: string[]; ready: boolean },
  random: () => number = Math.random,
  now = new Date(),
): Promise<string> {
  const { count, ready } = input;
  if (!Number.isInteger(count) || count < MADE_UP_FIGHTERS.min || count > MADE_UP_FIGHTERS.max) {
    throw new HttpError(400, `Choose from ${MADE_UP_FIGHTERS.min} to ${MADE_UP_FIGHTERS.max} made-up fighters.`);
  }
  const divisionIds = [...new Set(input.divisionIds)];
  if (divisionIds.length === 0) throw new HttpError(400, "Choose at least one division for them.");
  return db.$transaction(async (tx) => {
    if (!(await getTournament(tx))) throw new HttpError(409, "Set the event up first.");
    const divisions = await tx.event.findMany({ where: { id: { in: divisionIds } }, include: { _count: { select: { pools: true } } } });
    if (divisions.length !== divisionIds.length) throw new HttpError(400, "One of those divisions no longer exists.");
    const taken = (await tx.person.findMany({ where: { tournamentId: TOURNAMENT_ID }, select: { name: true } })).map((row) => row.name);
    const people = madeUpPeople(count, taken, random);
    if (people.length < count) {
      throw new HttpError(409, `Only ${people.length} more made-up names are left. Clear the made-up tournament to start again.`);
    }
    const stamp = now.getTime().toString(36);
    const rows = people.map((person, index) => ({
      id: `madeup-${stamp}-${String(index + 1).padStart(3, "0")}`,
      tournamentId: TOURNAMENT_ID,
      name: person.name,
      club: person.club,
      isDemo: true,
      checkedIn: ready,
      checkedInAt: ready ? now : null,
    }));
    await tx.person.createMany({ data: rows });
    await tx.entry.createMany({
      data: rows.flatMap((row) =>
        divisions.map((division) => ({
          eventId: division.id,
          personId: row.id,
          gearStatus: ready ? "passed" : "notYet",
          gearCheckedAt: ready ? now : null,
          gearCheckedBy: ready ? "Made up" : "",
          gearCheckedWhere: ready ? "Check-in" : "",
        })),
      ),
    });
    const names = divisions.map((division) => division.name);
    const into = names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
    const state = ready ? "checked in with their gear passed" : "not checked in yet";
    const drawn = divisions.filter((division) => division._count.pools > 0 || division.advancedAt !== null).map((division) => division.name);
    const late = drawn.length > 0 ? ` ${drawn.join(" and ")} ${drawn.length === 1 ? "is" : "are"} already drawn, so they are not in ${drawn.length === 1 ? "its" : "their"} pools or bracket.` : "";
    return `${count === 1 ? "1 made-up fighter was" : `${count} made-up fighters were`} added to ${into}, ${state}.${late} Clearing the made-up tournament removes them.`;
  });
}
