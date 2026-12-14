// Builds the public picture of the whole event: every ring's current match,
// what is waiting, and what has finished. The overview screens and the live
// page both read it, and neither needs a sign-in, so this file is where "what
// may a spectator see" is decided.
//
// Every object below is written out field by field. Nothing is copied
// wholesale from a database row, so a new private column can never leak by
// accident. Never add here: a match's private note (endNote), the reason
// written against a penalty or a clock change, the list of entries, or
// anything about a person beyond their name and club.
//
// Pool tables, brackets and placings come from publicDivision in
// divisions.ts, which is built the same way.
//
// The rehearsal division (see rehearsal.ts) is left out entirely: its
// division, its practice matches, their results and its made-up fighters.
// A ring fighting its rehearsal match shows here as if that match were not
// listed.
import crypto from "node:crypto";
import { gearWaitLiveText } from "@/lib/gear-at-ring";
import { waitingForText } from "@/lib/queue";
import {
  FINISHED_LIMIT,
  type PublicCurrent,
  type PublicFighter,
  type PublicResult,
  type PublicRing,
  type PublicScorecard,
  type PublicState,
  type PublicWaiting,
} from "@/lib/public-types";
import type { Prisma } from "@/generated/prisma/client";
import { howItEnded } from "@/lib/overview";
import { describeFinish, describeScored, formatClock, type CornerNames } from "@/lib/scoring/describe";
import type { RuleSet } from "@/lib/scoring/ruleset-schema";
import { formatLabel } from "@/lib/tournament/formats";
import { computeMatchState, type FinishReason, type Side, type Winner } from "@/lib/scoring/score";
import { getTournament } from "./auth";
import { clockAt, dayName, divisionDays, eventZone } from "@/lib/event-days";
import { publicMoment } from "@/lib/schedule";
import { dayOfMatch } from "./days";
import type { Db } from "./db";
import { loadPublicDivisions } from "./divisions";
import { divisionLook, eventLook, namesOf } from "./looks";
import { dbFile } from "./paths";
import { REAL_DIVISION, REAL_MATCH } from "./rehearsal-filter";
import { plannedStarts } from "./planner";
import {
  arrangeQueue,
  loadDayFilter,
  callInfo,
  loadLiveFighters,
  loadRestInfo,
  restWaitText,
  loadRingLinks,
  queuedInclude,
  queuedOrder,
  ringPicksOf,
  rulesFromConfig,
  stageOf,
  toLogEntry,
  type QueuedRow,
  type RingQueue,
} from "./ring-state";
import { markDivisionsNext } from "@/lib/bracket-next";
import { bracketMatchesToCome, toComeOnRing } from "@/lib/to-come";

const publicFighter = (row: { id: string; name: string; club: string }): PublicFighter => ({
  id: row.id,
  name: row.name,
  club: row.club,
});

type FinishedRow = Prisma.MatchGetPayload<{ include: { event: true; red: true; blue: true; ring: true; pool: true } }>;

// A confirmed result, field by field. "winner" must be set.
function publicResult(row: FinishedRow, rules: RuleSet, corners: CornerNames): PublicResult {
  const reason = (row.endReason ?? "endedEarly") as FinishReason;
  return {
    id: row.id,
    ringNumber: row.ring.number,
    division: row.event.name,
    divisionId: row.eventId,
    stage: stageOf(row),
    red: publicFighter(row.red),
    blue: publicFighter(row.blue),
    score: { red: row.redScore ?? 0, blue: row.blueScore ?? 0 },
    winner: row.winner as Winner,
    reason,
    text: describeFinish(
      rules,
      { reason, winner: row.winner as Winner, side: (row.endSide ?? undefined) as Side | undefined },
      { red: row.red.name, blue: row.blue.name },
      corners,
    ),
    finishedAt: (row.finishedAt ?? new Date(0)).getTime(),
  };
}

