// Reads a ring's matches from the data file and works out what its screens
// should show. Scores are always worked out here from the stored exchanges.
import type { Exchange, Prisma } from "@/generated/prisma/client";
import { readGearChecklist } from "@/lib/check-in";
import { gearAtRingOf, gearReady, gearSideState, gearWaitPublicText, sideNeedsCheck, type GearHold, type GearRoundDivision, type SnapshotGear } from "@/lib/gear-at-ring";
import { busyFighter, offeredToday, pickCurrent, pickOnDeck, restingFighter, waitingForText, type Busy, type Rest } from "@/lib/queue";
import { eventZone, type EventDay } from "@/lib/event-days";
import { dayOfMatch, loadDayContext } from "./days";
import {
  CLOCK_NOTICE_MS,
  DEVICE_ONLINE_MS,
  RING_SPLASH_MS,
  type BoardMatch,
  type BoardState,
  type CallInfo,
  type FighterInfo,
  type LastResult,
  type RingSnapshot,
  type SnapshotMatch,
} from "@/lib/ring-types";
import { describeFinish, describeScored, formatClock } from "@/lib/scoring/describe";
import { parseRuleSet, RECORDING_LEVELS, type RecordingLevel, type RuleSet } from "@/lib/scoring/ruleset-schema";
import {
  callEndsAt,
  computeMatchState,
  type FinishReason,
  type LogEntry,
  type MatchState,
  type Side,
  type Winner,
} from "@/lib/scoring/score";
import { needsWinner, stageLabel } from "@/lib/tournament/stage";
import type { Tournament } from "@/generated/prisma/client";
import { getTournament } from "./auth";
import type { DbOrTx } from "./db";
import { divisionLook, eventLook, namesOf } from "./looks";
import { ringSeenAt } from "./presence";

// How many waiting matches a scorekeeper is sent, so it can carry on offline.
const UPCOMING = 8;

export function rulesFromConfig(config: string): RuleSet {
  const parsed = parseRuleSet(JSON.parse(config));
  if (!parsed.ok) throw new Error(`A stored rule set is not valid: ${parsed.problems.join(" ")}`);
  return parsed.ruleSet;
}

// The level a division records at. Falls back to the rule set's own choice
// if the saved value is not one of the three, or asks for targets the rule
// set does not list.
export function recordingLevelFor(saved: string, rules: RuleSet): RecordingLevel {
  const level = (RECORDING_LEVELS as readonly string[]).includes(saved) ? (saved as RecordingLevel) : rules.recording.level;
  if (level === "detail" && rules.targets.length === 0) return "priority";
  return level;
}

export function toLogEntry(row: Pick<Exchange, "data" | "occurredAt">): LogEntry {
  return { ...(JSON.parse(row.data) as LogEntry), at: row.occurredAt.getTime() };
}

const fighter = (row: { name: string; club: string }): FighterInfo => ({ name: row.name, club: row.club });

// ---------------------------------------------------------------------------
// Who is fighting right now
// ---------------------------------------------------------------------------

// Everyone in a live match: person id to the rings they are fighting on. A
// match is live once it has started and until its result is confirmed.
export async function loadLiveFighters(db: DbOrTx): Promise<Map<string, number[]>> {
  const rows = await db.match.findMany({
    where: { status: "queued", startedAt: { not: null } },
    select: { redFighterId: true, blueFighterId: true, ring: { select: { number: true } } },
  });
  const live = new Map<string, number[]>();
  for (const row of rows) {
    for (const personId of [row.redFighterId, row.blueFighterId]) {
      const rings = live.get(personId) ?? [];
      if (!rings.includes(row.ring.number)) rings.push(row.ring.number);
      live.set(personId, rings);
    }
  }
  return live;
}

// Who is resting: each person's last fought match (one that started) and
// when its result was confirmed, and the event's rest time. Only results
// recent enough to matter are read.
export interface RestInfo {
  restMs: number;
  lastFinished: Map<string, number>;
  // The time on the server's clock that rest is measured at.
  now: number;
}

