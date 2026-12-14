// The day planner on the desk: reads every ring's list, the bracket matches
// still to come and the people entered in several divisions, and hands them
// to the plain functions in src/lib/planner.ts.
//
// On an event of several days it plans one day at a time: the running day
// from now, another day from its first division's planned start. Only that
// day's matches and rings are planned, divisions not drawn yet are counted
// as matches still to be made, and the day's end is checked against when
// the hall closes.
//
// The club's class times (from a website on version 1.1 of the link) are
// read too. The desk's plan is the order the rings will really take their
// matches, so it warns about a match that now runs into one of its
// fighters' classes (classClashes). Asked to "hold for classes", it plans
// those fighters' matches clear of their classes instead, which is how the
// pool matches are put in order (see class-times.ts).
import { busyBlocks, classClashes, type ClassClash, type ClassCommitment } from "@/lib/commitments";
import { clashTable, dayFit, matchLength, planDay, plannedMatches, type ClashPerson, type DayFit, type PlanMatch, type PlannedMatch } from "@/lib/planner";
import { dayName, dayTitle, divisionDays, matchDayId, momentOf, ringsOfDay, sortDays } from "@/lib/event-days";
import { formatOf, hasFinalPool, hasPools, hasSecondStage, isRoundRobin } from "@/lib/tournament/formats";
import { loadDayContext } from "./days";
import { gearWaitText } from "@/lib/gear-at-ring";
import { waitingForText } from "@/lib/queue";
import type { PublicBracket, PublicBracketMatch } from "@/lib/public-types";
import { BRONZE_KEY, followers } from "@/lib/tournament/bracket";
import { ringForMatch } from "@/lib/tournament/bracket-rings";
import { matchKey } from "@/lib/tournament/division";
import { doubleFollowers, type BracketPart } from "@/lib/tournament/double-elimination";
import { stageLabel } from "@/lib/tournament/stage";
import { getTournament } from "./auth";
import type { Db } from "./db";
import { canBeMoved } from "./desk";
import { loadPublicDivisions } from "./divisions";
import { HttpError } from "./http";
import { REAL_DIVISION, REAL_ENTRY, REAL_MATCH, REAL_PERSON } from "./rehearsal-filter";
import { arrangeQueue, loadLiveFighters, loadRestInfo, queuedInclude, queuedOrder, restWaitText, stageOf } from "./ring-state";
import { loadCommitments } from "./website-link/commitments";

export interface PlannerMatch extends PlannedMatch {
  // "on now" has started, "next" is the one the ring will start next,
  // "predicted" does not exist yet.
  status: "on now" | "next" | "waiting" | "predicted";
  // Why it is being passed over just now, and until when a fighter rests.
  waitingFor: string | null;
  restingUntil: number | null;
  canMove: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  canPutOnNow: boolean;
}

export interface PlannerData {
  serverNow: number;
  tournamentName: string;
  ringCount: number;
  restSeconds: number;
  // The event's days, the running one and the one planned here. One day
  // for a one-day event, and then nothing about days is shown.
  days: { id: string; name: string; title: string }[];
  currentDayId: string;
  dayId: string;
  // The day planned here: when it is planned from, its rings, when the
  // hall closes ("18:30" or empty) and whether its matches fit.
  day: { startsAt: number; rings: number[]; hallCloses: string; fit: DayFit };
  // Each division fought on the day, in the order they start: the part
  // fought that day, its planned start ("09:30" or empty), when its
  // matches are expected to start and end, and how many are still to be
  // made (pools not drawn, a bracket not made yet).
  // "plannedStart" is the planned start as a moment, and "started" is true
  // once one of its matches has started (see timelineLine).
  timeline: {
    id: string;
    name: string;
    part: string;
    startTime: string;
    plannedStart: number | null;
    started: boolean;
    firstStart: number | null;
    lastEnd: number | null;
    matches: number;
    toMake: number;
  }[];
  // How long each division's matches are planned to take, and from what.
  divisions: { id: string; name: string; lengthMs: number; guessMinutes: number; finished: number }[];
  rings: { number: number; freeAt: number; matches: PlannerMatch[] }[];
  clashes: ClashPerson[];
  // Matches that now run into a class one of their fighters teaches,
  // assists at or volunteers for, and the classes of people here that day.
  classClashes: ClassClash[];
  classesToday: ClassCommitment[];
}