// The scorecard of one finished match, for the live page: its result and
// every exchange that counted, in order, in the division's corner names.
// Exchanges that were taken back are left out. Penalties are worded
// without the reason written against them, and the private note is never
// read. Null for a match that is not finished.
export async function loadPublicScorecard(db: Db, matchId: string): Promise<PublicScorecard | null> {
  const tournament = await getTournament(db);
  if (!tournament) return null;
  const row = await db.match.findUnique({
    where: { id: matchId },
    include: { event: true, red: true, blue: true, ring: true, pool: true, ruleSet: true, exchanges: { orderBy: { seq: "asc" } } },
  });
  if (!row || row.status !== "finished" || !row.winner || row.event.rehearsal) return null;
  const rules = rulesFromConfig(row.ruleSet.config);
  const corners = namesOf(divisionLook(tournament, row.event));
  const entries = row.exchanges.map(toLogEntry);
  const state = computeMatchState(rules, entries);
  const scored = new Map(state.log.map((item) => [item.entry.id, item]));
  const exchanges: PublicScorecard["exchanges"] = [];
  for (const entry of entries) {
    const item = scored.get(entry.id);
    if (item && !item.voided) exchanges.push({ clock: formatClock(entry.clockMs), text: describeScored(rules, item, corners) });
    if (entry.kind === "sudden_death_start" && state.suddenDeath?.id === entry.id) {
      exchanges.push({ clock: formatClock(entry.clockMs), text: "Level at time: sudden death" });
    }
  }
  const result = publicResult(row, rules, corners);
  return { result, ending: howItEnded(result.reason), exchanges };
}