export async function loadRestInfo(db: DbOrTx, restSeconds: number, now: number): Promise<RestInfo> {
  const restMs = Math.max(0, restSeconds) * 1000;
  const lastFinished = new Map<string, number>();
  if (restMs > 0) {
    const rows = await db.match.findMany({
      where: { status: "finished", startedAt: { not: null }, finishedAt: { gt: new Date(now - restMs) } },
      select: { redFighterId: true, blueFighterId: true, finishedAt: true },
    });
    for (const row of rows) {
      const at = row.finishedAt?.getTime() ?? 0;
      for (const personId of [row.redFighterId, row.blueFighterId]) {
        if ((lastFinished.get(personId) ?? 0) < at) lastFinished.set(personId, at);
      }
    }
  }
  return { restMs, lastFinished, now };
}

// The fighter of a match who is still resting, unless the match has
// started or the organiser put it on now.
export function restInMatch(row: Pick<QueuedRow, "red" | "blue" | "startedAt" | "restWaived">, rest: RestInfo | undefined): Rest | null {
  if (!rest || row.startedAt !== null || row.restWaived) return null;
  return restingFighter(row, rest.lastFinished, rest.restMs, rest.now);
}

// The fighter of a match who is in a live match on another ring, if either
// is. "only" limits the check to one of the two fighters.
export async function busyInMatch(db: DbOrTx, matchId: string, only?: Side): Promise<Busy | null> {
  const match = await db.match.findUnique({
    where: { id: matchId },
    select: { red: { select: { id: true, name: true } }, blue: { select: { id: true, name: true } }, ring: { select: { number: true } } },
  });
  if (!match) return null;
  const live = await loadLiveFighters(db);
  if (!only) return busyFighter(match, match.ring.number, live);
  const elsewhere = (live.get(match[only].id) ?? []).filter((number) => number !== match.ring.number);
  return elsewhere.length > 0 ? { side: only, name: match[only].name, ringNumber: Math.min(...elsewhere) } : null;
}

// A plain message if either fighter of a match is in a live match on another
// ring, or null if both are free.
export async function liveClash(db: DbOrTx, matchId: string): Promise<string | null> {
  const busy = await busyInMatch(db, matchId);
  if (!busy) return null;
  return `${busy.name} is in a match on ring ${busy.ringNumber} that has not finished, so this match cannot start yet. It keeps its place and comes back as soon as both fighters are free.`;
}

// ---------------------------------------------------------------------------
// A ring's list of undecided matches
// ---------------------------------------------------------------------------

// Each fighter's entries come along (a few small columns), for the gear
// check at the ring: whether they are held at the gear table, and when a
// full check last passed at a ring.
const gearEntries = { entries: { select: { eventId: true, gearHeld: true, gearRingPassedAt: true } } } satisfies Prisma.PersonInclude;

export const queuedInclude = {
  event: true,
  red: { include: gearEntries },
  blue: { include: gearEntries },
  ruleSet: true,
  ring: true,
  pool: true,
  exchanges: { orderBy: { seq: "asc" } },
} satisfies Prisma.MatchInclude;

// "Pool B", "Quarter-final", "Losers final", or null for a match added by
// hand.
export function stageOf(row: {
  stage: string | null;
  round: number | null;
  pool: { number: number } | null;
  bracketPart?: string | null;
  event?: { bracketSize: number | null } | null;
}): string | null {
  return stageLabel({ stage: row.stage, round: row.round, poolNumber: row.pool?.number ?? null, part: row.bracketPart ?? null, bracketSize: row.event?.bracketSize ?? null });
}

// The next matches the ring could start after the one it is on. See
// pickOnDeck in src/lib/queue.ts.
export function onDeckRows(queue: RingQueue, count = 2): QueuedRow[] {
  const entries = queue.rows.map((row) => ({
    id: row.id,
    started: row.startedAt !== null,
    busy: queue.busy.get(row.id) ?? null,
    rest: queue.rest.get(row.id) ?? null,
    gear: queue.gear.get(row.id) ?? null,
  }));
  return pickOnDeck(entries, queue.current?.id ?? null, count, queue.now)
    .map((entry) => queue.rows.find((row) => row.id === entry.id))
    .filter((row): row is QueuedRow => row !== undefined);
}

