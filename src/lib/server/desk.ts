// What the organiser can do from the desk page: set the event up, manage
// divisions, matches and rule sets, and see the ring devices. People and
// the spreadsheet import are in people.ts.
import { GEAR_AT_RING, gearAtRingOf, gearWaitText, sideNeedsCheck, type GearAtRing } from "@/lib/gear-at-ring";
import { gearSettings, type DivisionSetup } from "@/lib/division-setup";
import { POOL_SIZE } from "@/lib/tournament/pools";
import { enterPeople } from "./people";
import { changeGuide, readGuideState, type GuideChange, type GuideState } from "@/lib/guide";
import { linkReady, loadLink } from "./website-link/settings";
import { waitingForText } from "@/lib/queue";
import { DEVICE_ONLINE_MS } from "@/lib/ring-types";
import { deviceSeenAt, ringSeenAt } from "./presence";
import { BUNDLED_RULESETS, DEFAULT_RULESET } from "@/lib/scoring/bundled";
import { nameTaken, sameRules, suggestName, uniqueId } from "@/lib/scoring/ruleset-edit";
import { RULESET_FORMAT, RULESET_FORMAT_VERSION, parseRuleSet, type RecordingLevel, type RuleSet } from "@/lib/scoring/ruleset-schema";
import { describeFinish } from "@/lib/scoring/describe";
import { computeMatchState, type FinishReason, type MatchState, type Side, type Winner } from "@/lib/scoring/score";
import { resultWords } from "@/lib/live-view";
import { matchStateOf, type MatchStateKey } from "@/lib/match-state-tone";
import { DEFAULT_FORMAT, formatLabel, formatOf, hasBracket, hasFinalPool, hasPools, isFormat, type FormatId } from "@/lib/tournament/formats";
import { bracketSections } from "@/lib/overview";
import { describeOverviewView, readOverviewView, writeOverviewView, type OverviewView } from "@/lib/overview-view";
import { loadGearHolds } from "./check-in";
import {
  FIRST_DAY_ID,
  checkedInOn,
  dateText,
  dayName,
  dayTitle,
  divisionDays,
  eventZone,
  gearOnDay,
  isTimeZone,
  localDate,
  matchDayId,
  ringsOfDay,
  type CurrentDay,
} from "@/lib/event-days";
import { createDays, dayOfMatch, loadDayContext } from "./days";
import { loadPublicDivisions } from "./divisions";
import { getTournament } from "./auth";
import { followingMatches } from "./bracket-matches";
import type { Db, DbOrTx } from "./db";
import { HttpError } from "./http";
import { REAL_DIVISION, REAL_ENTRY, REAL_MATCH, REAL_PERSON, inRehearsal } from "./rehearsal-filter";
import { divisionLook, eventLook, loadDeskLooks, namesOf, type DeskLooks } from "./looks";
import { hashPassword, verifyPassword } from "./password";
import {
  arrangeQueue,
  loadLiveFighters,
  loadRestInfo,
  restWaitText,
  queuedInclude,
  queuedOrder,
  recordingLevelFor,
  restInMatch,
  rulesFromConfig,
  stageOf,
  toLogEntry,
  type QueuedRow,
} from "./ring-state";

// Big events run 8, 9 or even 12 rings. 20 leaves room.
export const MAX_RINGS = 20;
// How long a scorecard stays up on an overview screen, in seconds. 0 is off.
export const SCORECARD_SECONDS = { min: 0, max: 30 };

// How long a page of the overview screen may stay up, in seconds.
export const PAGE_SECONDS = { min: 5, max: 120, standard: 12 };
export const TOURNAMENT_ID = "main";
// Rest between a person's fights, in seconds: what a new event starts with,
// and the most it can be set to. 0 is off.
export const DEFAULT_REST_SECONDS = 300;
export const REST_SECONDS = { min: 0, max: 60 * 60 };

// Event codes are compared without regard to case or spaces.
export function normaliseCode(code: string): string {
  return code.replace(/\s+/g, "").toUpperCase();
}

export function checkCode(code: string): string {
  const tidy = normaliseCode(code);
  if (!/^[A-Z0-9]{4,12}$/.test(tidy)) {
    throw new HttpError(400, "The event code must be 4 to 12 letters or numbers.");
  }
  return tidy;
}

async function requireTournament(db: DbOrTx) {
  const tournament = await getTournament(db);
  if (!tournament) throw new HttpError(409, "The event has not been set up yet.");
  return tournament;
}

export async function defaultRuleSetRow(db: DbOrTx) {
  const row = await db.ruleSet.findUnique({
    where: { key_version: { key: DEFAULT_RULESET.id, version: DEFAULT_RULESET.version } },
  });
  if (!row) throw new Error("The bundled rule set is missing from the data file.");
  return row;
}

// The recording level a rule set asks for, used when a division is created.
export function defaultLevel(config: string): RecordingLevel {
  return rulesFromConfig(config).recording.level;
}

export async function ensureRings(db: DbOrTx, count: number): Promise<void> {
  for (let number = 1; number <= count; number++) {
    await db.ring.upsert({
      where: { tournamentId_number: { tournamentId: TOURNAMENT_ID, number } },
      create: { tournamentId: TOURNAMENT_ID, number },
      update: {},
    });
  }
}

// ---------------------------------------------------------------------------
// First-run setup
// ---------------------------------------------------------------------------

export interface SetupInput {
  eventName: string;
  organiserName: string;
  password: string;
  eventCode: string;
  // The first day's date ("2026-11-21") and how many days. Left out: one
  // day, today.
  firstDay?: string;
  dayCount?: number;
  // The time zone of the browser the event is set up on ("Europe/London").
  // Left out or unknown: the server's own.
  timeZone?: string;
}

// When setup is sent a second time after the first try worked (on a slow
// computer the page can give up waiting before the server has finished),
// the same sign-in name and password simply open the desk: answers the
// organiser's ID. Answers null when nothing is set up yet. Anyone else is
// told to sign in.
export async function earlierSetup(db: Db, input: Pick<SetupInput, "organiserName" | "password">): Promise<string | null> {
  if (!(await getTournament(db))) return null;
  const name = input.organiserName.trim().toLowerCase();
  const staff = (await db.staff.findMany()).find((row) => row.name.toLowerCase() === name);
  if (staff && (await verifyPassword(input.password, staff.passwordHash))) return staff.id;
  throw new HttpError(409, "This server has already been set up. Sign in instead.");
}

// The one division a new event starts with, empty, to rename, fill or
// remove. The guide passes over it while it is untouched (see
// DeskData.divisions[].placeholder).
export const SETUP_DIVISION_NAME = "Open";

