// Running a division from the desk: its format, the pool draw, the pool
// matches, who advances, the bracket, the placings and the results file.
//
// The sums (the draw, the running order, the tables, the seeding, the
// bracket) are plain functions in src/lib/tournament. This file checks that
// a step is allowed, saves what it changes, and puts together what the
// division page shows.
import crypto from "node:crypto";
import { GEAR_AT_RING, gearAtRingOf, type GearAtRing } from "@/lib/gear-at-ring";
import { GEAR_LINE_MAX, GEAR_LINES_MAX, gearStatusOf, leftOutReason, readGearChecklist, withdrawReasonLabel, writeGearChecklist, type GearStatus } from "@/lib/check-in";
import { describeFinish } from "@/lib/scoring/describe";
import type { Look } from "@/lib/look";
import { divisionLook, namesOf } from "./looks";
import type { RecordingLevel, RuleSet } from "@/lib/scoring/ruleset-schema";
import type { FinishReason, Side, Winner } from "@/lib/scoring/score";
import type { PublicBracket, PublicBracketMatch, PublicBracketSide, PublicDivision, PublicFighter, PublicPlacing, PublicPool, PublicTableRow } from "@/lib/public-types";
import { seedDirect, type OpenTie } from "@/lib/tournament/advancement";
import { BRONZE_KEY, bracketSize, layoutBracket, roundHeading, type BracketCell, type BracketView } from "@/lib/tournament/bracket";
import { describeRingPlan, readRingPlan, writeRingPlan, type BracketRingPlan } from "@/lib/tournament/bracket-rings";
import { bracketTypeOf, type BracketType } from "@/lib/tournament/division";
import {
  GRAND_FINAL_KEY,
  RESET_KEY,
  droppingRoundOf,
  dropOrder,
  losersMatchCount,
  losersRoundCount,
  partKey,
  partRoundHeading,
  type DoubleCell,
  type DoubleView,
} from "@/lib/tournament/double-elimination";
import {
  ADVANCE_MODES,
  BRACKET_TYPES,
  FORMATS,
  advanceModeOf,
  advancesFromPools,
  describeAdvance,
  formatLabel,
  formatOf,
  hasFinalPool,
  hasPools,
  hasSecondStage,
  isFormat,
  isRoundRobin,
  type AdvanceMode,
  type FormatId,
} from "@/lib/tournament/formats";
import { POOL_SIZE, ROUND_ROBIN, clubmateNotes, describeSizes, drawPools, drawProblem, matchesInPool, poolCountForSize, poolName, roundRobinWords, type DrawEntrant } from "@/lib/tournament/pools";
import { criterionInfo, describeRanking, type LastResort } from "@/lib/tournament/ranking";
import { buildResultsCsv, resultsFileName, type ResultsFile } from "@/lib/tournament/results-csv";
import { dateText, dayName, matchDayId, readRings } from "@/lib/event-days";
import { roundRobin } from "@/lib/tournament/round-robin";
import { FINAL_POOL_NAME } from "@/lib/tournament/stage";
import { formatValue, type StandingRow } from "@/lib/tournament/standings";
import { NO_MATCH_TEXT, bracketNoteSentence, cutSentence, dropText, fromText, listNames, losersFromText, placedBy, tieSentence } from "@/lib/tournament/words";
import { getTournament } from "./auth";
import { keyOfRow, makeBracketMatches } from "./bracket-matches";
import type { Db, DbOrTx } from "./db";
import { computeRow, divisionDayOf, divisionInclude, entryOnDay, labelOf, loadDivision, matchStatus, talliesFor, type DivisionMatchRow, type DivisionRow, type LoadedDivision } from "./division-data";
import { HttpError } from "./http";
import { REAL_DIVISION, REAL_PERSON } from "./rehearsal-filter";
import { loadRingPicks, recordingLevelFor } from "./ring-state";
import { markBracketNext } from "@/lib/bracket-next";
import { recordingChoices, type RecordingChoice } from "@/lib/scoring/recording-words";
import { readChanges, settleWithdrawnMatches } from "./withdrawn-matches";

export const ADVANCE_COUNT = { min: 1, max: 128 };
// Minutes a match is planned to take, before any has finished.
export const MATCH_MINUTES = { min: 1, max: 30 };
// The highest ring number any event can have, for reading a stored plan
// where the event's own ring count is not to hand.
const MAX_RING_NUMBER = 99;
export const SEED_NUMBER = { min: 1, max: 999 };

const LOCKED =
  "The pools are locked because a pool match has started. People cannot be moved and the pools cannot be drawn again, because results already depend on who is in which pool.";

// A six figure number, easy to read out and type back in.
export function newDrawNumber(): number {
  return crypto.randomInt(100_000, 1_000_000);
}

// A number that is always the same for the same division, used for the
// random part of a bracket's seeding until the organiser draws again.
function steadyNumber(text: string): number {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index++) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return 100_000 + ((hash >>> 0) % 900_000);
}

async function requireTournament(db: DbOrTx) {
  const tournament = await getTournament(db);
  if (!tournament) throw new HttpError(409, "The event has not been set up yet.");
  return tournament;
}

async function requireRing(db: DbOrTx, ringNumber: number) {
  const tournament = await requireTournament(db);
  if (!Number.isInteger(ringNumber) || ringNumber < 1 || ringNumber > tournament.ringCount) {
    throw new HttpError(400, `There is no ring ${ringNumber}. This event has ${tournament.ringCount === 1 ? "1 ring" : `${tournament.ringCount} rings`}.`);
  }
  const ring = await db.ring.findUnique({ where: { tournamentId_number: { tournamentId: tournament.id, number: ringNumber } } });
  if (!ring) throw new HttpError(400, `There is no ring ${ringNumber}.`);
  return ring;
}

const entered = (row: DivisionRow) => row.entries.filter((entry) => entry.status === "entered");

// Why each person entered in the division is left out of the draw, when the
// division wants people checked in with their gear passed. Empty when it
// does not.
function leftOutOf(row: DivisionRow): { id: string; name: string; reason: string }[] {
  if (!row.drawNeedsCheckIn) return [];
  const { dayId } = divisionDayOf(row);
  return entered(row)
    .map((entry) => {
      const here = entryOnDay(row, entry, dayId);
      return { id: entry.personId, name: entry.person.name, reason: leftOutReason(here, { ...entry, gearStatus: here.gearStatus }, { gearAtRing: gearAtRingOf(row.gearAtRing) !== "none" }) };
    })
    .filter((item): item is { id: string; name: string; reason: string } => item.reason !== null)
    .sort((a, b) => a.name.localeCompare(b.name));
}

// People entered after the pools were drawn (or, with no pools, the bracket
// made) who are not in them: those checked in on the division's day
// ("arrived") and those not ("missing"), each in name order. Empty before
// the draw.
export function outsideTheDraw(row: DivisionRow, computed: { poolsDrawn: boolean; advanced: boolean }): { arrived: { id: string; name: string }[]; missing: { id: string; name: string }[] } {
  const pooled = hasPools(formatOf(row.format));
  const drawn = pooled ? computed.poolsDrawn : computed.advanced;
  const arrived: { id: string; name: string }[] = [];
  const missing: { id: string; name: string }[] = [];
  if (!drawn) return { arrived, missing };
  for (const entry of entered(row)) {
    if (pooled ? entry.poolId !== null : entry.bracketSeed !== null) continue;
    (entryOnDay(row, entry).checkedIn ? arrived : missing).push({ id: entry.personId, name: entry.person.name });
  }
  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);
  return { arrived: arrived.sort(byName), missing: missing.sort(byName) };
}

// The people who go into the draw (or the bracket, with no pools): everyone
// entered, or only those checked in with their gear passed for this
// division, as the division's switch says.
function drawable(row: DivisionRow) {
  const out = new Set(leftOutOf(row).map((item) => item.id));
  return entered(row).filter((entry) => !out.has(entry.personId));
}

// ---------------------------------------------------------------------------
// Format and seeds
// ---------------------------------------------------------------------------

export async function setDivisionFormat(
  db: Db,
  eventId: string,
  input: {
    format?: string;
    bracketType?: string;
    bracketReset?: boolean;
    bronzeMatch?: boolean;
    advanceMode?: string;
    advanceCount?: number;
    spreadClubs?: boolean;
    separatePools?: boolean;
    poolSize?: number;
  },
): Promise<void> {
  await db.$transaction(async (tx) => {
    const { row, computed } = await loadDivision(tx, eventId);
    if (row.finalAt) throw new HttpError(409, "This division has been marked final. Take that back first if something needs to change.");
    const data: {
      format?: string;
      bracketType?: string;
      bracketReset?: boolean;
      bronzeMatch?: boolean;
      advanceMode?: string;
      advanceCount?: number;
      spreadClubs?: boolean;
      separatePools?: boolean;
      poolSize?: number;
    } = {};
    // The organiser's switches for keeping people apart. They only affect
    // the next draw or the next bracket, so they can change at any time.
    if (input.spreadClubs !== undefined && input.spreadClubs !== row.spreadClubs) data.spreadClubs = input.spreadClubs;
    if (input.separatePools !== undefined && input.separatePools !== row.separatePools) data.separatePools = input.separatePools;
    // About how many in each pool: only where the next draw starts from.
    if (input.poolSize !== undefined && input.poolSize !== row.poolSize) {
      if (!Number.isInteger(input.poolSize) || input.poolSize < POOL_SIZE.min || input.poolSize > POOL_SIZE.max) {
        throw new HttpError(400, `The number of people in a pool must be from ${POOL_SIZE.min} to ${POOL_SIZE.max}.`);
      }
      data.poolSize = input.poolSize;
    }

    if (input.format !== undefined && input.format !== row.format) {
      if (!isFormat(input.format)) throw new HttpError(400, "Choose one of the formats listed.");
      if (computed.poolsDrawn) throw new HttpError(409, "The pools have been drawn, so the format cannot change. Discard the pools first.");
      if (computed.advanced) throw new HttpError(409, "The bracket has been made, so the format cannot change. Take the bracket back first.");
      data.format = input.format;
    }
    if (input.advanceMode !== undefined || input.advanceCount !== undefined) {
      const mode = input.advanceMode ?? row.advanceMode;
      const count = input.advanceCount ?? row.advanceCount;
      if (mode !== row.advanceMode || count !== row.advanceCount) {
        if (!ADVANCE_MODES.some((item) => item.id === mode)) throw new HttpError(400, "Choose how many advance: a number overall, or a number from each pool.");
        if (!Number.isInteger(count) || count < ADVANCE_COUNT.min || count > ADVANCE_COUNT.max) {
          throw new HttpError(400, `The number that advance must be from ${ADVANCE_COUNT.min} to ${ADVANCE_COUNT.max}.`);
        }
        const nextFormat = input.format !== undefined && isFormat(input.format) ? input.format : formatOf(row.format);
        if (hasFinalPool(nextFormat) && mode === "overall" && (count < 2 || count > ROUND_ROBIN.max)) {
          throw new HttpError(400, `From 2 to ${ROUND_ROBIN.max} people can go through to a final pool, because all its matches are fought on one ring.`);
        }
        if (computed.advanced) throw new HttpError(409, "The bracket has been made, so who advances cannot change. Take the bracket back first.");
        data.advanceMode = mode;
        data.advanceCount = count;
      }
    }
    if (input.bracketType !== undefined && input.bracketType !== row.bracketType) {
      if (input.bracketType !== "single" && input.bracketType !== "double") throw new HttpError(400, "Choose single or double elimination.");
      if (computed.advanced) throw new HttpError(409, "The bracket has been made, so its kind cannot change. Take the bracket back first.");
      data.bracketType = input.bracketType;
    }
    if (input.bracketReset !== undefined && input.bracketReset !== row.bracketReset) {
      if (row.matches.some((match) => match.bracketPart === "grandFinal")) {
        throw new HttpError(409, "The grand final has already been listed, so the second grand final can no longer be switched on or off.");
      }
      data.bracketReset = input.bracketReset;
    }
    if (input.bronzeMatch !== undefined && input.bronzeMatch !== row.bronzeMatch) {
      const decided = row.matches.some((match) => match.stage === "bronze" || (match.stage === "bracket" && match.round === 2));
      if (decided) throw new HttpError(409, "The final has already been listed, so the bronze match can no longer be added or taken away.");
      data.bronzeMatch = input.bronzeMatch;
    }
    if (Object.keys(data).length === 0) return;
    await tx.event.update({ where: { id: eventId }, data });
    if (data.bronzeMatch !== undefined && computed.advanced) await makeBracketMatches(tx, eventId);
  });
}