export type QueuedRow = Prisma.MatchGetPayload<{ include: typeof queuedInclude }>;

// ---------------------------------------------------------------------------
// Gear checked at the ring (see src/lib/gear-at-ring.ts)
// ---------------------------------------------------------------------------

type GearRow = Pick<QueuedRow, "eventId" | "event"> & {
  red: { id: string; name: string; entries: QueuedRow["red"]["entries"] };
  blue: { id: string; name: string; entries: QueuedRow["blue"]["entries"] };
};

// What the scorekeeper is told about gear for a match. Null when the
// division does not check gear at the ring.
export function gearForRow(row: GearRow): SnapshotGear | null {
  const mode = gearAtRingOf(row.event.gearAtRing);
  if (mode === "none") return null;
  const side = (person: GearRow["red"]) => {
    const entry = person.entries.find((item) => item.eventId === row.eventId) ?? null;
    return { needed: sideNeedsCheck(mode, entry), held: entry?.gearHeld ?? false, personId: person.id };
  };
  return {
    mode,
    checklist: mode === "full" ? readGearChecklist(row.event.gearChecklist) : [],
    divisionId: row.eventId,
    red: side(row.red),
    blue: side(row.blue),
  };
}

// The fighter of a match whose gear keeps it waiting, if either: sent to
// the gear table first, then not checked at the ring yet.
export function gearHoldInMatch(row: GearRow): GearHold | null {
  const gear = gearForRow(row);
  if (!gear) return null;
  for (const side of ["red", "blue"] as const) {
    if (gear[side].held) return { side, name: row[side].name, waiting: "table" };
  }
  for (const side of ["red", "blue"] as const) {
    if (gear[side].needed) return { side, name: row[side].name, waiting: "check" };
  }
  return null;
}

// Whether gear lets a match start now, from what the server has: the
// division's setting and the fighters' entries, which every gear check
// recorded at the ring updates. Null when it may start, or why not in
// plain words.
export function gearStopsStart(row: GearRow, corners: { red: string; blue: string }): string | null {
  const gear = gearForRow(row);
  if (!gear) return null;
  const states = { red: gearSideState(gear, "red"), blue: gearSideState(gear, "blue") };
  if (gearReady(states)) return null;
  for (const side of ["red", "blue"] as const) {
    if (states[side] === "held") return `${row[side].name} was sent to the gear table, so this match cannot start until their gear is passed again.`;
  }
  const missing = (["red", "blue"] as const).filter((side) => states[side] === "confirm");
  const what = gear.mode === "sticker" ? "gear sticker" : "gear check";
  return `Confirm the ${what} for ${missing.map((side) => `${row[side].name} (${corners[side]})`).join(" and ")} in the gear check list before the match starts.`;
}