export async function setUpTournament(db: Db, input: SetupInput): Promise<{ staffId: string }> {
  const eventCode = checkCode(input.eventCode);
  const passwordHash = await hashPassword(input.password);
  const zone = input.timeZone && isTimeZone(input.timeZone) ? input.timeZone : "";
  return db.$transaction(async (tx) => {
    if (await getTournament(tx)) throw new HttpError(409, "This server has already been set up. Sign in instead.");
    await tx.tournament.create({
      // A new event rests people 5 minutes between fights. An event from an
      // earlier version has no rest until the organiser sets it.
      data: { id: TOURNAMENT_ID, name: input.eventName, eventCode, ringCount: 1, restSeconds: DEFAULT_REST_SECONDS, timeZone: zone },
    });
    await ensureRings(tx, 1);
    await createDays(tx, input.firstDay ?? localDate(Date.now(), eventZone(zone)), input.dayCount ?? 1);
    const rules = await defaultRuleSetRow(tx);
    await tx.event.create({
      data: { tournamentId: TOURNAMENT_ID, name: SETUP_DIVISION_NAME, ruleSetId: rules.id, recordingLevel: defaultLevel(rules.config), dayId: FIRST_DAY_ID },
    });
    const staff = await tx.staff.create({ data: { name: input.organiserName, passwordHash } });
    return { staffId: staff.id };
  });
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

export async function updateSettings(
  db: Db,
  input: { name?: string; eventCode?: string; ringCount?: number; overviewPageSeconds?: number; scorecardSeconds?: number; restSeconds?: number; timeZone?: string; hour24?: boolean },
): Promise<void> {
  await db.$transaction(async (tx) => {
    const tournament = await requireTournament(tx);
    const data: {
      name?: string;
      eventCode?: string;
      codeEpoch?: number;
      ringCount?: number;
      overviewPageSeconds?: number;
      scorecardSeconds?: number;
      restSeconds?: number;
      timeZone?: string;
      hour24?: boolean;
    } = {};
    if (input.name !== undefined) data.name = input.name;
    if (input.hour24 !== undefined) data.hour24 = input.hour24;
    if (input.timeZone !== undefined) {
      if (!isTimeZone(input.timeZone)) throw new HttpError(400, "Choose a time zone from the list, such as Europe/London.");
      data.timeZone = input.timeZone;
    }
    if (input.restSeconds !== undefined) {
      const seconds = input.restSeconds;
      if (!Number.isInteger(seconds) || seconds < REST_SECONDS.min || seconds > REST_SECONDS.max) {
        throw new HttpError(400, `Rest between fights can be from 0 (off) to ${REST_SECONDS.max / 60} minutes.`);
      }
      data.restSeconds = seconds;
    }
    if (input.scorecardSeconds !== undefined) {
      const seconds = input.scorecardSeconds;
      if (!Number.isInteger(seconds) || seconds < SCORECARD_SECONDS.min || seconds > SCORECARD_SECONDS.max) {
        throw new HttpError(400, `A scorecard can stay up for ${SCORECARD_SECONDS.min + 1} to ${SCORECARD_SECONDS.max} seconds, or 0 for no scorecards.`);
      }
      data.scorecardSeconds = seconds;
    }
    if (input.overviewPageSeconds !== undefined) {
      const seconds = input.overviewPageSeconds;
      if (!Number.isInteger(seconds) || seconds < PAGE_SECONDS.min || seconds > PAGE_SECONDS.max) {
        throw new HttpError(400, `Each overview page can stay up for ${PAGE_SECONDS.min} to ${PAGE_SECONDS.max} seconds.`);
      }
      data.overviewPageSeconds = seconds;
    }
    if (input.eventCode !== undefined) {
      const code = checkCode(input.eventCode);
      if (code !== tournament.eventCode) {
        data.eventCode = code;
        // Every device has to enter the new code.
        data.codeEpoch = tournament.codeEpoch + 1;
      }
    }
    if (input.ringCount !== undefined && input.ringCount !== tournament.ringCount) {
      if (input.ringCount < tournament.ringCount) {
        const waiting = await tx.match.findFirst({
          where: { status: "queued", ring: { number: { gt: input.ringCount } } },
          include: { ring: true },
        });
        if (waiting) {
          throw new HttpError(
            409,
            `Ring ${waiting.ring.number} still has matches waiting. Remove them or let them finish before taking the ring away.`,
          );
        }
      }
      await ensureRings(tx, input.ringCount);
      data.ringCount = input.ringCount;
    }
    if (Object.keys(data).length) await tx.tournament.update({ where: { id: TOURNAMENT_ID }, data });
  });
}

// ---------------------------------------------------------------------------
// Divisions (the Event model)
// ---------------------------------------------------------------------------

// Adds a division. Anything left out takes the usual value, so a name and a
// rule set make a normal division: pools then a single elimination bracket
// with a bronze match, the best 8 overall going through, pools of about
// 6, and gear checked at the check-in table. Returns its id.
export async function addDivision(
  db: Db,
  input: {
    name: string;
    ruleSetId: string;
    format?: string;
    bracketType?: string;
    bracketReset?: boolean;
    bronzeMatch?: boolean;
    advanceMode?: string;
    advanceCount?: number;
    poolSize?: number;
    recordingLevel?: RecordingLevel | null;
    gearAtRing?: string;
    drawNeedsCheckIn?: boolean;
    dayId?: string | null;
  },
): Promise<string> {
  const format = input.format ?? DEFAULT_FORMAT;
  if (!isFormat(format)) throw new HttpError(400, "Choose one of the formats listed.");
  const name = input.name.replace(/\s+/g, " ").trim();
  if (!name) throw new HttpError(400, "Enter a name for the division.");
  if (input.bracketType !== undefined && input.bracketType !== "single" && input.bracketType !== "double") throw new HttpError(400, "Choose single or double elimination.");
  if (input.gearAtRing !== undefined && !(GEAR_AT_RING as readonly string[]).includes(input.gearAtRing)) throw new HttpError(400, "Choose one of the ways to check gear.");
  if (input.poolSize !== undefined && (!Number.isInteger(input.poolSize) || input.poolSize < POOL_SIZE.min || input.poolSize > POOL_SIZE.max)) {
    throw new HttpError(400, `The number of people in a pool must be from ${POOL_SIZE.min} to ${POOL_SIZE.max}.`);
  }
  await requireTournament(db);
  const rules = await db.ruleSet.findUnique({ where: { id: input.ruleSetId } });
  if (!rules) throw new HttpError(400, "Choose a rule set for the division.");
  if (input.recordingLevel === "detail" && rulesFromConfig(rules.config).targets.length === 0) {
    throw new HttpError(400, "This rule set lists no targets, so the scorekeeper cannot record where each hit landed.");
  }
  const all = await db.event.findMany({ where: { tournamentId: TOURNAMENT_ID } });
  const clash = all.find((event) => event.name.toLowerCase() === name.toLowerCase());
  if (clash) {
    throw new HttpError(409, clash.rehearsal ? "That is the rehearsal division's name. Choose another, or remove the rehearsal first." : "There is already a division with that name.");
  }
  const created = await db.event.create({
    data: {
      tournamentId: TOURNAMENT_ID,
      name,
      ruleSetId: rules.id,
      recordingLevel: input.recordingLevel ?? defaultLevel(rules.config),
      format,
      bracketType: input.bracketType ?? "single",
      bracketReset: input.bracketReset ?? true,
      bronzeMatch: input.bronzeMatch ?? true,
      advanceMode: input.advanceMode === "perPool" ? "perPool" : "overall",
      advanceCount: input.advanceCount ?? 8,
      poolSize: input.poolSize ?? POOL_SIZE.usual,
      gearAtRing: input.gearAtRing ?? "none",
      drawNeedsCheckIn: input.drawNeedsCheckIn ?? true,
      // On the day asked for, or the first day.
      dayId: input.dayId && (await loadDayContext(db)).days.some((day) => day.id === input.dayId) ? input.dayId : null,
    },
  });
  return created.id;
}

// What the "Add a division" wizard sends: the division's set-up (see
// src/lib/division-setup.ts) and, optionally, the people to enter in it,
// picked from those already in the event or added new.
export async function createDivision(
  db: Db,
  input: DivisionSetup & { people?: { personIds: string[]; added: { name: string; club: string }[] } },
): Promise<{ id: string; message: string }> {
  const id = await addDivision(db, {
    name: input.name,
    ruleSetId: input.ruleSetId,
    format: input.format,
    bracketType: input.bracketType,
    bracketReset: input.bracketReset,
    bronzeMatch: input.bronzeMatch,
    advanceMode: input.advanceMode,
    advanceCount: input.advanceCount,
    poolSize: input.poolSize,
    recordingLevel: input.recordingLevel,
    dayId: input.dayId,
    ...gearSettings(input.gear),
  });
  const entered = input.people ? await enterPeople(db, id, input.people) : 0;
  const name = input.name.replace(/\s+/g, " ").trim();
  return {
    id,
    message: entered === 0 ? `${name} is set up. Add its people next.` : `${name} is set up with ${entered === 1 ? "1 person" : `${entered} people`} entered.`,
  };
}

// Renames a division. A name is only what is shown: everything about a
// division (its people, matches, screens and the website link) points at
// its id, so a rename shows everywhere at the next refresh and changes
// nothing else. Names are unique, ignoring capitals.
export async function renameDivision(db: Db, eventId: string, name: string): Promise<string> {
  const tidy = name.replace(/\s+/g, " ").trim();
  if (!tidy) throw new HttpError(400, "Enter a name for the division.");
  if (tidy.length > 80) throw new HttpError(400, "Keep the division's name to 80 letters or fewer.");
  return db.$transaction(async (tx) => {
    const event = await tx.event.findUnique({ where: { id: eventId } });
    if (!event) throw new HttpError(404, "That division no longer exists.");
    if (event.name === tidy) return `The division is already called ${tidy}.`;
    const all = await tx.event.findMany({ where: { tournamentId: event.tournamentId }, select: { id: true, name: true } });
    if (all.some((other) => other.id !== eventId && other.name.toLowerCase() === tidy.toLowerCase())) {
      throw new HttpError(409, "There is already a division with that name.");
    }
    await tx.event.update({ where: { id: eventId }, data: { name: tidy } });
    return `${event.name} is now called ${tidy}. Every screen shows the new name within a few seconds.`;
  });
}

// Changes a division's rule set. Matches that have not started follow the
// change. Matches that have started or finished keep the rules they used.
export async function setDivisionRuleSet(db: Db, eventId: string, ruleSetId: string): Promise<void> {
  await db.$transaction(async (tx) => {
    const [event, rules] = await Promise.all([
      tx.event.findUnique({ where: { id: eventId } }),
      tx.ruleSet.findUnique({ where: { id: ruleSetId } }),
    ]);
    if (!event) throw new HttpError(404, "That division no longer exists.");
    if (!rules) throw new HttpError(400, "That rule set no longer exists.");
    await tx.event.update({ where: { id: eventId }, data: { ruleSetId } });
    await tx.match.updateMany({
      where: { eventId, status: "queued", startedAt: null, exchanges: { none: {} } },
      data: { ruleSetId },
    });
  });
}

// Sets how much of each hit the scorekeeper records in a division. It takes
// effect on the ring's screen within a few seconds and does not change what
// any hit scores.
export async function setDivisionRecording(db: Db, eventId: string, level: RecordingLevel): Promise<void> {
  const event = await db.event.findUnique({ where: { id: eventId }, include: { ruleSet: true } });
  if (!event) throw new HttpError(404, "That division no longer exists.");
  if (level === "detail" && rulesFromConfig(event.ruleSet.config).targets.length === 0) {
    throw new HttpError(400, "This division's rule set lists no targets, so full detail cannot be recorded.");
  }
  await db.event.update({ where: { id: eventId }, data: { recordingLevel: level } });
}

export async function removeDivision(db: Db, eventId: string): Promise<void> {
  const event = await db.event.findUnique({ where: { id: eventId }, include: { _count: { select: { matches: true } } } });
  if (!event) return;
  if (event._count.matches > 0) {
    throw new HttpError(409, "This division has matches, so it cannot be removed.");
  }
  await db.event.delete({ where: { id: eventId } });
}

// ---------------------------------------------------------------------------
// Matches
// ---------------------------------------------------------------------------

export async function addMatch(
  db: Db,
  input: { ringNumber: number; eventId: string; redFighterId: string; blueFighterId: string },
): Promise<void> {
  await db.$transaction(async (tx) => {
    const tournament = await requireTournament(tx);
    if (input.ringNumber < 1 || input.ringNumber > tournament.ringCount) {
      throw new HttpError(400, "There is no ring with that number.");
    }
    if (input.redFighterId === input.blueFighterId) {
      throw new HttpError(400, "Choose two different fighters.");
    }
    const [ring, event, red, blue] = await Promise.all([
      tx.ring.findUnique({ where: { tournamentId_number: { tournamentId: TOURNAMENT_ID, number: input.ringNumber } } }),
      tx.event.findUnique({ where: { id: input.eventId } }),
      tx.person.findUnique({ where: { id: input.redFighterId } }),
      tx.person.findUnique({ where: { id: input.blueFighterId } }),
    ]);
    if (!ring) throw new HttpError(400, "There is no ring with that number.");
    if (!event) throw new HttpError(400, "Choose a division for the match.");
    if (!red || !blue) throw new HttpError(400, "Choose both fighters for the match.");
    const last = await tx.match.findFirst({ where: { ringId: ring.id }, orderBy: { position: "desc" } });
    await tx.match.create({
      data: {
        eventId: event.id,
        ringId: ring.id,
        ruleSetId: event.ruleSetId,
        redFighterId: red.id,
        blueFighterId: blue.id,
        position: (last?.position ?? 0) + 1,
      },
    });
  });
}

export async function removeMatch(db: Db, matchId: string): Promise<void> {
  const match = await db.match.findUnique({ where: { id: matchId }, include: { _count: { select: { exchanges: true } } } });
  if (!match) return;
  if (match.status !== "queued" || match._count.exchanges > 0) {
    throw new HttpError(409, "This match has already started, so it stays in the record.");
  }
  if (match.stage === "pool" || match.stage === "tiebreak") {
    throw new HttpError(409, "This match belongs to a pool, where everyone fights everyone else, so it cannot be removed by itself. Change the pools on the division's page.");
  }
  if (match.stage === "finalPool" || match.stage === "finalTiebreak") {
    throw new HttpError(409, "This match belongs to the final pool, where everyone fights everyone else, so it cannot be removed by itself. The final pool can be taken back on the division's page.");
  }
  if (match.stage === "bracket" || match.stage === "bronze") {
    throw new HttpError(409, "This match belongs to a bracket, so it cannot be removed by itself. The bracket can be taken back on the division's page.");
  }
  await db.match.delete({ where: { id: matchId } });
}

// True while a final call is under way for one of a match's fighters.
function callUnderWay(match: Pick<QueuedRow, "ruleSet" | "exchanges">): boolean {
  if (match.exchanges.length === 0) return false;
  return computeMatchState(rulesFromConfig(match.ruleSet.config), match.exchanges.map(toLogEntry)).call !== null;
}

// A match can change its place in the running order, or its ring, while it
// is still waiting. Once it is on (started, or a final call is out for one
// of its fighters) it stays where it is.
export function canBeMoved(match: Pick<QueuedRow, "status" | "startedAt" | "ruleSet" | "exchanges">): boolean {
  return match.status === "queued" && match.startedAt === null && !callUnderWay(match);
}

function refuseMove(match: Pick<QueuedRow, "status" | "startedAt">): never {
  if (match.status !== "queued") throw new HttpError(409, "That match is finished, so it stays where it is.");
  if (match.startedAt !== null) throw new HttpError(409, "That match is on now, so it cannot be moved. It stays on its ring until its result is confirmed.");
  throw new HttpError(409, "A final call is out for that match, so it cannot be moved. Cancel the call at the ring first.");
}

// Moves a waiting match to the end of another ring's list.
export async function moveMatch(db: Db, matchId: string, ringNumber: number): Promise<void> {
  await db.$transaction(async (tx) => {
    const tournament = await requireTournament(tx);
    if (ringNumber < 1 || ringNumber > tournament.ringCount) throw new HttpError(400, "There is no ring with that number.");
    const match = await tx.match.findUnique({ where: { id: matchId }, include: queuedInclude });
    if (!match) throw new HttpError(404, "That match no longer exists.");
    if (!canBeMoved(match)) refuseMove(match);
    if (match.ring.number === ringNumber) throw new HttpError(400, `That match is already on ring ${ringNumber}.`);
    const ring = await tx.ring.findUnique({ where: { tournamentId_number: { tournamentId: TOURNAMENT_ID, number: ringNumber } } });
    if (!ring) throw new HttpError(400, "There is no ring with that number.");
    const last = await tx.match.findFirst({ where: { ringId: ring.id }, orderBy: { position: "desc" } });
    await tx.match.update({ where: { id: match.id }, data: { ringId: ring.id, position: (last?.position ?? 0) + 1 } });
  });
}

// Moves a waiting match one place up or down its ring's list, past the
// nearest other match that is still waiting.
export async function shiftMatch(db: Db, matchId: string, direction: "up" | "down"): Promise<void> {
  await db.$transaction(async (tx) => {
    const match = await tx.match.findUnique({ where: { id: matchId }, include: queuedInclude });
    if (!match) throw new HttpError(404, "That match no longer exists.");
    if (!canBeMoved(match)) refuseMove(match);
    // Number the whole list 1, 2, 3 first, so that two matches can always
    // swap places cleanly.
    const all = await tx.match.findMany({ where: { ringId: match.ringId }, orderBy: queuedOrder, include: queuedInclude });
    for (let index = 0; index < all.length; index++) {
      if (all[index].position !== index + 1) {
        await tx.match.update({ where: { id: all[index].id }, data: { position: index + 1 } });
        all[index].position = index + 1;
      }
    }
    const movable = all.filter(canBeMoved);
    const index = movable.findIndex((row) => row.id === match.id);
    const other = movable[direction === "up" ? index - 1 : index + 1];
    if (!other) {
      throw new HttpError(409, direction === "up" ? "That match is already the first one waiting on its ring." : "That match is already the last one waiting on its ring.");
    }
    const mine = movable[index];
    await tx.match.update({ where: { id: mine.id }, data: { position: other.position } });
    await tx.match.update({ where: { id: other.id }, data: { position: mine.position } });
  });
}

// Puts a waiting match on now: first in its ring's list of waiting
// matches, and a fighter who is still resting does not hold it up. It is
// the organiser's decision, so rest never refuses it. A fighter who is in a
// match on another ring still does: nobody can fight in two places at once.
//
// A ring's scorekeeper does the same with Start anyway ("by" is its ring),
// for a match on its own ring only, and only while one of the match's
// fighters is resting: anything else starts in its turn. The desk's Recent
// activity then says the ring started it before the rest was over.
export async function putMatchOnNow(db: Db, matchId: string, by: { ringNumber: number } | null = null, now = Date.now()): Promise<string> {
  return db.$transaction(async (tx) => {
    const match = await tx.match.findUnique({ where: { id: matchId }, include: queuedInclude });
    if (!match) throw new HttpError(404, "That match no longer exists.");
    if (by && match.ring.number !== by.ringNumber) {
      throw new HttpError(403, `That match is on ring ${match.ring.number}, so only ring ${match.ring.number}'s scorekeeper can start it.`);
    }
    if (!canBeMoved(match)) refuseMove(match);
    if (by) {
      const tournament = await requireTournament(tx);
      const resting = restInMatch(match, await loadRestInfo(tx, tournament.restSeconds, now));
      if (!resting) throw new HttpError(409, `Nobody in ${match.red.name} against ${match.blue.name} is resting now, so it starts in its turn.`);
    }
    const context = await loadDayContext(tx);
    if (context.days.length > 1) {
      const dayId = dayOfMatch(match, context.days);
      if (dayId !== context.current.dayId) {
        const day = context.days.find((item) => item.id === dayId);
        throw new HttpError(409, `That match is on ${day ? dayName(day, context.days) : "another day"}, so the rings do not offer it today. Make that day the running day first, at the top of Today.`);
      }
    }
    const all = await tx.match.findMany({ where: { ringId: match.ringId }, orderBy: queuedOrder, include: queuedInclude });
    const movable = all.filter(canBeMoved);
    // Number the list again with this match first among those waiting.
    const order = [...all.filter((row) => !canBeMoved(row)), match, ...movable.filter((row) => row.id !== match.id)];
    for (const [index, row] of order.entries()) {
      if (row.position !== index + 1) await tx.match.update({ where: { id: row.id }, data: { position: index + 1 } });
    }
    await tx.match.update({ where: { id: match.id }, data: by ? { restWaived: true, restWaivedRing: by.ringNumber, restWaivedAt: new Date(now) } : { restWaived: true } });
    if (by) return `${match.red.name} against ${match.blue.name} can start now, before the rest is over.`;
    return `${match.red.name} against ${match.blue.name} is next on ring ${match.ring.number}, rested or not. If a match is on there now, it comes straight after.`;
  });
}

// Reopens a match whose result was confirmed, so that it can carry on (the
// clock put back, a call corrected). Only the organiser can do this. The
// match record keeps the earlier result and gains a "reopen" entry after it.
//
// A pool or bracket result has things resting on it, so:
//   - nothing in a division that has been marked final can be reopened;
//   - a pool match cannot be reopened once the bracket has been made from
//     the pool tables (take the bracket back first);
//   - a bracket match can only be reopened while the match its winner went
//     on to has not started. That following match is taken away, which
//     takes the wrongly advanced fighter back out of the next round. It is
//     made again when this match's result is confirmed again.
// Returns a line for the desk saying what was done.
export async function reopenMatch(db: Db, matchId: string): Promise<string> {
  return db.$transaction((tx) => reopenMatchIn(tx, matchId));
}

// The same, inside a transaction that is already open.
export async function reopenMatchIn(tx: DbOrTx, matchId: string): Promise<string> {
  const match = await tx.match.findUnique({ where: { id: matchId }, include: { event: true, exchanges: { orderBy: { seq: "asc" } } } });
  if (!match) throw new HttpError(404, "That match no longer exists.");
  if (match.status !== "finished") throw new HttpError(409, "That match has no confirmed result to reopen.");
  let also = "";
  if (match.stage !== null) {
    if (match.event.finalAt) {
      throw new HttpError(409, `${match.event.name} has been marked final, so its results stand. Take "final" back on the division's page first.`);
    }
    if ((match.stage === "pool" || match.stage === "tiebreak") && match.event.advancedAt) {
      throw new HttpError(
        409,
        hasFinalPool(formatOf(match.event.format))
          ? "The final pool has been drawn from the pool tables, so a pool match cannot be reopened. Take the final pool back on the division's page first, which is possible until a final pool match starts."
          : "The bracket has been made from the pool tables, so a pool match cannot be reopened. Take the bracket back on the division's page first, which is possible until a bracket match starts.",
      );
    }
    if (match.stage === "pool" || match.stage === "tiebreak") {
      // The tables may change, so any lots drawn for a tie no longer stand.
      const cleared = await tx.entry.updateMany({ where: { eventId: match.eventId, lots: { not: null } }, data: { lots: null } });
      if (cleared.count > 0) also = " Lots that had been drawn for a tie in this division were set aside, because the tables may change.";
    }
    const next = await followingMatches(tx, match);
    const begun = next.find((item) => item.status !== "waiting");
    if (begun) {
      throw new HttpError(
        409,
        `The match that follows this one (${begun.row.red.name} against ${begun.row.blue.name}) has already ${begun.status === "finished" ? "finished" : begun.row.startedAt ? "started" : "had a final call"}, so this result stands.`,
      );
    }
    if (next.length > 0) {
      await tx.match.deleteMany({ where: { id: { in: next.map((item) => item.row.id) } } });
      also = ` ${next.map((item) => `${item.row.red.name} against ${item.row.blue.name}`).join(" and ")} ${next.length === 1 ? "was" : "were"} taken off the list until this match is decided again.`;
    }
  }
  const last = match.exchanges[match.exchanges.length - 1];
  const id = `reopen-${match.id}-${(last?.seq ?? 0) + 1}`;
  const entry = { id, kind: "reopen", clockMs: last?.clockMs ?? 0 };
  await tx.exchange.create({
    data: {
      id,
      matchId: match.id,
      seq: (last?.seq ?? 0) + 1,
      kind: "reopen",
      data: JSON.stringify(entry),
      clockMs: entry.clockMs,
      occurredAt: new Date(),
    },
  });
  await tx.match.update({
    where: { id: match.id },
    data: { status: "queued", finishedAt: null, winner: null, endReason: null, endSide: null, endNote: null, redScore: null, blueScore: null },
  });
  return `The match is open again. It is back on its ring's scorekeeper screen.${also}`;
}

// ---------------------------------------------------------------------------
// Rule sets
// ---------------------------------------------------------------------------

export async function importRuleSet(db: Db, fileText: string): Promise<{ name: string; version: number; alreadyThere: boolean }> {
  let json: unknown;
  try {
    json = JSON.parse(fileText.replace(/^﻿/, ""));
  } catch {
    throw new HttpError(400, "That file could not be read. A rule set file is a .json file exported from this app.");
  }
  const parsed = parseRuleSet(json);
  if (!parsed.ok) {
    throw new HttpError(400, `This rule set cannot be used yet. ${parsed.problems.join(" ")}`);
  }
  const rules: RuleSet = parsed.ruleSet;
  const config = JSON.stringify(rules);
  const existing = await db.ruleSet.findUnique({ where: { key_version: { key: rules.id, version: rules.version } } });
  if (existing) {
    if (JSON.stringify(rulesFromConfig(existing.config)) === config) {
      return { name: existing.name, version: existing.version, alreadyThere: true };
    }
    throw new HttpError(
      409,
      `A different rule set with the id "${rules.id}" and version ${rules.version} is already here. Raise the version number in the file and import it again.`,
    );
  }
  await db.ruleSet.create({
    data: { key: rules.id, version: rules.version, name: rules.name, formatVersion: rules.formatVersion, config },
  });
  return { name: rules.name, version: rules.version, alreadyThere: false };
}

// What the editor's Saved screen shows: the new version, and the divisions
// still on the rules it was made from.
export interface SavedRuleSet {
  id: string;
  name: string;
  version: number;
  // "started" counts matches that have begun: they keep their old rules.
  divisions: { id: string; name: string; started: number }[];
}

// Saves what the organiser changed in the editor. The browser sends the rules
// and which version it started from. The key and version are decided here:
// rules that come with the app are copied under a new key, the organiser's
// own get the next version, and no saved version is ever written over.
// Answers null when nothing was changed.
export async function saveRuleSet(db: Db, sourceId: string, edited: Record<string, unknown>): Promise<SavedRuleSet | null> {
  return db.$transaction(async (tx) => {
    const source = await tx.ruleSet.findUnique({ where: { id: sourceId } });
    if (!source) throw new HttpError(404, "The rules you started from are no longer here. Go back to the list of rule sets.");
    const before = rulesFromConfig(source.config);
    const parsed = parseRuleSet({ ...edited, format: RULESET_FORMAT, formatVersion: RULESET_FORMAT_VERSION, kind: "match", id: source.key, version: 1 });
    if (!parsed.ok) throw new HttpError(400, `These rules cannot be saved yet. ${parsed.problems.join(" ")}`);
    const rules: RuleSet = parsed.ruleSet;

    const all = await tx.ruleSet.findMany({ select: { key: true, version: true, name: true } });
    // An imported file can carry the key of rules that come with the app.
    // It is copied too, so a later version of the app can still add its own.
    const bundled = BUNDLED_RULESETS.map((item) => item.id);
    const copy = source.builtIn || bundled.includes(source.key);
    const untouchedName = copy ? suggestName(source.name, all.map((row) => row.name)) : source.name;
    if (sameRules(before, rules) || (rules.name === untouchedName && sameRules({ ...before, name: rules.name, description: rules.description }, rules))) {
      return null;
    }
    const others = all.filter((row) => copy || row.key !== source.key).map((row) => row.name);
    if (nameTaken(rules.name, others)) throw new HttpError(409, "Other rules already have that name. Change it a little.");

    if (copy) {
      rules.id = uniqueId(rules.name, new Set([...all.map((row) => row.key), ...bundled]), 60);
      rules.version = 1;
      rules.source = `Started from ${before.name}, version ${before.version}, and changed by this event's organiser.`.slice(0, 600);
      rules.sourceUrl = "";
    } else {
      rules.id = source.key;
      rules.version = Math.max(...all.filter((row) => row.key === source.key).map((row) => row.version)) + 1;
      if (rules.version > 9999) throw new HttpError(409, "These rules have too many versions. Make a copy under a new name.");
    }
    const row = await tx.ruleSet.create({
      data: { key: rules.id, version: rules.version, name: rules.name, formatVersion: rules.formatVersion, config: JSON.stringify(rules) },
    });

    const events = await tx.event.findMany({
      where: { ...REAL_DIVISION, ...(copy ? { ruleSetId: source.id } : { ruleSet: { key: source.key }, ruleSetId: { not: row.id } }) },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        name: true,
        _count: { select: { matches: { where: { OR: [{ status: { not: "queued" } }, { startedAt: { not: null } }, { exchanges: { some: {} } }] } } } },
      },
    });
    return {
      id: row.id,
      name: row.name,
      version: row.version,
      divisions: events.map((event) => ({ id: event.id, name: event.name, started: event._count.matches })),
    };
  });
}