// The division's check-in settings: whether the draw takes only people who
// are checked in with their gear passed, the gear checklist (one line each,
// empty for the standard list), and the minutes a match is planned to take.
// They can change at any time: the draw switch only affects the next draw.
export async function setDivisionCheckIn(
  db: Db,
  eventId: string,
  input: { drawNeedsCheckIn?: boolean; gearChecklist?: string[]; matchMinutes?: number; gearAtRing?: string },
): Promise<void> {
  const row = await db.event.findUnique({ where: { id: eventId } });
  if (!row) throw new HttpError(404, "That division no longer exists.");
  const data: { drawNeedsCheckIn?: boolean; gearChecklist?: string; matchMinutes?: number; gearAtRing?: GearAtRing } = {};
  if (input.drawNeedsCheckIn !== undefined) data.drawNeedsCheckIn = input.drawNeedsCheckIn;
  if (input.gearAtRing !== undefined) {
    if (!(GEAR_AT_RING as readonly string[]).includes(input.gearAtRing)) throw new HttpError(400, "Choose one of the ways to check gear at the ring.");
    data.gearAtRing = input.gearAtRing as GearAtRing;
  }
  if (input.gearChecklist !== undefined) {
    if (input.gearChecklist.length > GEAR_LINES_MAX) throw new HttpError(400, `A checklist can have up to ${GEAR_LINES_MAX} lines.`);
    if (input.gearChecklist.some((line) => line.trim().length > GEAR_LINE_MAX)) throw new HttpError(400, `Keep each line of the checklist to ${GEAR_LINE_MAX} letters or fewer.`);
    data.gearChecklist = writeGearChecklist(input.gearChecklist);
  }
  if (input.matchMinutes !== undefined) {
    if (!Number.isInteger(input.matchMinutes) || input.matchMinutes < MATCH_MINUTES.min || input.matchMinutes > MATCH_MINUTES.max) {
      throw new HttpError(400, `Minutes per match must be a whole number from ${MATCH_MINUTES.min} to ${MATCH_MINUTES.max}.`);
    }
    data.matchMinutes = input.matchMinutes;
  }
  if (Object.keys(data).length > 0) await db.event.update({ where: { id: eventId }, data });
}

// Gives a person a seed number in this division, or takes it away (null).
export async function setEntrySeed(db: Db, eventId: string, personId: string, seed: number | null): Promise<void> {
  await db.$transaction(async (tx) => {
    const { row, computed } = await loadDivision(tx, eventId);
    if (computed.poolsDrawn) throw new HttpError(409, "The pools have been drawn, so seed numbers can no longer change. Discard the pools first.");
    if (computed.advanced) throw new HttpError(409, "The bracket has been made, so seed numbers can no longer change.");
    const entry = row.entries.find((item) => item.personId === personId && item.status === "entered");
    if (!entry) throw new HttpError(404, "That person is not entered in this division.");
    if (seed !== null) {
      if (!Number.isInteger(seed) || seed < SEED_NUMBER.min || seed > SEED_NUMBER.max) {
        throw new HttpError(400, `A seed number is a whole number from ${SEED_NUMBER.min} to ${SEED_NUMBER.max}. 1 is the strongest.`);
      }
      const taken = row.entries.find((item) => item.seed === seed && item.personId !== personId && item.status === "entered");
      if (taken) throw new HttpError(409, `Seed ${seed} is already given to ${taken.person.name}. Give each seed number to one person.`);
    }
    await tx.entry.update({ where: { id: entry.id }, data: { seed } });
  });
}

// ---------------------------------------------------------------------------
// Drawing pools
// ---------------------------------------------------------------------------

export interface DrawPreview {
  drawNumber: number;
  poolCount: number;
  // "4 pools: 2 of 5 and 2 of 4".
  sizes: string;
  pools: { number: number; name: string; members: { id: string; name: string; club: string; seed: number | null }[] }[];
  // Where clubmates had to share a pool.
  notes: string[];
  // People entered in the division who are not in this draw, and why: not
  // checked in, or their gear has not passed.
  leftOut: { id: string; name: string; reason: string }[];
}

function drawFrom(row: DivisionRow, asked: number, drawNumber: number): DrawPreview {
  const people = drawable(row);
  // A round robin is always one pool, of everyone, up to ROUND_ROBIN.max.
  const roundRobinFormat = isRoundRobin(formatOf(row.format));
  const poolCount = roundRobinFormat ? 1 : asked;
  if (roundRobinFormat && people.length > ROUND_ROBIN.max) throw new HttpError(400, roundRobinWords(people.length, { minutes: row.matchMinutes }).text);
  const problem = drawProblem(people.length, poolCount);
  if (problem) throw new HttpError(400, problem);
  const entrants: DrawEntrant[] = people.map((entry) => ({ id: entry.personId, club: entry.person.club, seed: entry.seed }));
  const byId = new Map(people.map((entry) => [entry.personId, entry]));
  const pools = drawPools(entrants, poolCount, drawNumber, { spreadClubs: row.spreadClubs }).map((ids, index) => ({
    number: index + 1,
    name: poolName(index + 1),
    members: ids.map((id) => {
      const entry = byId.get(id);
      return { id, name: entry?.person.name ?? "", club: entry?.person.club ?? "", seed: entry?.seed ?? null };
    }),
  }));
  return {
    drawNumber,
    poolCount,
    sizes: describeSizes(pools.map((pool) => pool.members.length)),
    pools,
    // With clubmates not spread, nobody is told where they share a pool.
    notes: row.spreadClubs ? clubmateNotes(pools.map((pool) => pool.members)) : [],
    leftOut: leftOutOf(row),
  };
}

function checkCanDraw(loaded: LoadedDivision): void {
  const { row, computed } = loaded;
  if (!hasPools(formatOf(row.format))) throw new HttpError(409, "This division is elimination only, so it has no pools. Change its format first if you want pools.");
  if (computed.advanced) throw new HttpError(409, "The bracket has been made from these pools, so they cannot be drawn again.");
  if (computed.poolsLocked) throw new HttpError(409, LOCKED);
}

// Works out a draw and saves nothing. With no draw number it makes a new
// one, which is how "draw again" gives a different draw. With a draw number
// it shows that draw again.
export async function previewDraw(
  db: Db,
  eventId: string,
  input: { poolCount?: number; poolSize?: number; drawNumber?: number },
): Promise<DrawPreview> {
  const loaded = await loadDivision(db, eventId);
  checkCanDraw(loaded);
  const people = drawable(loaded.row).length;
  const poolCount = input.poolCount ?? (input.poolSize !== undefined ? poolCountForSize(people, input.poolSize) : 0);
  return drawFrom(loaded.row, poolCount, input.drawNumber ?? newDrawNumber());
}

// Saves a draw. It is worked out again here from the same draw number, so
// what is saved is exactly what the organiser was shown.
export async function acceptDraw(db: Db, eventId: string, input: { poolCount: number; drawNumber: number; expect?: string[][] }): Promise<void> {
  await db.$transaction(async (tx) => {
    const loaded = await loadDivision(tx, eventId);
    checkCanDraw(loaded);
    const { row, computed } = loaded;
    const draw = drawFrom(row, input.poolCount, input.drawNumber);
    if (input.expect && JSON.stringify(input.expect) !== JSON.stringify(draw.pools.map((pool) => pool.members.map((member) => member.id)))) {
      throw new HttpError(409, "The list of people in this draw changed after it was shown (someone was entered, withdrawn or checked in). Look at the draw again before accepting it.");
    }
    const tournament = await requireTournament(tx);
    const oldRings = new Map(row.pools.map((pool) => [pool.number, pool.ringNumber]));
    const hadMatches = computed.poolMatchesMade;

    await tx.match.deleteMany({ where: { eventId, stage: { in: ["pool", "tiebreak"] } } });
    await tx.entry.updateMany({ where: { eventId }, data: { poolId: null, poolPosition: null, lots: null } });
    await tx.pool.deleteMany({ where: { eventId } });
    // The rings chosen for the division on the Schedule page, or every ring.
    const chosen = readRings(row.scheduleRings).filter((number) => number <= tournament.ringCount);
    for (const pool of draw.pools) {
      // A pool keeps the ring it had. A new pool takes the rings in turn.
      const turn = chosen.length > 0 ? chosen[(pool.number - 1) % chosen.length] : ((pool.number - 1) % tournament.ringCount) + 1;
      const ringNumber = Math.min(oldRings.get(pool.number) ?? turn, tournament.ringCount);
      const created = await tx.pool.create({ data: { eventId, number: pool.number, ringNumber } });
      for (const [index, member] of pool.members.entries()) {
        await tx.entry.update({ where: { eventId_personId: { eventId, personId: member.id } }, data: { poolId: created.id, poolPosition: index + 1 } });
      }
    }
    await tx.event.update({ where: { id: eventId }, data: { drawSeed: input.drawNumber } });
    if (hadMatches) await putPoolMatchesOnRings(tx, eventId);
  }, { timeout: 60_000 });
}

// Throws the pools away, with their matches, so the division can be drawn
// afresh or change format. Only before any pool match has started.
export async function discardPools(db: Db, eventId: string): Promise<void> {
  await db.$transaction(async (tx) => {
    const loaded = await loadDivision(tx, eventId);
    if (!loaded.computed.poolsDrawn) return;
    if (loaded.computed.advanced) throw new HttpError(409, "The bracket has been made from these pools, so they cannot be discarded.");
    if (loaded.computed.poolsLocked) throw new HttpError(409, LOCKED);
    await tx.match.deleteMany({ where: { eventId, stage: { in: ["pool", "tiebreak"] } } });
    await tx.entry.updateMany({ where: { eventId }, data: { poolId: null, poolPosition: null, lots: null } });
    await tx.pool.deleteMany({ where: { eventId } });
  });
}