// The gear check round on a ring: everyone due to fight in its waiting
// matches, in a division that checks gear at the ring, in the order of
// their first match there. A match that has started needs no more checks.
export function gearRoundOf(rows: readonly QueuedRow[]): GearRoundDivision[] {
  const divisions = new Map<string, GearRoundDivision>();
  const seen = new Set<string>();
  for (const row of rows) {
    if (row.startedAt !== null) continue;
    const gear = gearForRow(row);
    if (!gear) continue;
    let division = divisions.get(row.eventId);
    if (!division) {
      division = { divisionId: row.eventId, division: row.event.name, mode: gear.mode, checklist: gear.checklist, people: [] };
      divisions.set(row.eventId, division);
    }
    for (const side of ["red", "blue"] as const) {
      const key = `${row.eventId}:${row[side].id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      division.people.push({
        personId: row[side].id,
        name: row[side].name,
        club: row[side].club,
        needed: gear[side].needed,
        held: gear[side].held,
        matchId: row.id,
        side,
      });
    }
  }
  return [...divisions.values()];
}

// True while a ring's gear check round is open: someone due to fight there
// has not been checked yet.
export function gearRoundOpen(rows: readonly QueuedRow[]): boolean {
  return gearRoundOf(rows).some((division) => division.people.some((person) => person.needed && !person.held));
}

export const queuedOrder = [{ position: "asc" }, { createdAt: "asc" }] satisfies Prisma.MatchOrderByWithRelationInput[];

export interface RingQueue {
  ringNumber: number;
  // The ring's undecided matches of the running day in their listed order,
  // and any match of another day that has already started.
  rows: QueuedRow[];
  // The ring's undecided matches of other days, which it does not offer
  // today (see offeredToday in src/lib/queue.ts).
  otherDays: QueuedRow[];
  // The fighter keeping a match from starting, by match id.
  busy: Map<string, Busy>;
  // The fighter still resting, by match id, and the time rest was measured
  // at (undefined when rest was not looked at).
  rest: Map<string, Rest>;
  // The fighter sent to the gear table from a ring, by match id.
  gear: Map<string, GearHold>;
  now: number | undefined;
  // The match the ring is on or should start next. See src/lib/queue.ts.
  current: QueuedRow | null;
  // Every other undecided match, in order.
  waiting: QueuedRow[];
  // Matches passed over for now because a fighter is busy elsewhere.
  skippedIds: Set<string>;
}

// Which day is running, for an event of several days (see loadDayFilter).
export interface DayFilter {
  days: EventDay[];
  currentDayId: string;
}

// Whether a match is not of the running day. Always false on a one-day
// event.
// The rehearsal's practice match belongs to no day: it is offered whichever
// day is running.
export function isOtherDay(row: Pick<QueuedRow, "stage" | "event">, day: DayFilter | undefined): boolean {
  if (!day || day.days.length < 2) return false;
  if (row.event.rehearsal) return false;
  return dayOfMatch(row, day.days) !== day.currentDayId;
}

export async function loadDayFilter(db: DbOrTx, now = Date.now()): Promise<DayFilter> {
  const context = await loadDayContext(db, now);
  return { days: context.days, currentDayId: context.current.dayId };
}

// "rest" is who is resting (see loadRestInfo). Left out, rest is not
// looked at. "day" is the running day: left out, every match counts as
// today's.
export function arrangeQueue(ringNumber: number, all: QueuedRow[], live: ReadonlyMap<string, readonly number[]>, restInfo?: RestInfo, day?: DayFilter): RingQueue {
  const entryOf = (row: QueuedRow) => ({ started: row.startedAt !== null, otherDay: isOtherDay(row, day) });
  const rows = all.filter((row) => offeredToday(entryOf(row)));
  const otherDays = all.filter((row) => !offeredToday(entryOf(row)));
  const busy = new Map<string, Busy>();
  const rest = new Map<string, Rest>();
  const gear = new Map<string, GearHold>();
  for (const row of rows) {
    if (row.startedAt !== null) continue;
    const found = busyFighter(row, ringNumber, live);
    if (found) busy.set(row.id, found);
    const held = gearHoldInMatch(row);
    if (held) gear.set(row.id, held);
    const resting = restInMatch(row, restInfo);
    if (resting) rest.set(row.id, resting);
  }
  const pick = pickCurrent(
    all.map((row) => ({ id: row.id, ...entryOf(row), busy: busy.get(row.id) ?? null, rest: rest.get(row.id) ?? null, gear: gear.get(row.id) ?? null })),
    { now: restInfo?.now },
  );
  return {
    ringNumber,
    rows,
    otherDays,
    busy,
    rest,
    gear,
    now: restInfo?.now,
    current: rows.find((row) => row.id === pick.currentId) ?? null,
    waiting: rows.filter((row) => row.id !== pick.currentId),
    skippedIds: new Set(pick.skippedIds),
  };
}

// What to say when the first match in a ring's list had to be passed over.
// A fighter who is resting is named without the time: the screens that show
// this line write the time themselves, in their own clock.
export function waitingForLine(queue: RingQueue): string | null {
  const first = queue.rows.find((row) => queue.skippedIds.has(row.id));
  if (!first) return null;
  const busy = queue.busy.get(first.id);
  if (busy) return waitingForText(busy);
  const held = queue.gear.get(first.id);
  if (held) return gearWaitPublicText(held);
  const rest = queue.rest.get(first.id);
  return rest ? restWaitText(rest) : null;
}

// "Waiting for Rowan Pike, resting between fights".
export function restWaitText(rest: Pick<Rest, "name">): string {
  return `Waiting for ${rest.name}, resting between fights`;
}

// The final call under way in a match, with the times on the server's clock.
export function callInfo(rules: RuleSet, state: MatchState, names: { red: string; blue: string }): CallInfo | null {
  if (!state.call || state.started) return null;
  return {
    side: state.call.side,
    name: names[state.call.side],
    startedAt: state.call.at ?? 0,
    endsAt: callEndsAt(rules, state.call),
  };
}

// The bracket matches still to be made on a ring, by stage name (see
// src/lib/server/to-come.ts). Imported when needed: that file reads every
// division, which reads this one.
async function toComeOnRing(db: DbOrTx, ringNumber: number, now: number): Promise<string[]> {
  const { loadToComeOnRing } = await import("./to-come");
  return loadToComeOnRing(db, ringNumber, now);
}

// What each ring is offering now, by match id, for the bracket's "Next" and
// "Final call" chips (see src/lib/bracket-next.ts): each ring's current
// match from pickCurrent, while it has not started.
export function ringPicksOf(queues: readonly RingQueue[]): Map<string, { called: boolean }> {
  const picks = new Map<string, { called: boolean }>();
  for (const queue of queues) {
    const row = queue.current;
    if (!row || row.startedAt !== null) continue;
    const state = computeMatchState(rulesFromConfig(row.ruleSet.config), row.exchanges.map(toLogEntry));
    if (state.started) continue;
    picks.set(row.id, { called: state.call !== null && state.call !== undefined });
  }
  return picks;
}

// The same, read from the data file, for a page that has no queues of its own.
export async function loadRingPicks(db: DbOrTx, now = Date.now()): Promise<Map<string, { called: boolean }>> {
  const tournament = await getTournament(db);
  if (!tournament) return new Map();
  const [queued, live, rest, dayFilter] = await Promise.all([
    db.match.findMany({ where: { status: "queued", ring: { number: { lte: tournament.ringCount } } }, orderBy: queuedOrder, include: queuedInclude }),
    loadLiveFighters(db),
    loadRestInfo(db, tournament.restSeconds, now),
    loadDayFilter(db, now),
  ]);
  const queues: RingQueue[] = [];
  for (let number = 1; number <= tournament.ringCount; number++) {
    queues.push(arrangeQueue(number, queued.filter((row) => row.ring.number === number), live, rest, dayFilter));
  }
  return ringPicksOf(queues);
}

// Whether a ring's scorekeeper has been heard from lately, and whether a
// screen has only just claimed the ring.
export interface RingLink {
  // Null when no screen has claimed the ring.
  connected: boolean | null;
  splashUntil: number | null;
}

export async function loadRingLinks(db: DbOrTx, codeEpoch: number, now: number): Promise<Map<number, RingLink>> {
  const claims = await db.deviceRing.findMany({ where: { device: { codeEpoch } } });
  const links = new Map<number, RingLink>();
  for (const claim of claims) {
    const link = links.get(claim.ringNumber) ?? { connected: false, splashUntil: null };
    if (now - ringSeenAt(claim) < DEVICE_ONLINE_MS) link.connected = true;
    const until = claim.claimedAt.getTime() + RING_SPLASH_MS;
    if (until > now && (link.splashUntil === null || until > link.splashUntil)) link.splashUntil = until;
    links.set(claim.ringNumber, link);
  }
  return links;
}

function lastResultFrom(
  tournament: Tournament,
  finished: Prisma.MatchGetPayload<{ include: { red: true; blue: true; ruleSet: true; event: true } }> | null,
): LastResult | null {
  if (!finished || !finished.winner) return null;
  const reason = (finished.endReason ?? "endedEarly") as FinishReason;
  const look = divisionLook(tournament, finished.event);
  return {
    matchId: finished.id,
    ...(finished.event.rehearsal ? { rehearsal: true } : {}),
    reason,
    finishedAt: (finished.finishedAt ?? new Date(0)).getTime(),
    red: fighter(finished.red),
    blue: fighter(finished.blue),
    score: { red: finished.redScore ?? 0, blue: finished.blueScore ?? 0 },
    winner: finished.winner as Winner,
    text: describeFinish(
      rulesFromConfig(finished.ruleSet.config),
      { reason, winner: finished.winner as Winner, side: (finished.endSide ?? undefined) as Side | undefined },
      { red: finished.red.name, blue: finished.blue.name },
      namesOf(look),
    ),
    look,
  };
}

async function loadRing(db: DbOrTx, ringNumber: number, now = Date.now()) {
  const tournament = await getTournament(db);
  if (!tournament || ringNumber < 1 || ringNumber > tournament.ringCount) return null;
  const ring = await db.ring.findUnique({
    where: { tournamentId_number: { tournamentId: tournament.id, number: ringNumber } },
  });
  if (!ring) return null;
  const [rows, finished, live, rest, day] = await Promise.all([
    db.match.findMany({ where: { ringId: ring.id, status: "queued" }, orderBy: queuedOrder, include: queuedInclude }),
    db.match.findFirst({
      where: { ringId: ring.id, status: "finished" },
      // Newest first. Two results confirmed in the same instant go by their
      // place in the list.
      orderBy: [{ finishedAt: "desc" }, { position: "desc" }],
      include: { red: true, blue: true, ruleSet: true, event: true },
    }),
    loadLiveFighters(db),
    loadRestInfo(db, tournament.restSeconds, now),
    loadDayFilter(db, now),
  ]);
  return { tournament, queue: arrangeQueue(ringNumber, rows, live, rest, day), lastResult: lastResultFrom(tournament, finished) };
}

// ---------------------------------------------------------------------------
// The scorekeeper's picture of a ring
// ---------------------------------------------------------------------------

export async function loadRingSnapshot(db: DbOrTx, ringNumber: number, now = Date.now()): Promise<RingSnapshot | null> {
  const loaded = await loadRing(db, ringNumber, now);
  if (!loaded) return null;
  const { tournament, queue, lastResult } = loaded;

  // Every match that has started, and the next few that have not, in order.
  let unstarted = 0;
  const sent = queue.rows.filter((row) => row.startedAt !== null || unstarted++ < UPCOMING);

  const ruleSets: Record<string, RuleSet> = {};
  const matches: SnapshotMatch[] = sent.map((row) => {
    if (!ruleSets[row.ruleSetId]) ruleSets[row.ruleSetId] = rulesFromConfig(row.ruleSet.config);
    return {
      id: row.id,
      division: row.event.name,
      stage: stageOf(row),
      needsWinner: needsWinner(row.stage, row.bracketPart),
      suddenDeathOnly: row.suddenDeath,
      ruleSetId: row.ruleSetId,
      recording: recordingLevelFor(row.event.recordingLevel, ruleSets[row.ruleSetId]),
      red: fighter(row.red),
      blue: fighter(row.blue),
      entries: row.exchanges.map(toLogEntry),
      busy: queue.busy.get(row.id) ?? null,
      rest: queue.rest.get(row.id) ?? null,
      look: divisionLook(tournament, row.event),
      gear: gearForRow(row),
      ...(row.event.rehearsal ? { rehearsal: true } : {}),
    };
  });

  return {
    serverNow: now,
    tournamentName: tournament.name,
    look: eventLook(tournament),
    ringNumber,
    ruleSets,
    matches,
    waitingCount: queue.rows.length,
    lastResult,
    gearRound: gearRoundOf(queue.rows),
    toCome: unstarted <= 2 ? await toComeOnRing(db, ringNumber, now) : [],
    clock: { zone: eventZone(tournament.timeZone), hour24: tournament.hour24 },
    restSeconds: tournament.restSeconds,
  };
}

// ---------------------------------------------------------------------------
// The scoreboard's picture of a ring
// ---------------------------------------------------------------------------

export function boardMatch(row: QueuedRow, now: number, tournament: Tournament): BoardMatch {
  const rules = rulesFromConfig(row.ruleSet.config);
  const state = computeMatchState(rules, row.exchanges.map(toLogEntry));
  const names = { red: row.red.name, blue: row.blue.name };
  const look = divisionLook(tournament, row.event);
  const corners = namesOf(look);
  const timeLimitMs = state.clockLimitMs;
  const suddenDeathFromMs = state.suddenDeath?.fromMs ?? null;
  // Tell both corners when the clock was adjusted, in the same terms the
  // scoreboard's clock uses (time left when there is a limit).
  let clockNotice: { text: string; until: number } | null = null;
  if (state.clockSet && state.clockSet.at !== null && state.clockSet.at + CLOCK_NOTICE_MS > now) {
    const shown =
      timeLimitMs === null ? Math.max(0, state.clockSet.toMs - (suddenDeathFromMs ?? 0)) : Math.max(0, timeLimitMs - state.clockSet.toMs);
    clockNotice = { text: `Clock set to ${formatClock(shown)}`, until: state.clockSet.at + CLOCK_NOTICE_MS };
  }
  return {
    id: row.id,
    division: row.event.name,
    ...(row.event.rehearsal ? { rehearsal: true } : {}),
    stage: stageOf(row),
    red: fighter(row.red),
    blue: fighter(row.blue),
    look,
    started: state.started,
    score: state.score,
    doubles: state.doubles,
    penalties: {
      red: { calls: state.penalties.red.calls, lastLabel: state.penalties.red.lastLabel },
      blue: { calls: state.penalties.blue.calls, lastLabel: state.penalties.blue.lastLabel },
    },
    clock: state.clock,
    timeLimitMs,
    suddenDeathFromMs,
    clockNotice,
    lastExchange: state.last ? describeScored(rules, state.last, corners) : null,
    // The same, with the fighters' names in place of the corners', for the
    // scoreboard's last action bar. The id tells the board when it is new.
    lastAction: state.last ? { id: state.last.entry.id, text: describeScored(rules, state.last, names) } : null,
    finishText: state.finish ? describeFinish(rules, state.finish, names, corners) : null,
    phase: state.phase,
    onHold: state.onHold,
    holdSince: state.holdSince,
    call: callInfo(rules, state, names),
    gearCheck: !state.started && gearStopsStart(row, corners) !== null,
  };
}

export async function loadBoardState(db: DbOrTx, ringNumber: number, now = Date.now()): Promise<BoardState | null> {
  const loaded = await loadRing(db, ringNumber, now);
  if (!loaded) return null;
  const { tournament, queue, lastResult } = loaded;
  const link = (await loadRingLinks(db, tournament.codeEpoch, now)).get(ringNumber) ?? { connected: null, splashUntil: null };

  // On deck: the next match after the current one that could start.
  const onDeck = onDeckRows(queue, 1)[0] ?? null;
  const queued = queue.rows.filter((row) => row.id !== queue.current?.id && row.startedAt === null).length;

  return {
    serverNow: now,
    tournamentName: tournament.name,
    look: eventLook(tournament),
    ringNumber,
    splashUntil: link.splashUntil,
    scorekeeperConnected: link.connected,
    current: queue.current ? boardMatch(queue.current, now, tournament) : null,
    onDeck: onDeck
      ? { division: onDeck.event.name, stage: stageOf(onDeck), red: fighter(onDeck.red), blue: fighter(onDeck.blue), look: divisionLook(tournament, onDeck.event) }
      : null,
    queued,
    toCome: queued === 0 ? await toComeOnRing(db, ringNumber, now) : [],
    lastResult,
    waitingFor: waitingForLine(queue),
    gearRound: (queue.current === null || queue.current.startedAt === null) && gearRoundOpen(queue.rows),
  };
}