export async function exportRuleSet(db: Db, ruleSetId: string): Promise<{ fileName: string; text: string }> {
  const row = await db.ruleSet.findUnique({ where: { id: ruleSetId } });
  if (!row) throw new HttpError(404, "That rule set no longer exists.");
  const rules = rulesFromConfig(row.config);
  return { fileName: `${row.key}-v${row.version}.ruleset.json`, text: JSON.stringify(rules, null, 2) + "\n" };
}

export async function removeRuleSet(db: Db, ruleSetId: string): Promise<void> {
  const row = await db.ruleSet.findUnique({
    where: { id: ruleSetId },
    include: { _count: { select: { events: true, matches: true } } },
  });
  if (!row) return;
  if (row.builtIn) throw new HttpError(409, "The rule sets that come with the app cannot be removed.");
  if (row._count.events > 0 || row._count.matches > 0) {
    throw new HttpError(409, "This rule set is in use by a division or a match, so it cannot be removed.");
  }
  await db.ruleSet.delete({ where: { id: ruleSetId } });
}

// ---------------------------------------------------------------------------
// Devices
// ---------------------------------------------------------------------------

// Tells one overview screen what to show. The screen picks it up the next
// time it checks in, within a few seconds.
export async function setOverviewView(db: Db, deviceId: string, view: OverviewView): Promise<string> {
  const device = await db.device.findUnique({ where: { id: deviceId } });
  if (!device) throw new HttpError(404, "That screen is no longer listed.");
  if (device.role !== "overview") throw new HttpError(409, `${device.label} is not an overview screen.`);
  if (view.show === "rings") {
    const tournament = await requireTournament(db);
    const missing = view.rings.find((number) => number > tournament.ringCount);
    if (missing) throw new HttpError(400, `There is no ring ${missing}.`);
  }
  if (view.show === "divisions" || view.show === "section") {
    const ids = view.show === "divisions" ? view.divisionIds : [view.divisionId];
    const found = await db.event.count({ where: { id: { in: ids }, ...REAL_DIVISION } });
    if (found !== new Set(ids).size) throw new HttpError(400, "That division is no longer there.");
  }
  await db.device.update({ where: { id: deviceId }, data: { overviewView: writeOverviewView(view) } });
  const sections = (await loadPublicDivisions(db)).flatMap((division) =>
    division.bracket ? bracketSections(division.bracket).map((section) => ({ divisionId: division.id, key: section.key, label: section.label ?? "the whole bracket" })) : [],
  );
  const text = describeOverviewView(view, { divisions: await db.event.findMany({ where: REAL_DIVISION, select: { id: true, name: true } }), sections });
  return `${device.label} now shows: ${text}. It changes within a few seconds.`;
}