export async function loadPublicState(db: Db, now = Date.now()): Promise<PublicState | null> {
  const tournament = await getTournament(db);
  if (!tournament) return null;

  const [queued, finished, live, links, divisions, events, rest, dayFilter] = await Promise.all([
    db.match.findMany({
      where: { status: "queued", ring: { number: { lte: tournament.ringCount } }, ...REAL_MATCH },
      orderBy: queuedOrder,
      include: queuedInclude,
    }),
    db.match.findMany({
      where: { status: "finished", ...REAL_MATCH },
      // Newest first. Two results confirmed in the same instant go by their
      // place in the list.
      orderBy: [{ finishedAt: "desc" }, { position: "desc" }],
      take: FINISHED_LIMIT,
      include: { event: true, red: true, blue: true, ruleSet: true, ring: true, pool: true },
    }),
    loadLiveFighters(db),
    loadRingLinks(db, tournament.codeEpoch, now),
    loadPublicDivisions(db),
    db.event.findMany({ where: { tournamentId: tournament.id, ...REAL_DIVISION }, orderBy: { createdAt: "asc" }, include: { entries: { where: { status: "entered" }, select: { personId: true } } } }),
    loadRestInfo(db, tournament.restSeconds, now),
    loadDayFilter(db, now),
  ]);

  // Each division's look, and the corner names to word its matches with.
  const divisionLooks: PublicState["divisionLooks"] = events.map((event) => ({ divisionId: event.id, look: divisionLook(tournament, event) }));
  const cornersOf = (eventId: string) => namesOf(divisionLooks.find((item) => item.divisionId === eventId)?.look ?? eventLook(tournament));

  // Reading a stored rule set is the slow part, so each is read once.
  const parsed = new Map<string, RuleSet>();
  const rulesOf = (row: { ruleSetId: string; ruleSet: { config: string } }): RuleSet => {
    let rules = parsed.get(row.ruleSetId);
    if (!rules) {
      rules = rulesFromConfig(row.ruleSet.config);
      parsed.set(row.ruleSetId, rules);
    }
    return rules;
  };

  // The days, on an event of several days only: a one-day event's picture
  // is exactly as before.
  const multi = dayFilter.days.length > 1;
  const results: PublicResult[] = [];
  for (const row of finished) {
    if (!row.winner) continue;
    const result = publicResult(row, rulesOf(row), cornersOf(row.eventId));
    results.push(multi ? { ...result, dayId: dayOfMatch(row, dayFilter.days) } : result);
  }

  const current = (row: QueuedRow): PublicCurrent => {
    const rules = rulesOf(row);
    const state = computeMatchState(rules, row.exchanges.map(toLogEntry));
    const names = { red: row.red.name, blue: row.blue.name };
    return {
      id: row.id,
      division: row.event.name,
      divisionId: row.eventId,
      stage: stageOf(row),
      red: publicFighter(row.red),
      blue: publicFighter(row.blue),
      started: state.started,
      score: { red: state.score.red, blue: state.score.blue },
      clock: { running: state.clock.running, elapsedMs: state.clock.elapsedMs, anchorAt: state.clock.anchorAt },
      timeLimitMs: state.clockLimitMs,
      suddenDeathFromMs: state.suddenDeath?.fromMs ?? null,
      phase: state.phase,
      onHold: state.onHold,
      holdSince: state.holdSince,
      finishText: state.finish ? describeFinish(rules, state.finish, names, cornersOf(row.eventId)) : null,
      finish: state.finish ? { winner: state.finish.winner, reason: state.finish.reason } : null,
      call: callInfo(rules, state, names),
    };
  };

  // About when each waiting match may start, from the day planner (kept
  // between pictures: see plannedTimes).
  const starts = await plannedTimes(db, now, timesKey(queued, finished, dayFilter.currentDayId));
  // Written in the event's time zone and on its clock ("11:40 am"), the
  // same on every screen whatever its own settings.
  const zone = eventZone(tournament.timeZone);
  // A time that rounds down to now or earlier is "soon", never left blank,
  // so a ring's list never has a gap between two timed matches.
  const aboutOf = (matchId: string): { about: string } | { soon: true } | undefined => {
    const at = starts.get(matchId);
    if (at === undefined) return undefined;
    const shown = publicMoment(at);
    return shown > now ? { about: clockAt(shown, zone, tournament.hour24) } : { soon: true };
  };

  // Bracket matches still to be made on each ring, of today's brackets.
  const toCome = bracketMatchesToCome(divisions, tournament.ringCount, (divisionId) => {
    if (!multi) return true;
    const event = events.find((item) => item.id === divisionId);
    return event ? divisionDays(event, dayFilter.days).bracketDayId === dayFilter.currentDayId : true;
  });
  const rings: PublicRing[] = [];
  const queues: RingQueue[] = [];
  for (let number = 1; number <= tournament.ringCount; number++) {
    const queue = arrangeQueue(
      number,
      queued.filter((row) => row.ring.number === number),
      live,
      rest,
      dayFilter,
    );
    queues.push(queue);
    // The match on deck never gets a time: the ring's next match, or, while
    // the ring is fighting (or held), the first waiting match free to start.
    const onDeck = queue.current && queue.current.startedAt === null ? queue.current.id : (queue.waiting.find((row) => !queue.busy.has(row.id) && !queue.gear.get(row.id) && !queue.rest.has(row.id))?.id ?? null);
    const waiting: PublicWaiting[] = queue.waiting.map((row) => {
      const busy = queue.busy.get(row.id);
      const resting = queue.rest.get(row.id);
      const about = row.id === onDeck ? undefined : aboutOf(row.id);
      return {
        id: row.id,
        division: row.event.name,
        divisionId: row.eventId,
        stage: stageOf(row),
        red: publicFighter(row.red),
        blue: publicFighter(row.blue),
        waitingFor: busy ? waitingForText(busy) : queue.gear.get(row.id) ? gearWaitLiveText(queue.gear.get(row.id)!) : resting ? restWaitText(resting) : null,
        ...(about ?? {}),
      };
    });
    rings.push({
      number,
      connected: links.get(number)?.connected ?? null,
      current: queue.current ? current(queue.current) : null,
      waiting,
      lastResult: results.find((result) => result.ringNumber === number) ?? null,
      toCome: toComeOnRing(toCome, number),
    });
  }

  return {
    serverNow: now,
    tournamentName: tournament.name,
    look: eventLook(tournament),
    divisionLooks,
    pageSeconds: tournament.overviewPageSeconds,
    scorecardSeconds: tournament.scorecardSeconds,
    rings,
    finished: results,
    divisions: markDivisionsNext(divisions, ringPicksOf(queues)),
    allDivisions: events.map((event) => {
      const item = { id: event.id, name: event.name, format: formatLabel(event.format, event.bracketType) };
      if (!multi) return item;
      const own = divisionDays(event, dayFilter.days);
      return { ...item, dayId: own.dayId, bracketDayId: own.bracketDayId, startTime: event.startTime, entrants: event.entries.map((entry) => entry.personId) };
    }),
    ...(multi
      ? { days: dayFilter.days.map((day) => ({ id: day.id, name: dayName(day, dayFilter.days), date: day.date })), currentDayId: dayFilter.currentDayId }
      : {}),
  };
}

// ---------------------------------------------------------------------------
// Rough times, kept between pictures
// ---------------------------------------------------------------------------