// The followers of every place of a bracket, turned round: for each
// bracket key, the keys of the matches it waits for.
function feedersOf(bracket: PublicBracket): Map<string, string[]> {
  const feeders = new Map<string, string[]>();
  const add = (from: string, to: string[]) => {
    for (const key of to) feeders.set(key, [...(feeders.get(key) ?? []), from]);
  };
  const all = allMatches(bracket);
  for (const { match, stage } of all) {
    if (match.status === "bye") continue;
    const key = keyOf(bracket, match, stage);
    if (bracket.kind === "double") add(key, doubleFollowers(bracket.size, match.part as BracketPart, match.round, match.slot));
    else add(key, followers(match.round, match.slot, stage));
  }
  return feeders;
}

function allMatches(bracket: PublicBracket): { match: PublicBracketMatch; stage: "bracket" | "bronze" }[] {
  const list: { match: PublicBracketMatch; stage: "bracket" | "bronze" }[] = [];
  for (const round of bracket.rounds) for (const match of round.matches) list.push({ match, stage: "bracket" });
  if (bracket.bronze) list.push({ match: bracket.bronze, stage: "bronze" });
  for (const round of bracket.losers) for (const match of round.matches) list.push({ match, stage: "bracket" });
  if (bracket.grandFinal) list.push({ match: bracket.grandFinal, stage: "bracket" });
  if (bracket.reset) list.push({ match: bracket.reset, stage: "bracket" });
  return list;
}

function keyOf(bracket: PublicBracket, match: PublicBracketMatch, stage: "bracket" | "bronze"): string {
  if (stage === "bronze") return BRONZE_KEY;
  return matchKey({ stage, round: match.round, slot: match.slot, part: bracket.kind === "double" ? match.part : null });
}