// Gives a screen a name the organiser will know it by, such as "TV by the
// door". The name is trimmed and its spaces folded.
export async function renameDevice(db: Db, deviceId: string, label: string): Promise<string> {
  const name = label.trim().replace(/\s+/g, " ");
  if (!name) throw new HttpError(400, "Enter a name for the screen.");
  const device = await db.device.findUnique({ where: { id: deviceId } });
  if (!device) throw new HttpError(404, "That screen is no longer listed. It may have been removed.");
  await db.device.update({ where: { id: deviceId }, data: { label: name } });
  return `${device.label.split(",")[0]} is now called ${name}.`;
}

export async function removeDevice(db: Db, deviceId: string): Promise<void> {
  await db.device.deleteMany({ where: { id: deviceId } });
}

// ---------------------------------------------------------------------------
// Everything the desk page shows
// ---------------------------------------------------------------------------

// One day of the event, for the desk.
export interface DeskDay {
  id: string;
  // "Day 2", or the organiser's name for it.
  name: string;
  // "Day 2 of 3, Saturday".
  title: string;
  date: string;
  // "Saturday 21 November 2026".
  dateText: string;
  label: string;
  // The rings in use that day, and whether that is every ring.
  rings: number[];
  allRings: boolean;
  // When the hall closes, as "18:30", or empty.
  hallCloses: string;
  // Divisions fought on the day (their pools or their bracket).
  divisions: number;
  // Whether any match of the day has started.
  played: boolean;
  canRemove: boolean;
}