// Moves one person to another pool. Only before any pool match has started.
// If the pool matches are already on the rings they are made again, at the
// end of each ring's list.
export async function movePoolMember(db: Db, eventId: string, personId: string, toPoolNumber: number): Promise<void> {
  await db.$transaction(async (tx) => {
    const loaded = await loadDivision(tx, eventId);
    const { row, computed } = loaded;
    if (computed.advanced) throw new HttpError(409, "The bracket has been made from these pools, so nobody can be moved.");
    if (computed.poolsLocked) throw new HttpError(409, LOCKED);
    const entry = row.entries.find((item) => item.personId === personId && item.poolId !== null);
    if (!entry || !entry.pool) throw new HttpError(404, "That person is not in a pool in this division.");
    const target = row.pools.find((pool) => pool.number === toPoolNumber);
    if (!target) throw new HttpError(400, "There is no pool with that letter.");
    if (target.id === entry.poolId) throw new HttpError(400, `${entry.person.name} is already in ${poolName(target.number)}.`);
    const from = computed.pools.find((pool) => pool.number === entry.pool?.number);
    if (from && from.members.length <= 2) {
      throw new HttpError(409, `${poolName(from.number)} would be left with one person. A pool needs at least two.`);
    }
    const into = computed.pools.find((pool) => pool.number === target.number);
    await tx.entry.update({ where: { id: entry.id }, data: { poolId: target.id, poolPosition: (into?.members.length ?? 0) + 1 } });
    // Close the gap they left.
    const left = (from?.members ?? []).filter((id) => id !== personId);
    for (const [index, id] of left.entries()) {
      await tx.entry.update({ where: { eventId_personId: { eventId, personId: id } }, data: { poolPosition: index + 1 } });
    }
    if (computed.poolMatchesMade) {
      await tx.match.deleteMany({ where: { eventId, stage: { in: ["pool", "tiebreak"] } } });
      await putPoolMatchesOnRings(tx, eventId);
    }
  });
}

// Chooses the ring a pool's matches are fought on. Matches of the pool that
// are still waiting go to the end of that ring's list, in their order.
export async function setPoolRing(db: Db, eventId: string, poolNumber: number, ringNumber: number): Promise<void> {
  await db.$transaction(async (tx) => {
    const { row } = await loadDivision(tx, eventId);
    const pool = row.pools.find((item) => item.number === poolNumber);
    if (!pool) throw new HttpError(404, "There is no pool with that letter.");
    const ring = await requireRing(tx, ringNumber);
    if (pool.ringNumber === ringNumber) return;
    await tx.pool.update({ where: { id: pool.id }, data: { ringNumber } });
    const waiting = row.matches
      .filter((match) => match.poolId === pool.id && matchStatus(match) === "waiting" && match.ringId !== ring.id)
      .sort((a, b) => (a.slot ?? 0) - (b.slot ?? 0));
    const last = await tx.match.findFirst({ where: { ringId: ring.id }, orderBy: { position: "desc" } });
    let position = last?.position ?? 0;
    for (const match of waiting) {
      position += 1;
      await tx.match.update({ where: { id: match.id }, data: { ringId: ring.id, position } });
    }
  });
}

// ---------------------------------------------------------------------------
// Pool matches
// ---------------------------------------------------------------------------

// Makes every pool's matches and adds them to the end of each pool's ring,
// in round order. Pools that share a ring take turns round by round.
async function putPoolMatchesOnRings(tx: DbOrTx, eventId: string): Promise<number> {
  const { row, computed } = await loadDivision(tx, eventId);
  const tournament = await requireTournament(tx);
  interface Wanted {
    poolId: string;
    poolNumber: number;
    ringNumber: number;
    round: number;
    slot: number;
    red: string;
    blue: string;
  }
  const wanted: Wanted[] = [];
  for (const pool of computed.pools) {
    const saved = row.pools.find((item) => item.number === pool.number);
    if (!saved) continue;
    if (saved.ringNumber > tournament.ringCount) {
      throw new HttpError(409, `${poolName(pool.number)} is set to ring ${saved.ringNumber}, but this event has ${tournament.ringCount === 1 ? "1 ring" : `${tournament.ringCount} rings`}. Choose another ring for it.`);
    }
    roundRobin(pool.members).forEach((pairing, index) => {
      wanted.push({ poolId: saved.id, poolNumber: pool.number, ringNumber: saved.ringNumber, round: pairing.round, slot: index + 1, red: pairing.red, blue: pairing.blue });
    });
  }
  wanted.sort((a, b) => a.ringNumber - b.ringNumber || a.round - b.round || a.poolNumber - b.poolNumber || a.slot - b.slot);
  const next = new Map<number, { ringId: string; position: number }>();
  for (const match of wanted) {
    let place = next.get(match.ringNumber);
    if (!place) {
      const ring = await requireRing(tx, match.ringNumber);
      const last = await tx.match.findFirst({ where: { ringId: ring.id }, orderBy: { position: "desc" } });
      place = { ringId: ring.id, position: last?.position ?? 0 };
      next.set(match.ringNumber, place);
    }
    place.position += 1;
    await tx.match.create({
      data: {
        eventId,
        ringId: place.ringId,
        ruleSetId: row.ruleSetId,
        redFighterId: match.red,
        blueFighterId: match.blue,
        position: place.position,
        stage: "pool",
        poolId: match.poolId,
        round: match.round,
        slot: match.slot,
        isDemo: row.isDemo,
      },
    });
  }
  // Someone who withdrew after the draw: their matches are settled as the
  // organiser chose (forfeits, or taken off for results set aside).
  await settleWithdrawnMatches(tx, eventId);
  return wanted.length;
}

// The made-up tournament starts with a few loose practice matches per
// division, so scoring can be tried before any pool exists. Once that
// division's pools or bracket go on the rings they would only stand in the
// way, so the ones nobody has touched are taken off. Real divisions are
// never touched by this.
async function takeOffPracticeMatches(tx: DbOrTx, eventId: string, isDemo: boolean): Promise<number> {
  if (!isDemo) return 0;
  const result = await tx.match.deleteMany({
    where: { eventId, isDemo: true, stage: null, status: "queued", startedAt: null, exchanges: { none: {} }, penalties: { none: {} } },
  });
  return result.count;
}

export async function makePoolMatches(db: Db, eventId: string): Promise<{ made: number; practiceRemoved: number }> {
  return db.$transaction(async (tx) => {
    const { row, computed } = await loadDivision(tx, eventId);
    if (!computed.poolsDrawn) throw new HttpError(409, "Draw the pools first.");
    if (computed.poolMatchesMade) throw new HttpError(409, "The pool matches are already on the rings.");
    const practiceRemoved = await takeOffPracticeMatches(tx, eventId, row.isDemo);
    const made = await putPoolMatchesOnRings(tx, eventId);
    return { made, practiceRemoved };
  }, { timeout: 60_000 });
}

// ---------------------------------------------------------------------------
// Ties: drawing lots and tie-break matches
// ---------------------------------------------------------------------------

// The ties the last resort can settle right now.
function settleableTies(loaded: LoadedDivision): OpenTie[] {
  const { computed } = loaded;
  if (computed.finalPool) return computed.finalPool.levelGroups.map((ids) => ({ where: "seeding" as const, poolNumber: null, ids }));
  if (computed.plan) return computed.plan.openTies;
  return computed.levelGroups.map((ids) => ({ where: "seeding" as const, poolNumber: null, ids }));
}

function checkTiesCanBeSettled(loaded: LoadedDivision): OpenTie[] {
  const { row, computed } = loaded;
  if (row.finalAt) throw new HttpError(409, "This division has been marked final.");
  const final = computed.finalPool;
  if (final) {
    if (final.matchesMade < final.matchesWanted || final.matchesDone < final.matchesMade) {
      throw new HttpError(409, "Ties in the final pool are settled once every final pool match has a confirmed result, because a later result can break a tie by itself.");
    }
    const ties = settleableTies(loaded);
    if (ties.length === 0) throw new HttpError(409, "No ties are waiting to be settled.");
    return ties;
  }
  if (computed.advanced) throw new HttpError(409, "The bracket has already been made.");
  const poolMatchesLeft = computed.pools.reduce((sum, pool) => sum + (pool.matchesMade - pool.matchesDone), 0);
  if (!computed.poolMatchesMade || poolMatchesLeft > 0) {
    throw new HttpError(409, "Ties are settled once every pool match has a confirmed result, because a later result can break a tie by itself.");
  }
  const ties = settleableTies(loaded);
  if (ties.length === 0) throw new HttpError(409, "No ties are waiting to be settled.");
  return ties;
}

// Draws lots for every tie that is waiting. Each person in a tie who has
// not drawn yet is given a number at random. The lower number is placed
// higher, and the pool table says the place came from drawing lots.
export async function drawLots(db: Db, eventId: string): Promise<string> {
  return db.$transaction(async (tx) => {
    const loaded = await loadDivision(tx, eventId);
    const ties = checkTiesCanBeSettled(loaded);
    if (loaded.computed.finalPool) {
      throw new HttpError(409, "Lots are not drawn in the final pool. Add a tie-break match to settle a tie there, or leave them sharing the place.");
    }
    const taken = new Set(loaded.row.entries.map((entry) => entry.lots).filter((value): value is number => value !== null));
    const people = new Set(ties.flatMap((tie) => tie.ids));
    for (const personId of people) {
      const entry = loaded.row.entries.find((item) => item.personId === personId);
      if (!entry || entry.lots !== null) continue;
      let lot = crypto.randomInt(1, 2_000_000_000);
      while (taken.has(lot)) lot = crypto.randomInt(1, 2_000_000_000);
      taken.add(lot);
      await tx.entry.update({ where: { id: entry.id }, data: { lots: lot } });
    }
    const nameOf = nameLookup(loaded.row);
    return `Lots were drawn for ${ties.map((tie) => listNames(tie.ids.map(nameOf))).join("; ")}. The pool tables show who was placed by lot.`;
  });
}

// Adds a tie-break match for every pair of people in a tie that is waiting.
// With "suddenDeath" (the usual choice) each is a sudden death match: the
// first clean exchange wins. Otherwise each is a full match, which goes to
// sudden death only if it is level when time runs out and the rule set says
// so.
export async function addTieBreakMatches(db: Db, eventId: string, options: { suddenDeath?: boolean } = {}): Promise<string> {
  const suddenDeath = options.suddenDeath ?? true;
  return db.$transaction(async (tx) => {
    const loaded = await loadDivision(tx, eventId);
    const ties = checkTiesCanBeSettled(loaded);
    const { row, computed } = loaded;
    // In the final pool, tie-break matches are fought on its ring.
    const inFinal = computed.finalPool !== null;
    const stage = inFinal ? "finalTiebreak" : "tiebreak";
    const poolOf = new Map<string, number>();
    for (const pool of computed.pools) for (const id of pool.members) poolOf.set(id, pool.number);
    const open = row.matches.filter((match) => match.stage === stage && match.status !== "finished");
    const waitingFor = (a: string, b: string) =>
      open.some((match) => (match.redFighterId === a && match.blueFighterId === b) || (match.redFighterId === b && match.blueFighterId === a));

    let made = 0;
    const next = new Map<number, { ringId: string; position: number }>();
    for (const tie of ties) {
      for (let first = 0; first < tie.ids.length; first++) {
        for (let second = first + 1; second < tie.ids.length; second++) {
          const red = tie.ids[first];
          const blue = tie.ids[second];
          if (waitingFor(red, blue)) continue;
          // A tie inside one pool is fought on that pool's ring. A tie
          // between people from different pools goes to the first one's.
          const samePool = !inFinal && poolOf.get(red) === poolOf.get(blue);
          const pool = inFinal ? undefined : row.pools.find((item) => item.number === poolOf.get(red));
          const ringNumber = inFinal ? finalPoolRing(row) : (pool?.ringNumber ?? 1);
          let place = next.get(ringNumber);
          if (!place) {
            const ring = await requireRing(tx, ringNumber);
            const last = await tx.match.findFirst({ where: { ringId: ring.id }, orderBy: { position: "desc" } });
            place = { ringId: ring.id, position: last?.position ?? 0 };
            next.set(ringNumber, place);
          }
          place.position += 1;
          await tx.match.create({
            data: {
              eventId,
              ringId: place.ringId,
              ruleSetId: row.ruleSetId,
              redFighterId: red,
              blueFighterId: blue,
              position: place.position,
              stage,
              suddenDeath,
              poolId: samePool ? (pool?.id ?? null) : null,
              isDemo: row.isDemo,
            },
          });
          made += 1;
        }
      }
    }
    if (made === 0) throw new HttpError(409, "The tie-break matches for these ties are already on a ring, waiting to be fought.");
    const kind = suddenDeath ? (made === 1 ? "1 sudden death tie-break match was" : `${made} sudden death tie-break matches were`) : made === 1 ? "1 tie-break match was" : `${made} tie-break matches were`;
    return `${kind} added. The tie is settled when ${made === 1 ? "its result is" : "their results are"} confirmed.`;
  });
}