export async function loadPlanner(db: Db, now = Date.now(), wantedDay?: string | null, options: { holdForClasses?: boolean } = {}): Promise<PlannerData> {
  const tournament = await getTournament(db);
  if (!tournament) throw new HttpError(409, "The event has not been set up yet.");
  const [all, live, rest, allEvents, finished, people, allDivisions, context, entered, commitments] = await Promise.all([
    // The rehearsal is never planned (see rehearsal-filter.ts).
    db.match.findMany({ where: { status: "queued", ring: { number: { lte: tournament.ringCount } }, ...REAL_MATCH }, orderBy: queuedOrder, include: queuedInclude }),
    loadLiveFighters(db),
    loadRestInfo(db, tournament.restSeconds, now),
    db.event.findMany({ where: { tournamentId: tournament.id, ...REAL_DIVISION }, orderBy: { createdAt: "asc" } }),
    db.match.findMany({ where: { status: "finished", startedAt: { not: null }, finishedAt: { not: null }, ...REAL_MATCH }, select: { eventId: true, startedAt: true, finishedAt: true } }),
    db.person.findMany({ where: { tournamentId: tournament.id, ...REAL_PERSON }, include: { entries: { where: { status: "entered" }, include: { event: true } } } }),
    loadPublicDivisions(db),
    loadDayContext(db, now),
    db.entry.groupBy({ by: ["eventId"], where: { status: "entered", ...REAL_ENTRY }, _count: { _all: true } }),
    loadCommitments(db),
  ]);

  // The day planned: the running day unless another is asked for.
  const days = context.days;
  const multi = days.length > 1;
  const dayId = wantedDay && days.some((item) => item.id === wantedDay) ? wantedDay : context.current.dayId;
  const day = days.find((item) => item.id === dayId) ?? sortDays(days)[0];
  const ownDays = new Map(allEvents.map((event) => [event.id, divisionDays(event, days)]));
  const onDay = (eventId: string, stage: string | null) => !multi || matchDayId(stage, ownDays.get(eventId) ?? { dayId, bracketDayId: dayId }) === dayId;
  const queued = all.filter((row) => onDay(row.eventId, row.stage));
  const events = allEvents.filter((event) => !multi || ownDays.get(event.id)?.dayId === dayId || ownDays.get(event.id)?.bracketDayId === dayId);
  const divisions = allDivisions.filter((division) => events.some((event) => event.id === division.id));
  // A division's planned start that day, as a moment.
  const startOf = (eventId: string) => {
    const event = allEvents.find((item) => item.id === eventId);
    return event?.startTime ? momentOf(day.date, event.startTime, context.zone) : null;
  };
  // The running day is planned from now. Another day from its first
  // planned start (or 9 in the morning), or from now once that has passed.
  const planned = events.map((event) => startOf(event.id)).filter((at): at is number => at !== null);
  const startsAt = dayId === context.current.dayId ? now : Math.max(now, planned.length > 0 ? Math.min(...planned) : (momentOf(day.date, "09:00", context.zone) ?? now));

  const lengths = new Map(
    events.map((event) => {
      const done = finished
        .filter((match) => match.eventId === event.id)
        .map((match) => ({ startedAt: match.startedAt?.getTime() ?? 0, finishedAt: match.finishedAt?.getTime() ?? 0 }));
      return [event.id, { lengthMs: matchLength(event.matchMinutes, done), guessMinutes: event.matchMinutes, finished: done.length }];
    }),
  );
  const lengthOf = (eventId: string) => lengths.get(eventId)?.lengthMs ?? matchLength(4, []);

  // The matches that exist, in each ring's listed order.
  const planMatches: PlanMatch[] = queued.map((row) => ({
    key: row.id,
    matchId: row.id,
    ringNumber: row.ring.number,
    divisionId: row.eventId,
    division: row.event.name,
    stage: stageOf(row),
    red: { id: row.redFighterId, name: row.red.name },
    blue: { id: row.blueFighterId, name: row.blue.name },
    startedAt: row.startedAt?.getTime() ?? null,
    restWaived: row.restWaived,
    predicted: false,
    after: [],
    lengthMs: lengthOf(row.eventId),
    notBefore: startOf(row.eventId),
  }));

  // The bracket matches still to come, on the ring the bracket would put
  // them on, after the matches they wait for.
  const madeIds = new Set(queued.map((row) => row.id));
  for (const division of divisions) {
    const bracket = division.bracket;
    if (!bracket) continue;
    if (multi && ownDays.get(division.id)?.bracketDayId !== dayId) continue;
    const feeders = feedersOf(bracket);
    const planKey = new Map<string, string>();
    const open: { match: PublicBracketMatch; stage: "bracket" | "bronze"; key: string }[] = [];
    for (const { match, stage } of allMatches(bracket)) {
      const key = keyOf(bracket, match, stage);
      if (match.matchId && madeIds.has(match.matchId)) planKey.set(key, match.matchId);
      else if (!match.matchId && match.status !== "bye" && match.status !== "finished") {
        planKey.set(key, `predicted:${division.id}:${key}`);
        open.push({ match, stage, key });
      }
    }
    for (const { match, stage, key } of open) {
      const part = bracket.kind === "double" ? (match.part as BracketPart) : "winners";
      const ringNumber = Math.min(ringForMatch(bracket.ringPlan, bracket.size, { part, stage, roundOf: match.round, index: match.slot }), tournament.ringCount);
      const side = (item: PublicBracketMatch["red"]) => ({ id: item.fighter?.id ?? null, name: item.fighter?.name ?? item.from ?? "To be decided" });
      planMatches.push({
        key: planKey.get(key) as string,
        matchId: null,
        ringNumber,
        divisionId: division.id,
        division: division.name,
        stage: stageLabel({ stage, round: match.round, poolNumber: null, part: bracket.kind === "double" ? match.part : null, bracketSize: bracket.size }),
        red: side(match.red),
        blue: side(match.blue),
        startedAt: null,
        restWaived: false,
        predicted: true,
        after: (feeders.get(key) ?? []).map((from) => planKey.get(from)).filter((item): item is string => item !== undefined),
        lengthMs: lengthOf(division.id),
        notBefore: startOf(division.id),
      });
    }
  }

  const rings = multi ? ringsOfDay(day, tournament.ringCount) : Array.from({ length: tournament.ringCount }, (_, index) => index + 1);
  const plan = planDay({
    now: startsAt,
    restMs: rest.restMs,
    lastFinished: rest.lastFinished,
    rings,
    matches: planMatches,
    busy: options.holdForClasses && commitments.length > 0 ? busyBlocks(commitments) : undefined,
  });

  // The parts of the day's divisions not made yet: pools not drawn, or a
  // bracket not made. They are counted as matches still to come.
  const enteredIn = new Map(entered.map((row) => [row.eventId, row._count._all]));
  const timeline: PlannerData["timeline"] = [];
  let extraMs = 0;
  for (const event of events) {
    const own = ownDays.get(event.id) ?? { dayId, bracketDayId: dayId };
    const format = formatOf(event.format);
    const pooled = hasPools(format);
    // "bracket" stands for whatever comes after the pools: a bracket, or a
    // final pool.
    const bracketed = hasSecondStage(format);
    const finalPool = hasFinalPool(format);
    const parts: ("pools" | "bracket")[] = [];
    if (!multi || own.dayId === dayId) parts.push(pooled ? "pools" : "bracket");
    if (pooled && bracketed && (!multi || own.bracketDayId === dayId) && !parts.includes("bracket")) parts.push("bracket");
    if (!multi) parts.splice(0, parts.length, ...(pooled ? ["pools" as const] : []), ...(bracketed ? ["bracket" as const] : []));
    const shown = divisions.find((item) => item.id === event.id);
    const made = { pools: (shown?.pools.length ?? 0) > 0, bracket: (shown?.bracket !== null && shown?.bracket !== undefined) || Boolean(shown?.finalPool) };
    let toMake = 0;
    for (const part of parts) {
      if (made[part]) continue;
      toMake += plannedMatches(part, {
        entered: enteredIn.get(event.id) ?? 0,
        advanceCount: event.advanceCount,
        pooled,
        bracketType: event.bracketType === "double" ? "double" : "single",
        bronzeMatch: event.bronzeMatch,
        onePool: isRoundRobin(format),
        finalPool,
      });
    }
    extraMs += toMake * lengthOf(event.id);
    const own2 = plan.rings.flatMap((ring) => ring.matches).filter((match) => match.divisionId === event.id);
    const starts = own2.map((match) => match.start).filter((at): at is number => at !== null);
    const ends = own2.map((match) => match.end).filter((at): at is number => at !== null);
    timeline.push({
      id: event.id,
      name: event.name,
      part: parts.length === 2 ? (finalPool ? "Pools and final pool" : "Pools and bracket") : parts[0] === "pools" ? "Pools" : finalPool ? "Final pool" : "Bracket",
      startTime: event.startTime,
      plannedStart: startOf(event.id),
      // A match of it under way, or fought within half a day of its start.
      started:
        own2.some((match) => match.startedAt !== null) ||
        finished.some((match) => match.eventId === event.id && match.startedAt !== null && match.startedAt.getTime() > (startOf(event.id) ?? 0) - 12 * 60 * 60_000),
      firstStart: starts.length > 0 ? Math.min(...starts) : startOf(event.id),
      lastEnd: ends.length > 0 ? Math.max(...ends) : null,
      matches: own2.length,
      toMake,
    });
  }
  timeline.sort((a, b) => (a.startTime || "99:99").localeCompare(b.startTime || "99:99") || (a.firstStart ?? Infinity) - (b.firstStart ?? Infinity));
  const fit = dayFit({
    freeAt: rings.map((number) => plan.rings.find((ring) => ring.number === number)?.freeAt ?? startsAt),
    extraMs,
    closesAt: day.hallCloses ? momentOf(day.date, day.hallCloses, context.zone) : null,
  });

  const dayFilter = { days, currentDayId: context.current.dayId };
  const out: PlannerData["rings"] = plan.rings.map((ring) => {
    const rows = all.filter((row) => row.ring.number === ring.number);
    const queue = arrangeQueue(ring.number, rows, live, rest, dayFilter);
    const movable = rows.filter(canBeMoved).map((row) => row.id);
    return {
      number: ring.number,
      freeAt: ring.freeAt,
      matches: ring.matches.map((match): PlannerMatch => {
        if (match.predicted || !match.matchId) {
          return { ...match, status: "predicted", waitingFor: null, restingUntil: null, canMove: false, canMoveUp: false, canMoveDown: false, canPutOnNow: false };
        }
        const id = match.matchId;
        const busy = queue.busy.get(id);
        const resting = queue.rest.get(id);
        const place = movable.indexOf(id);
        return {
          ...match,
          status: match.startedAt !== null ? "on now" : queue.current?.id === id ? "next" : "waiting",
          waitingFor: busy ? waitingForText(busy) : queue.gear.get(id) ? gearWaitText(queue.gear.get(id)!) : resting ? restWaitText(resting) : null,
          restingUntil: !busy && resting ? resting.until : null,
          canMove: place !== -1,
          canMoveUp: place > 0,
          canMoveDown: place !== -1 && place < movable.length - 1,
          canPutOnNow: place !== -1 && (place > 0 || resting !== undefined),
        };
      }),
    };
  });

  return {
    serverNow: now,
    tournamentName: tournament.name,
    ringCount: tournament.ringCount,
    restSeconds: tournament.restSeconds,
    days: days.map((item) => ({ id: item.id, name: dayName(item, days), title: dayTitle(item, days) })),
    currentDayId: context.current.dayId,
    dayId,
    day: { startsAt, rings, hallCloses: day.hallCloses, fit },
    timeline,
    divisions: events.map((event) => ({ id: event.id, name: event.name, ...(lengths.get(event.id) as { lengthMs: number; guessMinutes: number; finished: number }) })),
    rings: out,
    clashes: clashTable(
      plan,
      people.map((person) => ({ id: person.id, name: person.name, divisions: person.entries.map((entry) => entry.event.name) })),
    ),
    classClashes: classClashes(
      plan.rings.flatMap((ring) => ring.matches),
      commitments,
      { now },
    ),
    // The classes that day: from the plan's start to a day later, and not
    // over yet.
    classesToday: commitments.filter((item) => item.end > Math.max(now, startsAt - 12 * 60 * 60_000) && item.start < startsAt + 24 * 60 * 60_000),
  };
}

// When each waiting match of the running day is planned to start, by match
// id: the planner's times for the public live page (see public-state.ts,
// which keeps the answer, as this is the slow part). Matches under way and
// predicted bracket matches are left out.
export async function plannedStarts(db: Db, now = Date.now()): Promise<Map<string, number>> {
  const plan = await loadPlanner(db, now);
  const starts = new Map<string, number>();
  for (const ring of plan.rings) {
    for (const match of ring.matches) {
      if (match.matchId && match.startedAt === null && match.start !== null) starts.set(match.matchId, match.start);
    }
  }
  return starts;
}