export interface DeskData {
  serverNow: number;
  organiser: string;
  // True when a check-in helper is signed in: the pages show Today read-only
  // (see src/lib/server/desk-access.ts).
  helper?: boolean;
  tournament: {
    name: string;
    eventCode: string;
    ringCount: number;
    overviewPageSeconds: number;
    scorecardSeconds: number;
    // Rest between a person's fights, in seconds. 0 is off.
    restSeconds: number;
    logo: string | null;
    // The time zone the organiser chose, or empty for an event from an
    // earlier version, and the zone clock times are shown in (that one, or
    // the server's own).
    timeZone: string;
    zone: string;
    // Clock times on the 24-hour clock ("15:01"), not the 12-hour clock
    // ("3:01 pm").
    hour24: boolean;
  };
  // The event's days and the one running now. One day for a one-day event,
  // and then the desk shows nothing about days.
  days: {
    list: DeskDay[];
    currentId: string;
    // How the running day was decided (see currentDayOf).
    how: CurrentDay["how"];
    // Today's date on the server's clock.
    today: string;
    // Gear checked again on each day a person fights.
    gearEachDay: boolean;
  };
  // The event's and each division's corners and logo, and the saved looks.
  looks: DeskLooks;
  // The "Next step" guide's ticks and skips, and when results and a backup
  // were last downloaded (see src/lib/guide.ts).
  guide: GuideState;
  // Results confirmed since the last backup was downloaded (or since the
  // start, with none yet), and when the first of them was confirmed, on
  // the server's clock. Results in the made-up tournament do not count.
  // Null when every result is in a backup.
  sinceBackup: { results: number; firstAt: number } | null;
  // True when the website link is set up (an address and an access code).
  websiteLinked: boolean;
  // For the guide's Rehearsal step: the rings that have at least one
  // confirmed result in any division (the rehearsal's included), and the
  // rehearsal division when there is one (see src/lib/server/rehearsal.ts),
  // with how its match stands on each ring and the rings it is on now.
  rehearsal: {
    ringsWithResult: number[];
    division: { id: string; name: string; rings: { number: number; status: "waiting" | "on now" | "finished"; red: string; blue: string }[]; onNow: number[] } | null;
  };
  demoLoaded: boolean;
  devices: {
    id: string;
    label: string;
    role: string;
    ringNumber: number | null;
    // Every ring the screen is set as. More than one only when one computer
    // runs several rings in several windows.
    ringNumbers: number[];
    connected: boolean;
    lastSeenAt: number;
    // For an overview screen: what the organiser set it to show, and that
    // in a sentence. Everything when nothing was set.
    overviewView: OverviewView;
    overviewText: string;
  }[];
  // The sections of each division's bracket, for fixing an overview screen
  // on one of them. Only divisions whose bracket has been made.
  bracketSections: { divisionId: string; division: string; sections: { key: string; label: string }[] }[];
  // Rings that more than one device claims.
  ringClashes: number[];
  divisions: {
    id: string;
    name: string;
    ruleSetId: string;
    ruleSetName: string;
    recordingLevel: RecordingLevel;
    // "Pools, then elimination", and how far the division has got.
    format: string;
    progress: string;
    // False when the rule set lists no targets, so full detail is not on offer.
    hasTargets: boolean;
    fighters: number;
    // How far check-in has got: people entered (not withdrawn), checked in,
    // and checked in with their gear passed for this division, on the day
    // of its pools. "checkInDays" is the same for each day it is fought on.
    checkIn: { entered: number; checkedIn: number; gearPassed: number };
    checkInDays: Record<string, { entered: number; checkedIn: number; gearPassed: number }>;
    // The day of its pools (or its whole bracket), its bracket's day, and
    // its planned start, as "09:30" or empty.
    dayId: string;
    bracketDayId: string;
    startTime: string;
    // Gear checked again at the ring, and how.
    gearAtRing: GearAtRing;
    // Matches made for the division (pools and bracket, not added by hand),
    // and how many of them are finished, for a progress bar.
    stageMatches: number;
    stageFinished: number;
    // True when the division has pools (or a bracket) drawn or made.
    started: boolean;
    // How far the division has got, step by step, for the guide.
    run: {
      // The division's format, and what it has: pools, a bracket, a final
      // pool after the pools.
      format: FormatId;
      pooled: boolean;
      bracketed: boolean;
      finalPool: boolean;
      started: boolean;
      poolsDrawn: boolean;
      poolMatchesMade: boolean;
      poolsComplete: boolean;
      advanced: boolean;
      // Every match has a result: the placings are ready.
      complete: boolean;
      final: boolean;
      finalAt: number | null;
      // People due to fight in a waiting match whose gear has not been
      // checked at the ring yet, in a division that checks it there.
      gearToCheck: number;
      // Who would go into the draw now (see drawBlocked in
      // src/lib/division-steps.ts): whether the draw takes only people who
      // are checked in, and of those entered, who is ready, who is not
      // checked in, and who is checked in with gear still to pass.
      drawNeedsCheckIn: boolean;
      ready: number;
      notCheckedIn: number;
      gearToPass: number;
    };
    matches: number;
    // People checked in after the draw was made, so not in it, and whether
    // the draw can still be made again (see the division's page).
    arrivedAfterDraw: { names: string[]; canRedraw: boolean };
    // The empty "Open" division every new event starts with, still as the
    // setup made it: nobody entered, nothing drawn, no match. The guide
    // does not wait for people in it while another division has some.
    placeholder: boolean;
    isDemo: boolean;
  }[];
  ruleSets: { id: string; key: string; version: number; name: string; description: string; builtIn: boolean; inUse: boolean }[];
  fighters: {
    id: string;
    name: string;
    club: string;
    // Divisions the person is entered in, and ones they have withdrawn from.
    divisions: string[];
    withdrawn: string[];
    tier: string | null;
    hemaRatingsId: string | null;
    ratingsConsent: boolean | null;
    noPhotos: boolean;
    // Checked in at the door on the first day.
    checkedIn: boolean;
    // The days they fight on, and the days they are checked in on.
    dayIds: string[];
    checkedInDays: string[];
    isDemo: boolean;
    inMatches: boolean;
    // Each division entry, for editing the person: "locked" when they are
    // drawn into its pools or bracket, or listed in one of its matches, so
    // the entry can only be withdrawn on the division's page.
    entries: { divisionId: string; status: "entered" | "withdrawn"; locked: boolean }[];
  }[];
  // People who are in a live match on more than one ring, in plain words.
  liveClashes: string[];
  // People a ring sent to the gear table, whose matches in that division
  // wait until their gear is passed again. Newest first.
  // A practice fighter of the rehearsal is listed too ("rehearsal"), so
  // the ring's rehearsal can go on, but is not counted on Check-in.
  gearHolds: { personId: string; divisionId: string; name: string; division: string; note: string; at: number | null; rehearsal?: boolean }[];
  // What happened lately, newest first: results, check-ins, gear checks
  // and final calls. "at" is on the server's clock.
  // "restWaived" is a match a ring started before a fighter's rest was over.
  activity: { at: number; kind: "result" | "checkIn" | "gear" | "gearProblem" | "call" | "restWaived"; text: string }[];
  rings: {
    number: number;
    // How the ring stands at a glance.
    //   screens           screens set as this ring's scorekeeper
    //   connectedScreens  how many of those were heard from lately
    //   onNow             the match under way, as "A against B", or null
    //   next              the match that will start next, when none is on
    //   waiting           matches that have not started
    //   (the rehearsal's match is left out of all of those: see "rehearsal")
    //   state             what the match on now, or the one called, is in
    //                     that the desk should know: a medical hold, sudden
    //                     death, time up, a result to confirm, a final call
    //                     (see src/lib/match-state-tone.ts for its colour)
    //   rehearsal         how the ring's rehearsal match stands, or null
    status: { screens: number; connectedScreens: number; onNow: string | null; next: string | null; waiting: number; state: MatchStateKey | null; rehearsal?: "waiting" | "on now" | "finished" | null };
    // Whether the ring is in use on the running day.
    inUseToday: boolean;
    matches: {
      id: string;
      division: string;
      // True for the rehearsal division's practice match.
      rehearsal?: boolean;
      // The day it is fought on. A ring only offers the running day's.
      dayId: string;
      // "Pool B", "Quarter-final", or null for a match added by hand.
      stage: string | null;
      red: string;
      blue: string;
      // What the division calls its two corners.
      corners: { red: string; blue: string };
      // "on now" has started. "next" is the one the ring will start next.
      status: "waiting" | "next" | "on now" | "finished";
      // Set when the match is being passed over because a fighter is busy
      // on another ring, or resting. "restingUntil" is when the rest is
      // over, on the server's clock, for the page to write in its own time.
      waitingFor: string | null;
      restingUntil: number | null;
      // Whether the organiser can put it on now, ignoring rest.
      canPutOnNow: boolean;
      // Set while a final call is out, as "Final call for Rowan Pike".
      call: string | null;
      // A state worth pointing out (see status.state above), or null.
      state: MatchStateKey | null;
      // When the medical hold under way began, on the server's clock, or
      // null. Optional for pictures made before it was added.
      holdSince?: number | null;
      score: { red: number; blue: number } | null;
      winner: string | null;
      // How the match ended, in plain words, with the organiser's private note.
      ending: string | null;
      note: string | null;
      canRemove: boolean;
      canReopen: boolean;
      // Whether it can go to another ring, and up or down its own list.
      canMove: boolean;
      canMoveUp: boolean;
      canMoveDown: boolean;
    }[];
  }[];
}