// ---------------------------------------------------------------------------
// Who advances, and the bracket
// ---------------------------------------------------------------------------

function nameLookup(row: DivisionRow): (id: string) => string {
  const names = new Map(row.entries.map((entry) => [entry.personId, entry.person.name]));
  return (id) => names.get(id) ?? "Someone";
}

export interface AdvanceView {
  // "fromPools": the pool tables decide. "direct": there are no pools.
  kind: "fromPools" | "direct";
  // True when the organiser can confirm.
  ready: boolean;
  // Why not, in plain words.
  waitingFor: string[];
  advancers: { seed: number; id: string; name: string; club: string; from: string | null }[];
  staying: { id: string; name: string }[];
  // How each tie at the cut was broken.
  cutNotes: string[];
  // Ties that still have to be settled, in plain words.
  openTies: string[];
  // What the bracket will look like: its size, byes and any moved seeds.
  bracketSummary: string;
  firstRound: string[];
  layoutNotes: string[];
  // The draw number behind the random part of the seeding, when there are
  // no pools. Null when the pool tables decide everything.
  drawNumber: number | null;
  // The advancers' ids in seed order. Sent back with the confirmation, so
  // the bracket is only made from what the organiser was shown.
  expect: string[];
}

function advanceView(loaded: LoadedDivision): AdvanceView | null {
  const { row, rules, computed } = loaded;
  const format = formatOf(row.format);
  if (!hasSecondStage(format) || computed.advanced) return null;
  const finalFormat = hasFinalPool(format);
  const nameOf = nameLookup(row);
  const person = new Map(row.entries.map((entry) => [entry.personId, entry.person]));
  const waitingFor: string[] = [];
  let seeds: { id: string; poolNumber: number | null; from: string | null }[] = [];
  let staying: string[] = [];
  let cutNotes: string[] = [];
  let openTies: string[] = [];
  let drawNumber: number | null = null;

  if (format === "eliminationOnly") {
    const people = drawable(row);
    drawNumber = row.drawSeed ?? steadyNumber(row.id);
    seeds = seedDirect(
      people.map((entry) => ({ id: entry.personId, seed: entry.seed })),
      drawNumber,
    ).map((id) => ({ id, poolNumber: null, from: null }));
    if (people.length < 2) {
      waitingFor.push(
        row.drawNeedsCheckIn && entered(row).length >= 2
          ? gearAtRingOf(row.gearAtRing) !== "none"
            ? "A bracket needs at least two people who are checked in. Check people in on the check-in page first."
            : "A bracket needs at least two people who are checked in with their gear passed. Check people in on the check-in page first."
          : "A bracket needs at least two people. Enter more people in this division first.",
      );
    }
  } else {
    if (!computed.poolsDrawn) return null;
    const plan = computed.plan;
    if (!plan) return null;
    const left = computed.pools.reduce((sum, pool) => sum + (pool.matchesWanted - pool.matchesDone), 0);
    if (!computed.poolMatchesMade) waitingFor.push("The pool matches have not been put on the rings yet.");
    else if (left > 0) waitingFor.push(`${left === 1 ? "1 pool match still has" : `${left} pool matches still have`} no confirmed result.`);
    if (computed.tieBreaksOpen > 0) {
      waitingFor.push(`${computed.tieBreaksOpen === 1 ? "1 tie-break match has" : `${computed.tieBreaksOpen} tie-break matches have`} not been fought yet.`);
    }
    seeds = plan.advancers.map((item) => ({
      id: item.id,
      poolNumber: item.poolNumber,
      from: item.poolNumber !== null && item.poolPlace !== null ? `${poolName(item.poolNumber)}, place ${item.poolPlace}` : null,
    }));
    staying = plan.staying;
    if (left === 0 && computed.poolMatchesMade) {
      cutNotes = plan.cutNotes.map((note) => {
        const rows = note.poolNumber === null ? (computed.overall ?? []) : (computed.pools.find((pool) => pool.number === note.poolNumber)?.rows ?? []);
        return cutSentence(note, rows, rules.ranking, nameOf);
      });
      openTies = plan.openTies.map((tie) => tieSentence(tie, nameOf));
      if (openTies.length > 0 && computed.tieBreaksOpen === 0) {
        waitingFor.push(openTies.length === 1 ? "A tie has to be settled first." : `${openTies.length} ties have to be settled first.`);
      }
    }
    if (seeds.length < 2) {
      waitingFor.push(`Fewer than two people would advance, which is not enough for ${finalFormat ? "a final pool" : "a bracket"}. Raise the number that advance.`);
    }
    if (finalFormat && seeds.length > ROUND_ROBIN.max) {
      waitingFor.push(`${seeds.length} people would go through. A final pool takes at most ${ROUND_ROBIN.max}, because all its matches are fought on one ring. Lower the number that advance.`);
    }
  }

  if (finalFormat) {
    // Everyone in a final pool fights everyone else, so there is no
    // bracket to lay out: only how many matches it means.
    const matches = matchesInPool(seeds.length);
    return {
      kind: "fromPools",
      ready: waitingFor.length === 0,
      waitingFor,
      advancers: seeds.map((item, index) => ({ seed: index + 1, id: item.id, name: nameOf(item.id), club: person.get(item.id)?.club ?? "", from: item.from })),
      staying: staying.map((id) => ({ id, name: nameOf(id) })),
      cutNotes,
      openTies,
      bracketSummary:
        seeds.length < 2
          ? ""
          : `${seeds.length} people in the final pool: ${matches} ${matches === 1 ? "match" : "matches"}, everyone against everyone, all on one ring. Its table decides 1st, 2nd, 3rd and onwards. Everyone else is placed after them by the pool standings.`,
      firstRound: [],
      layoutNotes: [],
      drawNumber: null,
      expect: seeds.map((item) => item.id),
    };
  }

  const layout =
    seeds.length >= 2
      ? layoutBracket(
          seeds.map((item, index) => ({ id: item.id, seed: index + 1, poolNumber: item.poolNumber })),
          { separatePools: row.separatePools },
        )
      : null;
  const seedOf = new Map(seeds.map((item, index) => [item.id, index + 1]));
  const firstRound: string[] = [];
  let byes = 0;
  if (layout) {
    for (let index = 0; index < layout.size; index += 2) {
      const a = layout.slots[index];
      const b = layout.slots[index + 1];
      const label = (id: string) => `${nameOf(id)} (seed ${seedOf.get(id)})`;
      if (a && b) firstRound.push(`${label(a)} against ${label(b)}`);
      else if (a || b) {
        byes += 1;
        firstRound.push(`${label((a ?? b) as string)} has a bye`);
      }
    }
  }
  const size = layout?.size ?? bracketSize(seeds.length);
  const double = bracketTypeOf(row.bracketType) === "double";
  const bronze = double
    ? ` A first loss sends a fighter to the losers bracket, a second puts them out. The two bracket champions meet in the grand final.${
        row.bracketReset ? " If the losers bracket champion wins it, a second match decides it." : " The grand final decides it."
      }${seeds.length >= 3 ? " Third is the loser of the losers final." : ""}`
    : row.bronzeMatch && seeds.length >= 4
      ? " There is a bronze match."
      : seeds.length >= 4
        ? " There is no bronze match: both beaten semi-finalists are third."
        : "";
  return {
    kind: format === "eliminationOnly" ? "direct" : "fromPools",
    ready: waitingFor.length === 0,
    waitingFor,
    advancers: seeds.map((item, index) => ({
      seed: index + 1,
      id: item.id,
      name: nameOf(item.id),
      club: person.get(item.id)?.club ?? "",
      from: item.from,
    })),
    staying: staying.map((id) => ({ id, name: nameOf(id) })),
    cutNotes,
    openTies,
    bracketSummary:
      seeds.length < 2
        ? ""
        : `${seeds.length} people in a ${double ? "double elimination " : ""}bracket of ${size}.${byes > 0 ? ` The top ${byes === 1 ? "seed has" : `${byes} seeds have`} a bye in the first round.` : ""}${bronze}`,
    firstRound,
    layoutNotes: (layout?.notes ?? []).map((note) => bracketNoteSentence(note, nameOf)),
    drawNumber,
    expect: seeds.map((item) => item.id),
  };
}

// Draws the random part of an elimination-only division's seeding again.
export async function redrawSeeding(db: Db, eventId: string, drawNumber?: number): Promise<void> {
  await db.$transaction(async (tx) => {
    const { row, computed } = await loadDivision(tx, eventId);
    if (formatOf(row.format) !== "eliminationOnly") throw new HttpError(409, "This division's seeding comes from its pool tables.");
    if (computed.advanced) throw new HttpError(409, "The bracket has already been made.");
    await tx.event.update({ where: { id: eventId }, data: { drawSeed: drawNumber ?? newDrawNumber() } });
  });
}