// The planner reads the whole day and lays every match out, which is far
// more work than the rest of the picture. Its answer is kept and only
// worked out again when the rings' lists change (a match starts, ends, is
// moved or added: see timesKey) or after this long, as the day moves on.
// A score being entered changes nothing here. On a busy day with many
// rings a match starts or ends every few seconds, so it is never worked out
// more often than TIMES_MIN_MS: a time a few seconds old is still "about".
// Which match is on deck (and so has no time) is always read afresh.
export const TIMES_CACHE_MS = 60_000;
export const TIMES_MIN_MS = 15_000;

interface KeptTimes {
  file: string;
  key: string;
  at: number;
  starts: Map<string, number>;
}

const timesHolder = globalThis as unknown as { __publicTimes?: KeptTimes | null; __publicTimesRuns?: number };

// How many times the planner has been run for the public picture, for the
// tests.
export function publicTimesRuns(): number {
  return timesHolder.__publicTimesRuns ?? 0;
}

// Forgets the kept times, after a backup is put back in place of the data
// file.
export function forgetPublicTimes(): void {
  timesHolder.__publicTimes = null;
}

// What the planned times depend on: every waiting match's ring, place and
// start, the newest result, and the running day.
function timesKey(queued: readonly QueuedRow[], finished: readonly { id: string }[], dayId: string): string {
  const rows = queued.map((row) => `${row.id}:${row.ring.number}:${row.position}:${row.startedAt?.getTime() ?? 0}:${row.restWaived ? 1 : 0}`).join(",");
  return crypto.createHash("sha1").update(`${dayId}|${finished[0]?.id ?? ""}|${finished.length}|${rows}`).digest("hex");
}

async function plannedTimes(db: Db, now: number, key: string): Promise<Map<string, number>> {
  const kept = timesHolder.__publicTimes;
  if (kept && kept.file === dbFile() && now >= kept.at && now - kept.at < (kept.key === key ? TIMES_CACHE_MS : TIMES_MIN_MS)) return kept.starts;
  let starts: Map<string, number>;
  try {
    starts = await plannedStarts(db, now);
  } catch {
    // No times is better than no picture.
    starts = new Map();
  }
  timesHolder.__publicTimes = { file: dbFile(), key, at: now, starts };
  timesHolder.__publicTimesRuns = publicTimesRuns() + 1;
  return starts;
}

// ---------------------------------------------------------------------------
// Sharing one reading between many screens
// ---------------------------------------------------------------------------

// A hall full of phones asks for this every few seconds. The picture is read
// from the data file at most once in this time and handed to everyone who
// asks meanwhile, so fifty phones cost the server the same as one. It is
// also made afresh straight after a score or the desk changes something
// (see forgetPublicBody), so the screens are never behind by more than the
// time it takes them to ask.
export const PUBLIC_CACHE_MS = 1000;

export interface PublicBody {
  // The picture as JSON text, ready to send.
  body: string;
  // Changes only when something in the picture changes (the time it was
  // made does not count). A screen that already has this picture is told
  // "nothing new" instead of being sent it again.
  etag: string;
}

interface Kept extends PublicBody {
  file: string;
  at: number;
}

const holder = globalThis as unknown as { __publicState?: { kept: Kept | null; pending: Promise<Kept | null> | null } };

async function build(db: Db, now: number): Promise<Kept | null> {
  const state = await loadPublicState(db, now);
  if (!state) return null;
  const { serverNow, ...rest } = state;
  const core = JSON.stringify(rest);
  const etag = `"${crypto.createHash("sha1").update(core).digest("hex").slice(0, 20)}"`;
  return { file: dbFile(), at: now, etag, body: `{"serverNow":${serverNow},${core.slice(1)}` };
}

// Returns null when the event has not been set up.
export async function publicBody(db: Db, now = Date.now()): Promise<PublicBody | null> {
  const store = (holder.__publicState ??= { kept: null, pending: null });
  const kept = store.kept;
  if (kept && kept.file === dbFile() && now >= kept.at && now - kept.at < PUBLIC_CACHE_MS) return kept;
  if (!store.pending) {
    store.pending = build(db, now)
      .then((fresh) => {
        store.kept = fresh;
        return fresh;
      })
      .finally(() => {
        store.pending = null;
      });
  }
  return store.pending;
}

// Forgets the kept picture, so the next screen to ask gets a fresh one.
// Called whenever a score is recorded or the desk changes something.
export function forgetPublicBody(): void {
  holder.__publicState = { kept: null, pending: null };
}