export async function loadDeskData(db: Db, organiser: string, now = Date.now()): Promise<DeskData> {
  const tournament = await requireTournament(db);
  const [devices, allEvents, ruleSets, fighters, matches, live, looks, rest, entries, context, dayCheckIns] = await Promise.all([
    db.device.findMany({ where: { codeEpoch: tournament.codeEpoch }, orderBy: { createdAt: "asc" }, include: { rings: true } }),
    db.event.findMany({
      where: { tournamentId: TOURNAMENT_ID },
      orderBy: { createdAt: "asc" },
      include: { ruleSet: true, _count: { select: { entries: { where: { status: "entered" } }, matches: true, pools: true } } },
    }),
    db.ruleSet.findMany({
      orderBy: [{ builtIn: "desc" }, { name: "asc" }, { version: "asc" }],
      include: { _count: { select: { events: true, matches: true } } },
    }),
    db.person.findMany({
      where: { tournamentId: TOURNAMENT_ID, ...REAL_PERSON },
      orderBy: [{ name: "asc" }],
      include: { entries: { include: { event: true } }, _count: { select: { redMatches: true, blueMatches: true } } },
    }),
    db.match.findMany({
      where: { ring: { number: { lte: tournament.ringCount } } },
      orderBy: queuedOrder,
      include: queuedInclude,
    }),
    loadLiveFighters(db),
    loadDeskLooks(db, tournament),
    loadRestInfo(db, tournament.restSeconds, now),
    db.entry.findMany({ where: { status: "entered", ...REAL_ENTRY }, select: { eventId: true, gearStatus: true, gearDayId: true, gearHeld: true, personId: true, poolId: true, bracketSeed: true, person: { select: { checkedIn: true, name: true } } } }),
    loadDayContext(db, now),
    db.dayCheckIn.findMany({ select: { personId: true, dayId: true } }),
  ]);
  const days = context.days;
  const dayFilter = { days, currentDayId: context.current.dayId };
  // The rehearsal division is shown on its own (see "rehearsal" below) and
  // its practice match on its ring, and is left out of everything else:
  // the divisions, the people, the counts and the guide's division steps.
  const events = allEvents.filter((event) => !event.rehearsal);
  const rehearsalEvent = allEvents.find((event) => event.rehearsal) ?? null;
  const realMatches = matches.filter((match) => !inRehearsal(match));
  const ownDays = new Map(events.map((event) => [event.id, divisionDays(event, days)]));
  const otherDaysOf = new Map<string, string[]>();
  for (const row of dayCheckIns) otherDaysOf.set(row.personId, [...(otherDaysOf.get(row.personId) ?? []), row.dayId]);
  const hereOn = (personId: string, checkedIn: boolean, dayId: string) => checkedInOn({ checkedIn, days: otherDaysOf.get(personId) }, dayId);
  // How far check-in has got for a division on one day.
  const checkInOn = (eventId: string, dayId: string) => {
    const own = entries.filter((entry) => entry.eventId === eventId);
    const here = own.filter((entry) => hereOn(entry.personId, entry.person.checkedIn, dayId));
    // Gear sent back to the gear table from a ring is not passed any more:
    // the same count as the check-in page's (see gearChecksToDo).
    return { entered: own.length, checkedIn: here.length, gearPassed: here.filter((entry) => gearOnDay(entry, dayId, tournament.gearEachDay) === "passed" && !entry.gearHeld).length };
  };
  // People checked in on the division's day after its draw was made, so
  // not in it ("Arrived after the draw"), by name, and whether the draw can
  // still be made again (no pool match started, or with no pools, no
  // bracket match).
  const arrivedAfterDraw = (event: (typeof events)[number]) => {
    const pooled = hasPools(formatOf(event.format));
    const drawn = pooled ? event._count.pools > 0 : event.advancedAt !== null;
    if (!drawn || event.finalAt) return { names: [] as string[], canRedraw: false };
    const dayId = (ownDays.get(event.id) as { dayId: string }).dayId;
    const names = entries
      .filter((entry) => entry.eventId === event.id && (pooled ? entry.poolId === null : entry.bracketSeed === null) && hereOn(entry.personId, entry.person.checkedIn, dayId))
      .map((entry) => entry.person.name)
      .sort((a, b) => a.localeCompare(b));
    const begun = realMatches.some((match) => match.eventId === event.id && (pooled ? match.stage === "pool" : match.stage !== null) && (match.startedAt !== null || match.status === "finished"));
    return { names, canRedraw: !begun };
  };
  const today = ringsOfDay(days.find((day) => day.id === context.current.dayId), tournament.ringCount);
  const [gearHolds, activity, link] = await Promise.all([loadGearHolds(db), loadActivity(db), loadLink(db)]);
  const practiceIds = new Set(rehearsalEvent ? [rehearsalEvent.id] : []);

  const publicDivisions = await loadPublicDivisions(db);
  const sectionList = publicDivisions
    .filter((division) => division.bracket)
    .map((division) => ({
      divisionId: division.id,
      division: division.name,
      sections: bracketSections(division.bracket as NonNullable<typeof division.bracket>).map((section) => ({ key: section.key, label: section.label ?? "the whole bracket" })),
    }));
  const viewNames = {
    divisions: events.map((event) => ({ id: event.id, name: event.name })),
    sections: sectionList.flatMap((item) => item.sections.map((section) => ({ divisionId: item.divisionId, key: section.key, label: section.label }))),
  };
  const deviceRows = devices.map((device) => ({
    id: device.id,
    label: device.label,
    role: device.role,
    ringNumber: device.ringNumber,
    ringNumbers: device.role === "ring" ? device.rings.map((claim) => claim.ringNumber).sort((a, b) => a - b) : [],
    connected: now - deviceSeenAt(device) < DEVICE_ONLINE_MS,
    lastSeenAt: deviceSeenAt(device),
    overviewView: readOverviewView(device.overviewView),
    overviewText: describeOverviewView(readOverviewView(device.overviewView), viewNames),
  }));
  // Screens per ring, and how many of them were heard from lately.
  const claims = new Map<number, { screens: number; connected: number }>();
  for (const device of devices) {
    if (device.role !== "ring") continue;
    for (const claim of device.rings) {
      const count = claims.get(claim.ringNumber) ?? { screens: 0, connected: 0 };
      count.screens += 1;
      if (now - ringSeenAt(claim) < DEVICE_ONLINE_MS) count.connected += 1;
      claims.set(claim.ringNumber, count);
    }
  }

  // A person in a live match on two rings at once means one of the matches
  // has the wrong fighter. A match is live once started and until confirmed.
  const liveRings = new Map<string, { name: string; rings: Set<number> }>();
  for (const match of matches) {
    if (match.status !== "queued" || match.startedAt === null) continue;
    for (const person of [match.red, match.blue]) {
      const seen = liveRings.get(person.id) ?? { name: person.name, rings: new Set<number>() };
      seen.rings.add(match.ring.number);
      liveRings.set(person.id, seen);
    }
  }
  const liveClashes = [...liveRings.values()]
    .filter((seen) => seen.rings.size > 1)
    .map((seen) => `${seen.name} is in a match that has started and not finished on rings ${[...seen.rings].sort((a, b) => a - b).join(" and ")}. One of those matches has the wrong fighter, or a result is waiting to be confirmed.`);

  // Who is listed in a match of each division, for the fighters' entries.
  const matchedIn = new Set(matches.flatMap((match) => [`${match.redFighterId}|${match.eventId}`, `${match.blueFighterId}|${match.eventId}`]));

  const rings: DeskData["rings"] = [];
  for (let number = 1; number <= tournament.ringCount; number++) {
    const onRing = matches.filter((match) => match.ring.number === number);
    const queue = arrangeQueue(
      number,
      onRing.filter((match) => match.status === "queued"),
      live,
      rest,
      dayFilter,
    );
    // The ring at a glance, and Today's counts, leave the rehearsal out.
    const realQueue = arrangeQueue(
      number,
      onRing.filter((match) => match.status === "queued" && !inRehearsal(match)),
      live,
      rest,
      dayFilter,
    );
    const practice = onRing.find((match) => inRehearsal(match)) ?? null;
    const movable = onRing.filter(canBeMoved).map((match) => match.id);
    const against = (match: QueuedRow | null) => (match ? `${match.red.name} against ${match.blue.name}` : null);
    const rows = onRing.map((match) => {
        const finished = match.status === "finished";
        const started = !finished && match.startedAt !== null;
        let status: "waiting" | "next" | "on now" | "finished" = finished ? "finished" : started ? "on now" : "waiting";
        if (status === "waiting" && queue.current?.id === match.id) status = "next";
        let score: { red: number; blue: number } | null = null;
        let call: string | null = null;
        let state: MatchStateKey | null = null;
        let holdSince: number | null = null;
        if (finished) {
          score = { red: match.redScore ?? 0, blue: match.blueScore ?? 0 };
        } else if (match.exchanges.length > 0) {
          const worked = computeMatchState(rulesFromConfig(match.ruleSet.config), match.exchanges.map(toLogEntry));
          if (worked.started) score = worked.score;
          if (worked.call) call = `Final call for ${worked.call.side === "red" ? match.red.name : match.blue.name}`;
          state = deskMatchState(worked, now);
          holdSince = worked.holdSince;
        }
        const busy = queue.busy.get(match.id);
        const resting = queue.rest.get(match.id);
        const gearHold = queue.gear.get(match.id);
        const place = movable.indexOf(match.id);
        const corners = namesOf(divisionLook(tournament, match.event));
        return {
          id: match.id,
          division: match.event.name,
          ...(inRehearsal(match) ? { rehearsal: true } : {}),
          dayId: matchDayId(match.stage, ownDays.get(match.eventId) ?? divisionDays(match.event, days)),
          stage: stageOf(match),
          red: match.red.name,
          blue: match.blue.name,
          corners,
          status,
          waitingFor: busy ? waitingForText(busy) : gearHold ? gearWaitText(gearHold) : resting ? restWaitText(resting) : null,
          restingUntil: !busy && !gearHold && resting ? resting.until : null,
          canPutOnNow: place !== -1 && (place > 0 || resting !== undefined),
          call,
          state,
          holdSince,
          score,
          winner: match.winner,
          ending:
            finished && match.winner
              ? describeFinish(rulesFromConfig(match.ruleSet.config), {
                  reason: (match.endReason ?? "endedEarly") as FinishReason,
                  winner: match.winner as Winner,
                  side: (match.endSide ?? undefined) as Side | undefined,
                }, undefined, corners)
              : null,
          note: match.endNote,
          canRemove: !finished && match.exchanges.length === 0 && match.stage === null,
          canReopen: finished,
          canMove: place !== -1,
          canMoveUp: place > 0,
          canMoveDown: place !== -1 && place < movable.length - 1,
        };
      });
    const count = claims.get(number) ?? { screens: 0, connected: 0 };
    const current = realQueue.current;
    rings.push({
      number,
      inUseToday: today.includes(number),
      status: {
        screens: count.screens,
        connectedScreens: count.connected,
        onNow: current && current.startedAt !== null ? against(current) : null,
        next: current && current.startedAt === null ? against(current) : null,
        waiting: realQueue.rows.filter((match) => match.startedAt === null).length,
        state: (current && rows.find((row) => row.id === current.id)?.state) ?? null,
        ...(practice ? { rehearsal: practice.status === "finished" ? ("finished" as const) : practice.startedAt !== null ? ("on now" as const) : ("waiting" as const) } : {}),
      },
      matches: rows,
    });
  }

  return {
    serverNow: now,
    organiser,
    tournament: {
      name: tournament.name,
      eventCode: tournament.eventCode,
      ringCount: tournament.ringCount,
      overviewPageSeconds: tournament.overviewPageSeconds,
      scorecardSeconds: tournament.scorecardSeconds,
      restSeconds: tournament.restSeconds,
      logo: eventLook(tournament).logo,
      timeZone: tournament.timeZone,
      zone: eventZone(tournament.timeZone),
      hour24: tournament.hour24,
    },
    bracketSections: sectionList,
    days: {
      list: days.map((day) => {
        const onDay = events.filter((event) => {
          const own = ownDays.get(event.id);
          return own?.dayId === day.id || own?.bracketDayId === day.id;
        });
        return {
          id: day.id,
          name: dayName(day, days),
          title: dayTitle(day, days),
          date: day.date,
          dateText: dateText(day.date),
          label: day.label,
          rings: ringsOfDay(day, tournament.ringCount),
          allRings: day.rings.length === 0 || ringsOfDay(day, tournament.ringCount).length === tournament.ringCount,
          hallCloses: day.hallCloses,
          divisions: onDay.length,
          played: realMatches.some((match) => (match.startedAt !== null || match.status === "finished") && matchDayId(match.stage, ownDays.get(match.eventId) ?? divisionDays(match.event, days)) === day.id),
          canRemove: day.id !== FIRST_DAY_ID && days.length > 1,
        };
      }),
      currentId: context.current.dayId,
      how: context.current.how,
      today: context.today,
      gearEachDay: tournament.gearEachDay,
    },
    looks,
    guide: readGuideState(tournament.guideState),
    sinceBackup: resultsSinceBackup(realMatches, readGuideState(tournament.guideState).backupAt),
    websiteLinked: linkReady(link),
    rehearsal: {
      ringsWithResult: [...new Set(matches.filter((match) => match.status === "finished").map((match) => match.ring.number))].sort((a, b) => a - b),
      division: rehearsalEvent ? rehearsalSummary(rehearsalEvent, matches) : null,
    },
    demoLoaded: events.some((event) => event.isDemo) || fighters.some((row) => row.isDemo),
    devices: deviceRows,
    ringClashes: [...claims.entries()]
      .filter(([, count]) => count.screens > 1)
      .map(([number]) => number)
      .sort((a, b) => a - b),
    divisions: events.map((event) => ({
      id: event.id,
      name: event.name,
      ruleSetId: event.ruleSetId,
      ruleSetName: `${event.ruleSet.name} (version ${event.ruleSet.version})`,
      recordingLevel: recordingLevelFor(event.recordingLevel, rulesFromConfig(event.ruleSet.config)),
      format: formatLabel(event.format),
      progress: event.finalAt ? "Final" : event.advancedAt ? "Bracket made" : event._count.pools > 0 ? "Pools drawn" : "Not started",
      hasTargets: rulesFromConfig(event.ruleSet.config).targets.length > 0,
      fighters: event._count.entries,
      checkIn: checkInOn(event.id, (ownDays.get(event.id) as { dayId: string }).dayId),
      checkInDays: Object.fromEntries(
        [...new Set([ownDays.get(event.id)?.dayId, ownDays.get(event.id)?.bracketDayId])].filter((id): id is string => !!id).map((dayId) => [dayId, checkInOn(event.id, dayId)]),
      ),
      dayId: (ownDays.get(event.id) as { dayId: string }).dayId,
      bracketDayId: (ownDays.get(event.id) as { bracketDayId: string }).bracketDayId,
      startTime: event.startTime,
      gearAtRing: gearAtRingOf(event.gearAtRing),
      stageMatches: realMatches.filter((match) => match.eventId === event.id && match.stage !== null).length,
      stageFinished: realMatches.filter((match) => match.eventId === event.id && match.stage !== null && match.status === "finished").length,
      started: event._count.pools > 0 || event.advancedAt !== null,
      run: { ...divisionRun(event, realMatches, publicDivisions), ...drawReadiness(event, checkInOn(event.id, (ownDays.get(event.id) as { dayId: string }).dayId)) },
      matches: event._count.matches,
      arrivedAfterDraw: arrivedAfterDraw(event),
      placeholder: event.id === events[0]?.id && event.name === SETUP_DIVISION_NAME && event._count.entries === 0 && event._count.pools === 0 && event._count.matches === 0,
      isDemo: event.isDemo,
    })),
    ruleSets: ruleSets.map((row) => ({
      id: row.id,
      key: row.key,
      version: row.version,
      name: row.name,
      description: rulesFromConfig(row.config).description,
      builtIn: row.builtIn,
      inUse: row._count.events > 0 || row._count.matches > 0,
    })),
    fighters: fighters.map((row) => ({
      id: row.id,
      name: row.name,
      club: row.club,
      divisions: row.entries.filter((entry) => entry.status === "entered").map((entry) => entry.event.name),
      withdrawn: row.entries.filter((entry) => entry.status !== "entered").map((entry) => entry.event.name),
      tier: row.entries.find((entry) => entry.status === "entered" && entry.tier)?.tier ?? null,
      hemaRatingsId: row.hemaRatingsId,
      ratingsConsent: row.ratingsConsent,
      noPhotos: row.noPhotos,
      checkedIn: row.checkedIn,
      dayIds: [
        ...new Set(
          row.entries
            .filter((entry) => entry.status === "entered")
            .flatMap((entry) => {
              const own = ownDays.get(entry.eventId) ?? divisionDays(entry.event, days);
              return [own.dayId, own.bracketDayId];
            }),
        ),
      ],
      checkedInDays: days.filter((day) => hereOn(row.id, row.checkedIn, day.id)).map((day) => day.id),
      isDemo: row.isDemo,
      inMatches: row._count.redMatches + row._count.blueMatches > 0,
      entries: row.entries.map((entry) => ({
        divisionId: entry.eventId,
        status: entry.status === "entered" ? ("entered" as const) : ("withdrawn" as const),
        locked: entry.poolId !== null || entry.bracketSlot !== null || matchedIn.has(`${row.id}|${entry.eventId}`),
      })),
    })),
    liveClashes,
    gearHolds: gearHolds.map((hold) => (practiceIds.has(hold.divisionId) ? { ...hold, rehearsal: true } : hold)),
    activity,
    rings,
  };
}