// Makes the bracket, once the organiser has confirmed who advances.
// "expect" is the advancers the organiser was shown, in seed order. The
// bracket goes on the rings chosen for it (setBracketRings), unless
// "ringNumber" puts the whole of it on one ring.
//
// "rings" and "closingRing" are the plan the organiser was shown, which may
// be the suggestion made when they have not chosen (the rings with the
// shortest queue). It is saved with the bracket, so the bracket goes where
// the page said it would.
export async function confirmAdvancement(
  db: Db,
  eventId: string,
  input: { ringNumber?: number; rings?: number[]; closingRing?: number; expect: string[] },
): Promise<number> {
  return db.$transaction(async (tx) => {
    const loaded = await loadDivision(tx, eventId);
    const { row, computed } = loaded;
    const format = formatOf(row.format);
    if (!hasSecondStage(format)) throw new HttpError(409, "This division has pools only, so it has no bracket.");
    const finalFormat = hasFinalPool(format);
    if (computed.advanced) throw new HttpError(409, finalFormat ? "The final pool has already been drawn." : "The bracket has already been made.");
    const view = advanceView(loaded);
    if (!view) throw new HttpError(409, "Draw the pools first.");
    if (!view.ready) throw new HttpError(409, `The ${finalFormat ? "final pool" : "bracket"} cannot be made yet. ${view.waitingFor.join(" ")}`);
    if (JSON.stringify(input.expect) !== JSON.stringify(view.expect)) {
      throw new HttpError(409, "The standings have changed since this page was read. Check who advances, then confirm again.");
    }
    if (finalFormat) {
      // The final pool goes on one ring: the one asked for, or the ring
      // chosen for it before, or ring 1.
      const ringNumber = input.ringNumber ?? input.closingRing ?? input.rings?.[0] ?? row.bracketRing ?? 1;
      await requireRing(tx, ringNumber);
      for (const [index, id] of view.expect.entries()) {
        await tx.entry.update({ where: { eventId_personId: { eventId, personId: id } }, data: { bracketSeed: index + 1, bracketSlot: null } });
      }
      await tx.event.update({
        where: { id: eventId },
        data: { advancedAt: new Date(), bracketSize: null, bracketRing: ringNumber, bracketRings: writeRingPlan([ringNumber]), advanceNotes: JSON.stringify(view.cutNotes) },
      });
      const practiceRemoved = await takeOffPracticeMatches(tx, eventId, row.isDemo);
      await putFinalPoolOnRing(tx, eventId, ringNumber, view.expect, row);
      return practiceRemoved;
    }
    if (input.ringNumber !== undefined) await requireRing(tx, input.ringNumber);
    const rings = input.ringNumber === undefined && input.rings && input.rings.length > 0 ? [...new Set(input.rings)] : null;
    if (rings) for (const number of [...rings, input.closingRing ?? rings[0]]) await requireRing(tx, number);
    const poolOf = new Map<string, number>();
    for (const pool of computed.pools) for (const id of pool.members) poolOf.set(id, pool.number);
    const layout = layoutBracket(
      view.expect.map((id, index) => ({ id, seed: index + 1, poolNumber: poolOf.get(id) ?? null })),
      { separatePools: row.separatePools },
    );
    const seedOf = new Map(view.expect.map((id, index) => [id, index + 1]));
    for (const [slot, id] of layout.slots.entries()) {
      if (id === null) continue;
      await tx.entry.update({ where: { eventId_personId: { eventId, personId: id } }, data: { bracketSeed: seedOf.get(id), bracketSlot: slot } });
    }
    await tx.event.update({
      where: { id: eventId },
      data: {
        advancedAt: new Date(),
        bracketSize: layout.size,
        ...(input.ringNumber !== undefined ? { bracketRing: input.ringNumber, bracketRings: writeRingPlan([input.ringNumber]) } : {}),
        ...(rings ? { bracketRing: input.closingRing ?? rings[0], bracketRings: writeRingPlan(rings) } : {}),
        drawSeed: view.drawNumber ?? row.drawSeed,
        advanceNotes: JSON.stringify([...view.cutNotes, ...view.layoutNotes]),
      },
    });
    const practiceRemoved = await takeOffPracticeMatches(tx, eventId, row.isDemo);
    await makeBracketMatches(tx, eventId);
    return practiceRemoved;
  }, { timeout: 60_000 });
}

// The matches of the stage after the pools: a bracket, or a final pool.
export const SECOND_STAGES = ["bracket", "bronze", "finalPool", "finalTiebreak"];
export const isSecondStage = (match: { stage: string | null }) => SECOND_STAGES.includes(match.stage ?? "");

// The ring the final pool is fought on.
export function finalPoolRing(row: Pick<DivisionRow, "bracketRing">): number {
  return Math.max(1, row.bracketRing ?? 1);
}

// Makes the final pool's matches, everyone against everyone in the order
// of the round robin, at the end of the ring's list.
async function putFinalPoolOnRing(tx: DbOrTx, eventId: string, ringNumber: number, members: readonly string[], row: Pick<DivisionRow, "ruleSetId" | "isDemo">): Promise<number> {
  const ring = await requireRing(tx, ringNumber);
  const last = await tx.match.findFirst({ where: { ringId: ring.id }, orderBy: { position: "desc" } });
  let position = last?.position ?? 0;
  const pairings = roundRobin(members);
  for (const [index, pairing] of pairings.entries()) {
    position += 1;
    await tx.match.create({
      data: {
        eventId,
        ringId: ring.id,
        ruleSetId: row.ruleSetId,
        redFighterId: pairing.red,
        blueFighterId: pairing.blue,
        position,
        stage: "finalPool",
        round: pairing.round,
        slot: index + 1,
        isDemo: row.isDemo,
      },
    });
  }
  await settleWithdrawnMatches(tx, eventId);
  return pairings.length;
}

// Takes the bracket or the final pool back: its matches go, and nobody has
// advanced. The caller checks that none of its matches has started.
export async function takeBackSecondStage(tx: DbOrTx, eventId: string): Promise<void> {
  await tx.match.deleteMany({ where: { eventId, stage: { in: SECOND_STAGES } } });
  await tx.entry.updateMany({ where: { eventId }, data: { bracketSeed: null, bracketSlot: null } });
  await tx.event.update({ where: { id: eventId }, data: { advancedAt: null, advanceNotes: null, bracketSize: null } });
}

// Takes the bracket (or the final pool) away again, so that a pool result
// can be corrected or the number that advance changed. Only before any of
// its matches starts.
export async function undoAdvancement(db: Db, eventId: string): Promise<void> {
  await db.$transaction(async (tx) => {
    const { row, computed } = await loadDivision(tx, eventId);
    if (!computed.advanced) return;
    if (row.finalAt) throw new HttpError(409, "This division has been marked final. Take that back first.");
    const begun = row.matches.find((match) => isSecondStage(match) && matchStatus(match) !== "waiting");
    if (begun) {
      const what = hasFinalPool(formatOf(row.format)) ? "final pool" : "bracket";
      throw new HttpError(409, `A ${what} match has already started (${begun.red.name} against ${begun.blue.name}), so the ${what} stands.`);
    }
    await takeBackSecondStage(tx, eventId);
  });
}

// Chooses the rings for the bracket: the rings its early rounds are spread
// over, top part first, and the ring for its closing matches (the first of
// the rings when not given). Before the bracket is made this is where it
// will go. After, only matches made from then on follow it: matches already
// listed stay where they are, and can be moved from the desk's list.
export async function setBracketRings(db: Db, eventId: string, input: { rings: number[]; closingRing?: number }): Promise<BracketRingPlan> {
  return db.$transaction(async (tx) => {
    const rings = [...new Set(input.rings)];
    if (rings.length === 0) throw new HttpError(400, "Choose at least one ring for the bracket.");
    for (const number of rings) await requireRing(tx, number);
    const closingRing = input.closingRing ?? rings[0];
    await requireRing(tx, closingRing);
    await tx.event.update({ where: { id: eventId }, data: { bracketRings: writeRingPlan(rings), bracketRing: closingRing } });
    return { rings, closingRing };
  });
}

// The old way: the whole bracket on one ring.
export async function setBracketRing(db: Db, eventId: string, ringNumber: number): Promise<void> {
  await setBracketRings(db, eventId, { rings: [ringNumber], closingRing: ringNumber });
}

// Marks the division final, or takes that back.
export async function markDivisionFinal(db: Db, eventId: string, final: boolean): Promise<void> {
  await db.$transaction(async (tx) => {
    const { row, computed } = await loadDivision(tx, eventId);
    if (!final) {
      await tx.event.update({ where: { id: eventId }, data: { finalAt: null } });
      return;
    }
    if (row.finalAt) return;
    if (!computed.placings) throw new HttpError(409, "The placings are not known until the division's last match has a confirmed result.");
    await tx.event.update({ where: { id: eventId }, data: { finalAt: new Date() } });
  });
}

// ---------------------------------------------------------------------------
// What every screen is shown about a division
// ---------------------------------------------------------------------------

export function tableColumns(rules: RuleSet): { index: number; label: string; hint: string }[] {
  const columns: { index: number; label: string; hint: string }[] = [];
  rules.ranking.criteria.forEach((id, index) => {
    const info = criterionInfo(id);
    if (info.column === null) return;
    // Wins already has its own column, unless it is shown as an average.
    if (id === "wins" && !rules.ranking.average) return;
    columns.push({ index, label: info.column, hint: rules.ranking.average ? `${info.description} Shown per match fought.` : info.description });
  });
  return columns;
}

function tableRows(rows: readonly StandingRow[], columns: { index: number }[], fighterOf: (id: string) => PublicFighter): PublicTableRow[] {
  return rows.map((row) => ({
    fighter: fighterOf(row.id),
    rank: row.rank,
    tied: row.tied,
    fought: row.stats.fought,
    wins: row.stats.wins,
    losses: row.stats.losses,
    draws: row.stats.draws,
    values: columns.map((column) => formatValue(row.values[column.index] ?? null)),
    placedBy: placedBy(row.separatedBy),
  }));
}

type AnyCell = BracketCell & { never?: DoubleCell["never"] };

function bracketFor(computed: { bracket: BracketView | null; double: DoubleView | null }, row: DivisionRow, fighterOf: (id: string) => PublicFighter): PublicBracket | null {
  const seedOf = new Map(row.entries.map((entry) => [entry.personId, entry.bracketSeed]));
  const byKey = new Map<string, DivisionMatchRow>();
  for (const match of row.matches) if (match.stage === "bracket" || match.stage === "bronze") byKey.set(keyOfRow(match), match);
  const side = (id: string | null, from: string | null): PublicBracketSide => ({
    fighter: id === null ? null : fighterOf(id),
    seed: id === null ? null : (seedOf.get(id) ?? null),
    from: id === null ? from : null,
  });
  const build = (cell: AnyCell, key: string, part: PublicBracketMatch["part"], fromA: string | null, fromB: string | null): PublicBracketMatch => {
    const match = byKey.get(key) ?? null;
    let status: PublicBracketMatch["status"] = cell.bye ? "bye" : cell.a === null || cell.b === null ? "waiting" : "ready";
    let score: PublicBracketMatch["score"] = null;
    let winner: PublicBracketMatch["winner"] = null;
    if (match && !cell.bye) {
      const state = matchStatus(match);
      if (state === "finished") {
        status = "finished";
        // The upper person of the bracket place is shown as red.
        const upperIsRed = match.redFighterId === cell.a;
        score = upperIsRed ? { red: match.redScore ?? 0, blue: match.blueScore ?? 0 } : { red: match.blueScore ?? 0, blue: match.redScore ?? 0 };
        if (cell.result?.winner) winner = cell.result.winner === cell.a ? "red" : "blue";
      } else if (state === "on" && match.startedAt !== null) {
        status = "on";
      }
    }
    // A bye says which side nobody comes from. In a single elimination
    // bracket that is the empty first-round place.
    const nobodyA = cell.bye && (cell.never === undefined ? cell.a === null : cell.never !== "b");
    const nobodyB = cell.bye && (cell.never === undefined ? cell.b === null : cell.never !== "a");
    const emptyText = cell.never === "both" ? NO_MATCH_TEXT : "Bye";
    return {
      part,
      round: cell.roundOf,
      slot: cell.index,
      red: side(cell.a, nobodyA ? emptyText : fromA),
      blue: side(cell.b, nobodyB ? emptyText : fromB),
      status,
      matchId: match?.id ?? null,
      ringNumber: match && status !== "finished" ? match.ring.number : null,
      score,
      winner,
      // Set by markBracketNext once the rings' picks are known.
      upNext: false,
      called: false,
    };
  };
  const plan = readRingPlan(row.bracketRings, row.bracketRing, MAX_RING_NUMBER);
  const ringPlan = { rings: plan.rings, closingRing: plan.closingRing };

  if (computed.double) {
    const view = computed.double;
    const size = view.size;
    const last = losersRoundCount(size);
    const winners = view.winners.map((cells) => ({
      round: cells[0].roundOf,
      name: partRoundHeading("winners", cells[0].roundOf, last),
      matches: cells.map((cell) =>
        build(cell, partKey("winners", cell.roundOf, cell.index), "winners", fromText(cell.roundOf * 2, cell.index * 2), fromText(cell.roundOf * 2, cell.index * 2 + 1)),
      ),
    }));
    const losers = view.losers.map((cells, depth) => {
      const round = depth + 1;
      const before = round - 1;
      const beforeCount = before >= 1 ? losersMatchCount(size, before) : 0;
      const drop = droppingRoundOf(size, round);
      const order = round % 2 === 0 ? dropOrder(round, cells.length) : [];
      return {
        round,
        name: partRoundHeading("losers", round, last),
        matches: cells.map((cell) => {
          let fromA: string;
          let fromB: string;
          if (round === 1) {
            fromA = dropText(size, cell.index * 2);
            fromB = dropText(size, cell.index * 2 + 1);
          } else if (round % 2 === 0) {
            fromA = losersFromText(before, cell.index, beforeCount, last);
            fromB = dropText(drop as number, order[cell.index]);
          } else {
            fromA = losersFromText(before, cell.index * 2, beforeCount, last);
            fromB = losersFromText(before, cell.index * 2 + 1, beforeCount, last);
          }
          return build(cell, partKey("losers", round, cell.index), "losers", fromA, fromB);
        }),
      };
    });
    const grandFinal = build(view.grandFinal, GRAND_FINAL_KEY, "grandFinal", "Winner of the winners final", last === 0 ? "Loser of the winners final" : "Winner of the losers final");
    const reset = view.reset ? build(view.reset, RESET_KEY, "reset", "If needed", "If needed") : null;
    return { size, ringPlan, kind: "double", rounds: winners, bronze: null, losers, grandFinal, reset };
  }

  const view = computed.bracket;
  if (!view) return null;
  return {
    size: view.size,
    ringPlan,
    kind: "single",
    rounds: view.rounds.map((cells) => ({
      round: cells[0].roundOf,
      name: roundHeading(cells[0].roundOf),
      matches: cells.map((cell) =>
        build(cell, partKey("winners", cell.roundOf, cell.index), "winners", fromText(cell.roundOf * 2, cell.index * 2), fromText(cell.roundOf * 2, cell.index * 2 + 1)),
      ),
    })),
    bronze: view.bronze ? build(view.bronze, BRONZE_KEY, "winners", fromText(4, 0, "Loser"), fromText(4, 1, "Loser")) : null,
    losers: [],
    grandFinal: null,
    reset: null,
  };
}

// The part of a division anyone in the hall may see. Built field by field:
// names and clubs only, and nothing from a match's private note.
export function publicDivision(loaded: LoadedDivision): PublicDivision {
  const { row, rules, computed } = loaded;
  const people = new Map(row.entries.map((entry) => [entry.personId, entry.person]));
  const fighterOf = (id: string): PublicFighter => {
    const person = people.get(id);
    return { id, name: person?.name ?? "", club: person?.club ?? "" };
  };
  const columns = tableColumns(rules);
  const pools: PublicPool[] = computed.pools.map((pool) => ({
    number: pool.number,
    name: poolName(pool.number),
    ringNumber: row.pools.find((item) => item.number === pool.number)?.ringNumber ?? 1,
    done: pool.matchesDone,
    total: Math.max(pool.matchesMade, pool.matchesWanted),
    rows: tableRows(pool.rows, columns, fighterOf),
  }));
  const final = computed.finalPool;
  const finalPool: PublicPool | null = final
    ? {
        number: 0,
        name: FINAL_POOL_NAME,
        ringNumber: finalPoolRing(row),
        done: final.matchesDone,
        total: Math.max(final.matchesMade, final.matchesWanted),
        rows: tableRows(final.rows, columns, fighterOf),
      }
    : null;
  // A person who withdrew is shown as withdrawn, never with the reason.
  const placings: PublicPlacing[] | null = computed.placings
    ? computed.placings.map((item) => ({ place: item.place, shared: item.shared, fighter: fighterOf(item.id), ...(item.withdrawn ? { withdrawn: true } : {}) }))
    : null;
  return {
    id: row.id,
    name: row.name,
    format: formatLabel(row.format, row.bracketType),
    columns: columns.map((column) => ({ label: column.label, hint: column.hint })),
    pools,
    finalPool,
    bracket: bracketFor(computed, row, fighterOf),
    placings,
    withdrawn: computed.withdrawn.map(fighterOf),
    // For the overview's pool cards: who goes on from a finished pool.
    advancePerPool: advancesFromPools(formatOf(row.format)) && advanceModeOf(row.advanceMode) === "perPool" ? row.advanceCount : null,
    final: row.finalAt !== null,
    finalAt: row.finalAt?.getTime() ?? null,
  };
}

// ---------------------------------------------------------------------------
// Withdrawing: what happens, by how far the division has got
// ---------------------------------------------------------------------------

export interface WithdrawOptions {
  //   beforeDraw  not drawn yet: they are simply left out
  //   pools       in a pool with matches still to fight: forfeit them or
  //               set all their pool results aside
  //   afterPools  their pool matches are all done: results stay, and the
  //               next person in the standings moves up
  //   bracket     in the bracket: their matches are forfeited as they come
  //               up, or (before any bracket match starts) the bracket is
  //               taken back so the next person moves up
  //   out         not in the bracket that was made: they keep their place
  stage: "beforeDraw" | "pools" | "afterPools" | "bracket" | "out";
  // Whether the organiser chooses between forfeit and set aside.
  choosePools: boolean;
  // Whether the bracket can still be taken back to let the next person in.
  canRemakeBracket: boolean;
  // What will happen, in plain words.
  text: string;
  // Set when they are in a match that has started: it is finished at the
  // ring first.
  blocked: string | null;
}

export function withdrawOptions(loaded: LoadedDivision, personId: string): WithdrawOptions | null {
  const { row, computed } = loaded;
  const entry = row.entries.find((item) => item.personId === personId);
  if (!entry || entry.status !== "entered") return null;
  const format = formatOf(row.format);
  const theirs = row.matches.filter((match) => match.redFighterId === personId || match.blueFighterId === personId);
  const live = theirs.find((match) => match.status === "queued" && match.startedAt !== null);
  const blocked = row.finalAt
    ? "This division has been marked final. Take that back first."
    : live
      ? `${entry.person.name} is in a match on ring ${live.ring.number} that has started. Finish it there first (a medical hold, then "could not continue"), then withdraw them here.`
      : null;
  const base = { choosePools: false, canRemakeBracket: false, blocked };
  const finalFormat = hasFinalPool(format);
  if (finalFormat && entry.bracketSeed !== null) {
    // In the final pool. Its matches are forfeits as they come up, or,
    // before any of them starts, the final pool can be taken back.
    const begun = row.matches.some((match) => isSecondStage(match) && matchStatus(match) !== "waiting");
    return {
      ...base,
      stage: "bracket",
      canRemakeBracket: !begun,
      text: begun
        ? "Every final pool match they would still fight is given to their opponent as a forfeit. They keep the place their results earn, marked withdrawn."
        : "No final pool match has started, so you can take the final pool back: the next person in the standings moves up, and you confirm the final pool again. Or keep it, and their final pool matches go to their opponents as forfeits.",
    };
  }
  if (entry.bracketSlot !== null) {
    const begun = row.matches.some((match) => (match.stage === "bracket" || match.stage === "bronze") && matchStatus(match) !== "waiting");
    return {
      ...base,
      stage: "bracket",
      canRemakeBracket: !begun,
      text: begun
        ? "Every bracket match they would still fight is given to their opponent as a forfeit as it comes up, so the opponent goes through. They keep the place their results earn, marked withdrawn."
        : "No bracket match has started, so you can take the bracket back: the next person in the standings moves up, and you confirm the bracket again. Or keep the bracket, and their opponent goes through.",
    };
  }
  if (computed.advanced) {
    return { ...base, stage: "out", text: `They are not in the ${finalFormat ? "final pool" : "bracket"}. They keep their place from the pool tables, marked withdrawn.` };
  }
  if (entry.poolId !== null) {
    const left = !computed.poolMatchesMade || theirs.some((match) => (match.stage === "pool" || match.stage === "tiebreak") && match.status !== "finished");
    if (left) {
      return {
        ...base,
        stage: "pools",
        choosePools: true,
        text: "Choose what happens to their pool matches. Forfeiting is the usual choice.",
      };
    }
    return {
      ...base,
      stage: "afterPools",
      text: hasSecondStage(format)
        ? `Their pool matches are all done, so their results stay. They do not go through to the ${finalFormat ? "final pool" : "bracket"}: the next person in the standings moves up.`
        : "Their pool matches are all done, so their results stay and they keep their place, marked withdrawn.",
    };
  }
  return {
    ...base,
    stage: "beforeDraw",
    text: hasPools(format) ? "The pools have not been drawn with them in, so they are simply not drawn." : "The bracket has not been made, so they are simply left out of it.",
  };
}

// ---------------------------------------------------------------------------
// The division page on the desk
// ---------------------------------------------------------------------------