// How the rehearsal division stands on each ring, for the guide and its
// page.
function rehearsalSummary(event: { id: string; name: string }, matches: readonly QueuedRow[]): NonNullable<DeskData["rehearsal"]["division"]> {
  const own = matches.filter((match) => match.eventId === event.id).sort((a, b) => a.ring.number - b.ring.number);
  const rings = own.map((match) => ({
    number: match.ring.number,
    status: match.status === "finished" ? ("finished" as const) : match.startedAt !== null ? ("on now" as const) : ("waiting" as const),
    red: match.red.name,
    blue: match.blue.name,
  }));
  return { id: event.id, name: event.name, rings, onNow: rings.filter((ring) => ring.status === "on now").map((ring) => ring.number) };
}

// Who would go into a division's draw now, from its check-in counts on the
// day of its pools: the same rule as the draw itself (leftOutOf in
// divisions.ts), counted rather than listed.
function drawReadiness(
  event: { drawNeedsCheckIn: boolean; gearAtRing: string },
  counts: { entered: number; checkedIn: number; gearPassed: number },
): Pick<DeskData["divisions"][number]["run"], "drawNeedsCheckIn" | "ready" | "notCheckedIn" | "gearToPass"> {
  if (!event.drawNeedsCheckIn) return { drawNeedsCheckIn: false, ready: counts.entered, notCheckedIn: 0, gearToPass: 0 };
  const notCheckedIn = Math.max(0, counts.entered - counts.checkedIn);
  const gearToPass = gearAtRingOf(event.gearAtRing) === "none" ? Math.max(0, counts.checkedIn - counts.gearPassed) : 0;
  return { drawNeedsCheckIn: true, ready: Math.max(0, counts.entered - notCheckedIn - gearToPass), notCheckedIn, gearToPass };
}