export interface DivisionView {
  serverNow: number;
  organiser: string;
  tournamentName: string;
  // The division's corner names, colours and logo (its own, or the event's).
  look: Look;
  ringCount: number;
  id: string;
  name: string;
  isDemo: boolean;
  ruleSetName: string;
  // The division's rule set and how much the scorekeeper records for a
  // hit, with the choices for each. "detail" (the target) is only offered
  // when the rule set lists targets.
  ruleSetId: string;
  ruleSets: { id: string; label: string }[];
  recordingLevel: RecordingLevel;
  hasTargets: boolean;
  // Each recording level in plain words, with a preview of the scorekeeper's
  // buttons under this division's rule set.
  recordingChoices: RecordingChoice[];
  // How pools are ranked, as a sentence.
  rankingText: string;
  // How long a match is planned to take, for the round robin's words.
  matchMinutes: number;
  lastResort: LastResort;
  format: FormatId;
  formats: { id: string; label: string; description: string }[];
  // "single" or "double" elimination, for a format with a bracket.
  bracketType: BracketType;
  bracketTypes: { id: string; label: string; description: string }[];
  // Double elimination: a second grand final when the losers bracket
  // champion wins the first.
  bracketReset: boolean;
  bronzeMatch: boolean;
  advanceMode: AdvanceMode;
  advanceCount: number;
  // "The best 4 overall go on to the bracket".
  advanceText: string;
  // About how many people in each pool: where the draw starts from.
  poolSize: number;
  // On an event of several days, the division's day ("Day 1, Saturday 21
  // November 2026"), and its bracket's day when that is another. Null on a
  // one-day event.
  dayText: string | null;
  // Who would go into the draw now, of those entered (see drawBlocked in
  // src/lib/division-steps.ts).
  drawReady: number;
  // People in the event who are not entered in this division (nor
  // withdrawn from it), for adding them.
  others: { id: string; name: string; club: string }[];
  // What can still be changed. A null "why" means it can.
  locks: {
    format: string | null;
    bracketType: string | null;
    reset: string | null;
    advance: string | null;
    bronze: string | null;
    seeds: string | null;
    pools: string | null;
  };
  // People entered in the division, in name order.
  entrants: { id: string; name: string; club: string; seed: number | null }[];
  // Check-in for this division: whether the draw takes only people who are
  // checked in with their gear passed, the gear checklist, and who is left
  // out of the next draw and why.
  checkIn: {
    drawNeedsCheckIn: boolean;
    // Gear checked again at the ring, in a gear check round before the
    // ring's first match.
    gearAtRing: GearAtRing;
    checklist: string[];
    matchMinutes: number;
    leftOut: { id: string; name: string; reason: string }[];
    // Once the draw is made: people entered who are not in it, checked in
    // since ("arrived", "Arrived after the draw") or not here yet.
    outsideDraw: { arrived: { id: string; name: string }[]; missing: { id: string; name: string }[] };
  };
  // Everyone with an entry in the division, withdrawn people too, in name
  // order, with their check-in and any withdrawal. The withdrawal's reason
  // and note are for the organiser only.
  people: {
    id: string;
    name: string;
    club: string;
    status: "entered" | "withdrawn";
    checkedIn: boolean;
    gear: GearStatus;
    gearNote: string;
    // What withdrawing them would do. Null once withdrawn.
    withdraw: WithdrawOptions | null;
    withdrawal: {
      reason: string;
      note: string;
      at: number | null;
      // "Forfeit", "Set aside", or "" when it changed no pool match.
      pools: "forfeit" | "setAside" | "";
      // How many matches it changed.
      changed: number;
      // Why it cannot be taken back, or null when it can.
      undoBlocked: string | null;
    } | null;
  }[];
  // The draw number of the pool draw that was accepted.
  drawNumber: number | null;
  poolsDrawn: boolean;
  poolMatchesMade: boolean;
  poolsComplete: boolean;
  // Each pool: who is in it (in drawn order) and its table.
  pools: (PublicPool & { members: { id: string; name: string; club: string; seed: number | null }[]; setAside: string[] })[];
  // The final pool, once it is drawn: its table, its tie-break matches
  // still to fight, and whether every match of it has a result.
  finalPool: (PublicPool & { tieBreaksOpen: number; complete: boolean }) | null;
  columns: { label: string; hint: string }[];
  // Everyone in a pool, ranked together.
  overall: PublicTableRow[] | null;
  // Things the organiser should know: uneven pools, a bracket match with no
  // winner, and so on.
  notes: string[];
  advance: AdvanceView | null;
  // Ties the last resort can settle now. Empty when there are none.
  ties: string[];
  tieBreaksOpen: number;
  advanced: boolean;
  // The ring for the closing matches.
  bracketRing: number | null;
  // The rings the bracket's early rounds are spread over, and the ring for
  // its closing matches, with the plan in a sentence. Before the bracket is
  // made and before the organiser has chosen, it is a suggestion: the ring
  // or rings with the shortest queue just now ("bracketRingsSuggested").
  bracketRings: BracketRingPlan;
  bracketRingsText: string;
  bracketRingsSuggested: boolean;
  // The organiser's switches for keeping people apart.
  spreadClubs: boolean;
  separatePools: boolean;
  // What the organiser was told when the bracket was made.
  bracketNotes: string[];
  bracket: PublicBracket | null;
  canUndoBracket: boolean;
  placings: PublicPlacing[] | null;
  final: boolean;
  // Every pool and bracket match of the division, in the order they were made.
  matches: {
    id: string;
    stage: string;
    // The pool a pool or tie-break match belongs to, for filtering.
    poolNumber: number | null;
    ringNumber: number;
    red: string;
    blue: string;
    status: "waiting" | "on now" | "finished";
    score: { red: number; blue: number } | null;
    ending: string | null;
    canReopen: boolean;
  }[];
}