// How far one division has got, step by step, for the guide.
function divisionRun(
  event: { id: string; format: string; gearAtRing: string; advancedAt: Date | null; finalAt: Date | null; _count: { pools: number } },
  matches: QueuedRow[],
  shown: { id: string; placings: unknown[] | null }[],
): Omit<DeskData["divisions"][number]["run"], "drawNeedsCheckIn" | "ready" | "notCheckedIn" | "gearToPass"> {
  const own = matches.filter((match) => match.eventId === event.id);
  const pools = own.filter((match) => match.stage === "pool" || match.stage === "tiebreak");
  const poolMatchesMade = own.some((match) => match.stage === "pool");
  const format = formatOf(event.format);
  const mode = gearAtRingOf(event.gearAtRing);
  const toCheck = new Set<string>();
  if (mode !== "none") {
    for (const match of own) {
      if (match.status !== "queued" || match.startedAt !== null) continue;
      for (const person of [match.red, match.blue]) {
        const entry = person.entries.find((item) => item.eventId === event.id) ?? null;
        if (sideNeedsCheck(mode, entry)) toCheck.add(person.id);
      }
    }
  }
  return {
    format,
    pooled: hasPools(format),
    bracketed: hasBracket(format),
    finalPool: hasFinalPool(format),
    started: event._count.pools > 0 || event.advancedAt !== null,
    poolsDrawn: event._count.pools > 0,
    poolMatchesMade,
    poolsComplete: poolMatchesMade && pools.every((match) => match.status === "finished"),
    advanced: event.advancedAt !== null,
    complete: (shown.find((item) => item.id === event.id)?.placings ?? null) !== null,
    final: event.finalAt !== null,
    finalAt: event.finalAt?.getTime() ?? null,
    gearToCheck: toCheck.size,
  };
}

// Ticks, skips or takes back one step of the "Next step" guide.
export async function changeGuideStep(db: Db, stepId: string, change: GuideChange): Promise<string> {
  const tournament = await requireTournament(db);
  const next = changeGuide(readGuideState(tournament.guideState), stepId, change);
  await db.tournament.update({ where: { id: TOURNAMENT_ID }, data: { guideState: JSON.stringify(next) } });
  return change === "tick" ? "Marked as done." : change === "skip" ? "Skipped. It stays in the list if you want it later." : "Back in the list.";
}

// Remembers that a division's results, or a backup, were downloaded, or
// the event report for the developers was downloaded or opened, for the
// guide's last steps. Never stops the download.
export async function noteDownload(db: Db, what: { results: string } | { backup: true } | { report: true }, at = Date.now()): Promise<void> {
  try {
    const tournament = await getTournament(db);
    if (!tournament) return;
    const state = readGuideState(tournament.guideState);
    const next: GuideState =
      "backup" in what ? { ...state, backupAt: at } : "report" in what ? { ...state, reportAt: at } : { ...state, results: { ...state.results, [what.results]: at } };
    await db.tournament.update({ where: { id: TOURNAMENT_ID }, data: { guideState: JSON.stringify(next) } });
  } catch {
    // The guide only asks again.
  }
}

// Real results confirmed after the last backup (see DeskData.sinceBackup).
export function resultsSinceBackup(
  matches: readonly { status: string; finishedAt: Date | null; isDemo: boolean }[],
  backupAt: number | null,
): DeskData["sinceBackup"] {
  const times = matches
    .filter((match) => match.status === "finished" && !match.isDemo && match.finishedAt !== null)
    .map((match) => (match.finishedAt as Date).getTime())
    .filter((at) => backupAt === null || at > backupAt);
  return times.length === 0 ? null : { results: times.length, firstAt: Math.min(...times) };
}

// What a match not yet confirmed is in that the desk should know about,
// most important first: a medical hold, a result to confirm, sudden death,
// overtime, time up, or a final call out before it starts. "now" is on the
// server's clock, for a clock still running.
export function deskMatchState(state: MatchState, now: number): MatchStateKey | null {
  if (!state.started) return state.call ? "finalCall" : null;
  let elapsed = state.clock.elapsedMs;
  if (state.clock.running && state.clock.anchorAt !== null) elapsed += Math.max(0, now - state.clock.anchorAt);
  const timeUp = state.clockLimitMs !== null && elapsed >= state.clockLimitMs;
  return matchStateOf({ onHold: state.onHold, phase: state.phase, finishText: state.finish ? "finished" : null, timeUp });
}

// A confirmed result in the words the public screens use (resultWords in
// src/lib/live-view.ts): "Kaveh Darzi beat Linnea Storm 9 to 1", "Thea
// Cinderthorn beat Nell Embermere by forfeit", "Ines Carvalho beat Rowan
// Pike 5 to 4 (sudden death)".
export function activityResult(match: {
  red: { name: string };
  blue: { name: string };
  redScore: number | null;
  blueScore: number | null;
  winner: string | null;
  endReason: string | null;
}): string {
  const winner = match.winner as Winner | null;
  if (winner !== "red" && winner !== "blue" && winner !== "draw" && winner !== "doubleLoss") return `${match.red.name} against ${match.blue.name}, result confirmed`;
  const reason = (match.endReason ?? "endedEarly") as FinishReason;
  const { line, tag } = resultWords({ red: { id: "", club: "", name: match.red.name }, blue: { id: "", club: "", name: match.blue.name }, score: { red: match.redScore ?? 0, blue: match.blueScore ?? 0 }, winner, reason });
  if (reason === "forfeit") return `${line} by forfeit`;
  return tag ? `${line} (${tag.charAt(0).toLowerCase()}${tag.slice(1)})` : line;
}

// What happened lately at the event, newest first, for the desk's "Recent
// activity": results confirmed, people checked in, gear checks, final calls
// and matches a ring started before a fighter's rest was over. Only for the
// organiser: it may name a gear problem. The rehearsal is left out: its
// page shows how each ring is getting on.
async function loadActivity(db: Db, limit = 8): Promise<DeskData["activity"]> {
  const [results, arrivals, checks, calls, early] = await Promise.all([
    db.match.findMany({
      where: { status: "finished", finishedAt: { not: null }, ...REAL_MATCH },
      orderBy: { finishedAt: "desc" },
      take: limit,
      include: { red: { select: { name: true } }, blue: { select: { name: true } }, ring: { select: { number: true } } },
    }),
    db.person.findMany({ where: { checkedIn: true, checkedInAt: { not: null }, ...REAL_PERSON }, orderBy: { checkedInAt: "desc" }, take: limit, select: { name: true, checkedInAt: true } }),
    db.gearCheck.findMany({ where: { entry: REAL_ENTRY }, orderBy: { at: "desc" }, take: limit, include: { entry: { include: { person: { select: { name: true } } } } } }),
    db.exchange.findMany({
      where: { kind: "call_start", match: REAL_MATCH },
      orderBy: { occurredAt: "desc" },
      take: limit,
      include: { match: { include: { red: { select: { name: true } }, blue: { select: { name: true } }, ring: { select: { number: true } } } } },
    }),
    db.match.findMany({
      where: { restWaivedRing: { not: null }, restWaivedAt: { not: null }, ...REAL_MATCH },
      orderBy: { restWaivedAt: "desc" },
      take: limit,
      select: { restWaivedRing: true, restWaivedAt: true, red: { select: { name: true } }, blue: { select: { name: true } } },
    }),
  ]);
  const items: DeskData["activity"] = [];
  for (const match of early) {
    items.push({ at: match.restWaivedAt?.getTime() ?? 0, kind: "restWaived", text: `Ring ${match.restWaivedRing} started ${match.red.name} against ${match.blue.name} before the rest was over` });
  }
  for (const match of results) {
    items.push({ at: match.finishedAt?.getTime() ?? 0, kind: "result", text: `Ring ${match.ring.number}: ${activityResult(match)}` });
  }
  for (const person of arrivals) items.push({ at: person.checkedInAt?.getTime() ?? 0, kind: "checkIn", text: `${person.name} checked in` });
  for (const check of checks) {
    const bad = ["needsFixing", "noSticker", "ringFailed"].includes(check.result);
    const what =
      check.result === "sticker"
        ? "sticker seen"
        : check.result === "noSticker"
          ? "no sticker, sent to the gear table"
          : check.result === "ringFailed"
            ? "gear failed, sent to the gear table"
            : check.result === "needsFixing"
              ? "gear needs fixing"
              : check.result === "notYet"
                ? "gear set to not checked yet"
                : "gear passed";
    items.push({ at: check.at.getTime(), kind: bad ? "gearProblem" : "gear", text: `${check.entry.person.name}: ${what} (${check.place.toLowerCase()})` });
  }
  for (const call of calls) {
    try {
      const side = (JSON.parse(call.data) as { side?: string }).side;
      const name = side === "red" ? call.match.red.name : call.match.blue.name;
      items.push({ at: call.occurredAt.getTime(), kind: "call", text: `Final call for ${name} on ring ${call.match.ring.number}` });
    } catch {
      // A call that cannot be read is left out of the list.
    }
  }
  return items.sort((a, b) => b.at - a.at).slice(0, limit);
}