export async function loadDivisionView(db: Db, eventId: string, organiser: string, now = Date.now()): Promise<DivisionView> {
  const tournament = await requireTournament(db);
  const loaded = await loadDivision(db, eventId);
  const { row, rules, computed } = loaded;
  const corners = namesOf(divisionLook(tournament, row));
  const unmarked = publicDivision(loaded);
  const shown = { ...unmarked, bracket: markBracketNext(unmarked.bracket, await loadRingPicks(db, now)) };
  const format = formatOf(row.format);
  const nameOf = nameLookup(row);
  const entryOf = new Map(row.entries.map((entry) => [entry.personId, entry]));
  const member = (id: string) => {
    const entry = entryOf.get(id);
    return { id, name: entry?.person.name ?? "", club: entry?.person.club ?? "", seed: entry?.seed ?? null };
  };
  const columns = tableColumns(rules);
  const people = new Map(row.entries.map((entry) => [entry.personId, entry.person]));
  const fighterOf = (id: string): PublicFighter => ({ id, name: people.get(id)?.name ?? "", club: people.get(id)?.club ?? "" });

  const notes: string[] = [];
  const sizes = new Set(computed.pools.map((pool) => pool.members.length));
  if (sizes.size > 1 && !rules.ranking.average && (format === "poolsOnly" || row.advanceMode === "overall")) {
    notes.push(
      "The pools are not all the same size, and this division's rule set ranks by totals, so people in a bigger pool have more matches to count. To compare them fairly, choose a rule set with \"Average by matches fought\" switched on, under Rules on this page. The newest versions of the rule sets that come with the app have it on.",
    );
  }
  for (const stuck of computed.stalled) {
    const match = row.matches.find(
      (item) =>
        item.stage === stuck.stage &&
        (item.bracketPart || null) === (stuck.part ?? null) &&
        (stuck.stage === "bronze" || (item.round === stuck.round && item.slot === stuck.slot)),
    );
    if (match) {
      notes.push(
        `${labelOf(match, row.bracketSize)}: ${match.red.name} against ${match.blue.name} was confirmed with no winner. Nobody moves on from it. Reopen it below and carry on until one fighter is ahead.`,
      );
    }
  }

  const double = bracketTypeOf(row.bracketType) === "double";
  // Until the organiser chooses, the bracket is offered to the ring or rings
  // with the shortest queue just now, rather than always ring 1.
  const chosen = row.bracketRings !== "" || row.bracketRing !== null;
  const ringPlan = chosen || computed.advanced ? readRingPlan(row.bracketRings, row.bracketRing, tournament?.ringCount ?? 1) : await quietestRings(db, tournament.ringCount);
  const bracketBegun = row.matches.some((match) => isSecondStage(match) && matchStatus(match) !== "waiting");
  const finalFormat = hasFinalPool(format);
  const second = finalFormat ? "final pool" : "bracket";
  const finalListed = row.matches.some((match) => match.stage === "bronze" || (match.stage === "bracket" && match.round === 2 && match.bracketPart === ""));
  const grandFinalListed = row.matches.some((match) => match.bracketPart === "grandFinal");
  let ties: string[] = [];
  const poolMatchesLeft = computed.pools.reduce((sum, pool) => sum + (pool.matchesMade - pool.matchesDone), 0);
  if (!computed.advanced && !row.finalAt && computed.poolMatchesMade && poolMatchesLeft === 0) {
    ties = settleableTies(loaded).map((tie) =>
      computed.plan ? tieSentence(tie, nameOf) : `${listNames(tie.ids.map(nameOf))} are level on everything and share a place.`,
    );
  } else if (computed.finalPool && !row.finalAt) {
    ties = settleableTies(loaded).map((tie) => `${listNames(tie.ids.map(nameOf))} are level on everything in the final pool and share a place.`);
  }

  return {
    serverNow: now,
    organiser,
    tournamentName: tournament.name,
    look: divisionLook(tournament, row),
    ringCount: tournament.ringCount,
    id: row.id,
    name: row.name,
    isDemo: row.isDemo,
    ruleSetName: `${row.ruleSet.name} (version ${row.ruleSet.version})`,
    ruleSetId: row.ruleSetId,
    ruleSets: (await db.ruleSet.findMany({ orderBy: [{ builtIn: "desc" }, { name: "asc" }, { version: "asc" }], select: { id: true, name: true, version: true } })).map((item) => ({
      id: item.id,
      label: `${item.name} (version ${item.version})`,
    })),
    recordingLevel: recordingLevelFor(row.recordingLevel, rules),
    hasTargets: rules.targets.length > 0,
    recordingChoices: recordingChoices(rules),
    rankingText: describeRanking(rules.ranking),
    matchMinutes: row.matchMinutes,
    lastResort: rules.ranking.lastResort,
    format,
    formats: FORMATS.map((item) => ({ ...item })),
    bracketType: bracketTypeOf(row.bracketType),
    bracketTypes: BRACKET_TYPES.map((item) => ({ ...item })),
    bracketReset: row.bracketReset,
    bronzeMatch: row.bronzeMatch,
    advanceMode: advanceModeOf(row.advanceMode),
    advanceCount: row.advanceCount,
    advanceText: describeAdvance(advanceModeOf(row.advanceMode), row.advanceCount, format),
    poolSize: row.poolSize,
    dayText: (() => {
      const own = divisionDayOf(row);
      if (own.days.length < 2) return null;
      const text = (id: string) => {
        const day = own.days.find((item) => item.id === id);
        return day ? `${dayName(day, own.days)}, ${dateText(day.date)}` : "";
      };
      return own.bracketDayId !== own.dayId && advancesFromPools(format) ? `Pools on ${text(own.dayId)}. ${finalFormat ? "Final pool" : "Bracket"} on ${text(own.bracketDayId)}.` : `${text(own.dayId)}.`;
    })(),
    drawReady: drawable(row).length,
    others: (await db.person.findMany({ where: { tournamentId: tournament.id, ...REAL_PERSON }, select: { id: true, name: true, club: true }, orderBy: { name: "asc" } }))
      .filter((person) => !entryOf.has(person.id))
      .map((person) => ({ id: person.id, name: person.name, club: person.club })),
    locks: {
      format: row.finalAt
        ? "This division has been marked final."
        : computed.advanced
          ? finalFormat
            ? "The final pool has been drawn."
            : "The bracket has been made."
          : computed.poolsDrawn
            ? "The pools have been drawn. Discard them to change the format."
            : null,
      bracketType: row.finalAt ? "This division has been marked final." : computed.advanced ? "The bracket has been made. Take it back to change its kind." : null,
      reset: row.finalAt ? "This division has been marked final." : grandFinalListed ? "The grand final has already been listed." : null,
      advance: row.finalAt
        ? "This division has been marked final."
        : computed.advanced
          ? finalFormat
            ? "The final pool has been drawn. Take it back to change who goes through."
            : "The bracket has been made. Take it back to change who advances."
          : null,
      bronze: row.finalAt ? "This division has been marked final." : finalListed ? "The final has already been listed." : null,
      seeds: computed.advanced ? (finalFormat ? "The final pool has been drawn." : "The bracket has been made.") : computed.poolsDrawn ? "The pools have been drawn." : null,
      pools: computed.advanced ? `The ${second} has been ${finalFormat ? "drawn" : "made"} from these pools.` : computed.poolsLocked ? LOCKED : null,
    },
    entrants: entered(row)
      .map((entry) => ({ id: entry.personId, name: entry.person.name, club: entry.person.club, seed: entry.seed }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    checkIn: {
      drawNeedsCheckIn: row.drawNeedsCheckIn,
      gearAtRing: gearAtRingOf(row.gearAtRing),
      checklist: readGearChecklist(row.gearChecklist),
      matchMinutes: row.matchMinutes,
      leftOut: leftOutOf(row),
      outsideDraw: outsideTheDraw(row, computed),
    },
    people: row.entries
      .map((entry) => ({
        id: entry.personId,
        name: entry.person.name,
        club: entry.person.club,
        status: entry.status === "withdrawn" ? ("withdrawn" as const) : ("entered" as const),
        checkedIn: entryOnDay(row, entry).checkedIn,
        gear: gearStatusOf(entryOnDay(row, entry).gearStatus),
        gearNote: entryOnDay(row, entry).gearStatus === entry.gearStatus ? entry.gearNote : "",
        withdraw: withdrawOptions(loaded, entry.personId),
        withdrawal:
          entry.status === "withdrawn"
            ? {
                reason: withdrawReasonLabel(entry.withdrawReason),
                note: entry.withdrawNote,
                at: entry.withdrawnAt?.getTime() ?? null,
                pools: entry.withdrawPools === "forfeit" ? ("forfeit" as const) : entry.withdrawPools === "setAside" ? ("setAside" as const) : ("" as const),
                changed: readChanges(entry.withdrawChanges).length,
                undoBlocked: undoBlocked(row, entry),
              }
            : null,
      }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    drawNumber: row.drawSeed,
    poolsDrawn: computed.poolsDrawn,
    poolMatchesMade: computed.poolMatchesMade,
    poolsComplete: computed.poolsComplete,
    pools: shown.pools.map((pool, index) => ({ ...pool, members: computed.pools[index].members.map(member), setAside: computed.pools[index].setAside.map(nameOf) })),
    finalPool: shown.finalPool && computed.finalPool ? { ...shown.finalPool, tieBreaksOpen: computed.finalPool.tieBreaksOpen, complete: computed.finalPool.complete } : null,
    columns: shown.columns,
    overall: computed.overall ? tableRows(computed.overall, columns, fighterOf) : null,
    notes,
    advance: advanceView(loaded),
    ties,
    tieBreaksOpen: computed.tieBreaksOpen,
    advanced: computed.advanced,
    bracketRing: row.bracketRing,
    bracketRings: ringPlan,
    bracketRingsText: finalFormat ? `The final pool is fought on ring ${ringPlan.closingRing}.` : describeRingPlan(ringPlan, { double }),
    bracketRingsSuggested: !chosen && !computed.advanced,
    spreadClubs: row.spreadClubs,
    separatePools: row.separatePools,
    bracketNotes: parseNotes(row.advanceNotes),
    bracket: shown.bracket,
    canUndoBracket: computed.advanced && !bracketBegun && !row.finalAt,
    placings: shown.placings,
    final: row.finalAt !== null,
    matches: row.matches.map((match) => {
      const state = matchStatus(match);
      const finished = state === "finished";
      return {
        id: match.id,
        stage: labelOf(match, row.bracketSize) ?? "",
        poolNumber: match.pool?.number ?? null,
        ringNumber: match.ring.number,
        red: match.red.name,
        blue: match.blue.name,
        status: finished ? ("finished" as const) : match.startedAt !== null ? ("on now" as const) : ("waiting" as const),
        score: finished ? { red: match.redScore ?? 0, blue: match.blueScore ?? 0 } : null,
        ending:
          finished && match.winner
            ? describeFinish(
                rules,
                { reason: (match.endReason ?? "endedEarly") as FinishReason, winner: match.winner as Winner, side: (match.endSide ?? undefined) as Side | undefined },
                { red: match.red.name, blue: match.blue.name },
                corners,
              )
            : null,
        canReopen: finished && row.finalAt === null,
      };
    }),
  };
}

// Why a withdrawal cannot be taken back, or null when it can (as far as can
// be told without trying: a bracket match that rested on one of its
// forfeits may since have started, which taking it back then reports).
export function undoBlocked(row: DivisionRow, entry: DivisionRow["entries"][number]): string | null {
  if (row.finalAt) return "This division has been marked final. Take that back first.";
  if (entry.withdrawnAt === null) {
    return entry.poolId !== null || entry.bracketSlot !== null
      ? "This withdrawal was made by an earlier version of the app, after the draw, so it cannot be taken back here."
      : null;
  }
  if (row.advancedAt && row.advancedAt > entry.withdrawnAt && entry.bracketSlot === null && entry.poolId !== null) {
    return "The bracket was made after this withdrawal, without them. Take the bracket back first (possible until a bracket match starts).";
  }
  return null;
}

// The ring or rings whose queue is shortest just now: fewest matches that
// have no confirmed result. Offered for a new bracket until the organiser
// chooses. The first of them takes the closing matches.
async function quietestRings(db: Db, ringCount: number): Promise<BracketRingPlan> {
  const rings = await db.ring.findMany({
    where: { number: { lte: ringCount } },
    select: { number: true, _count: { select: { matches: { where: { status: "queued" } } } } },
    orderBy: { number: "asc" },
  });
  if (rings.length === 0) return { rings: [1], closingRing: 1 };
  const fewest = Math.min(...rings.map((ring) => ring._count.matches));
  const chosen = rings.filter((ring) => ring._count.matches === fewest).map((ring) => ring.number);
  return { rings: chosen, closingRing: chosen[0] };
}

// The part of a double elimination bracket, for the results file.
const PART_WORDS: Record<string, string> = { winners: "winners", losers: "losers", grandFinal: "grand final", reset: "grand final, second match" };

function parseNotes(text: string | null): string[] {
  if (!text) return [];
  try {
    const value: unknown = JSON.parse(text);
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------------------
// Every division at once, for the public picture
// ---------------------------------------------------------------------------

export async function loadPublicDivisions(db: Db): Promise<PublicDivision[]> {
  const tournament = await getTournament(db);
  if (!tournament) return [];
  const rows = await db.event.findMany({
    where: { tournamentId: tournament.id, ...REAL_DIVISION, OR: [{ pools: { some: {} } }, { entries: { some: { bracketSlot: { not: null } } } }] },
    orderBy: { createdAt: "asc" },
    include: divisionInclude,
  });
  const out: PublicDivision[] = [];
  for (const row of rows) out.push(publicDivision(await computeRow(db, row)));
  return out;
}

// ---------------------------------------------------------------------------
// Results as a file
// ---------------------------------------------------------------------------

// The division's results as a .csv file: placings, pool tables and every
// pool and bracket match. For the organiser only. A match's private note is
// never written to it.
export async function divisionResultsCsv(db: Db, eventId: string): Promise<{ fileName: string; text: string }> {
  const tournament = await requireTournament(db);
  const loaded = await loadDivision(db, eventId);
  const { row, rules, computed } = loaded;
  if (row.rehearsal) throw new HttpError(409, "The rehearsal has no results to download: its practice matches are not real results.");
  const corners = namesOf(divisionLook(tournament, row));
  const shown = publicDivision(loaded);
  const columns = tableColumns(rules);
  const entryOf = new Map(row.entries.map((entry) => [entry.personId, entry]));
  const tallies = await talliesFor(db, row.matches);
  const ruleSets = new Map((await db.ruleSet.findMany({ where: { id: { in: [...new Set(row.matches.map((match) => match.ruleSetId))] } } })).map((item) => [item.id, item]));
  const consent = (value: boolean | null) => (value === null ? "" : value ? "yes" : "no");
  const stamp = (date: Date | null) => (date ? date.toISOString() : "");

  const own = divisionDayOf(row);
  const dayWords = (dayId: string) => {
    const day = own.days.find((item) => item.id === dayId);
    if (!day) return "";
    return own.days.length > 1 ? `${dayName(day, own.days)}, ${dateText(day.date)}` : dateText(day.date);
  };
  const file: ResultsFile = {
    tournament: tournament.name,
    division: row.name,
    day: dayWords(own.dayId),
    bracketDay: own.bracketDayId !== own.dayId ? dayWords(own.bracketDayId) : undefined,
    corners,
    format: formatLabel(row.format, row.bracketType),
    ruleSet: `${row.ruleSet.name} (version ${row.ruleSet.version})`,
    ranking: describeRanking(rules.ranking),
    final: row.finalAt !== null,
    placings: shown.placings
      ? shown.placings.map((item) => ({ place: item.place, shared: item.shared, name: item.fighter.name, club: item.fighter.club, withdrawn: item.withdrawn === true }))
      : null,
    unplaced: (shown.withdrawn ?? [])
      .filter((fighter) => !(shown.placings ?? []).some((item) => item.fighter.id === fighter.id))
      .map((fighter) => ({ name: fighter.name, club: fighter.club })),
    columns: columns.map((column) => column.label),
    pools: [
      ...computed.pools.map((pool) => ({ name: poolName(pool.number), rows: pool.rows })),
      // The final pool's table comes after the pools.
      ...(computed.finalPool ? [{ name: FINAL_POOL_NAME, rows: computed.finalPool.rows }] : []),
    ].map((pool) => ({
      name: pool.name,
      rows: pool.rows.map((item) => ({
        rank: item.rank,
        tied: item.tied,
        name: entryOf.get(item.id)?.person.name ?? "",
        club: entryOf.get(item.id)?.person.club ?? "",
        fought: item.stats.fought,
        wins: item.stats.wins,
        losses: item.stats.losses,
        draws: item.stats.draws,
        pointsFor: item.stats.pointsFor,
        pointsAgainst: item.stats.pointsAgainst,
        doubles: item.stats.doubles,
        clean: item.stats.clean,
        dirty: item.stats.dirty,
        values: columns.map((column) => formatValue(item.values[column.index] ?? null)),
        placedBy: placedBy(item.separatedBy),
      })),
    })),
    notes: parseNotes(row.advanceNotes),
    matches: row.matches.map((match) => {
      const state = matchStatus(match);
      const finished = state === "finished";
      const used = ruleSets.get(match.ruleSetId);
      const winner = match.winner as Winner | null;
      return {
        stage: labelOf(match, row.bracketSize) ?? "",
        round: match.stage === "pool" || match.stage === "finalPool" ? match.round : null,
        ringNumber: match.ring.number,
        red: match.red.name,
        redClub: match.red.club,
        blue: match.blue.name,
        blueClub: match.blue.club,
        status: finished ? "finished" : match.startedAt !== null ? "on now" : "waiting",
        redScore: finished ? (match.redScore ?? 0) : null,
        blueScore: finished ? (match.blueScore ?? 0) : null,
        result: finished ? (winner === "red" || winner === "blue" ? corners[winner].toLowerCase() : (winner ?? "")) : "",
        winner: !finished || !winner ? "" : winner === "red" ? match.red.name : winner === "blue" ? match.blue.name : winner === "draw" ? "Draw" : "Both lost",
        reason: finished ? (match.endReason ?? "") : "",
        ending:
          finished && winner
            ? describeFinish(
                rules,
                { reason: (match.endReason ?? "endedEarly") as FinishReason, winner, side: (match.endSide ?? undefined) as Side | undefined },
                { red: match.red.name, blue: match.blue.name },
                corners,
              )
            : "",
        doubles: finished ? (tallies.get(match.id)?.doubles ?? 0) : null,
        startedAt: stamp(match.startedAt),
        finishedAt: stamp(match.finishedAt),
        ruleSet: used ? `${used.name} (version ${used.version})` : "",
        matchId: match.id,
        redId: match.redFighterId,
        blueId: match.blueFighterId,
        redRatingsId: match.red.hemaRatingsId ?? "",
        blueRatingsId: match.blue.hemaRatingsId ?? "",
        redRatingsConsent: consent(match.red.ratingsConsent),
        blueRatingsConsent: consent(match.blue.ratingsConsent),
        bracketPart: PART_WORDS[match.bracketPart] ?? "",
        day: dayWords(matchDayId(match.stage, own)),
      };
    }),
  };
  return { fileName: resultsFileName(row.name), text: buildResultsCsv(file) };
}
