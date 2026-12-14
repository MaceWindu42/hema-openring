// What the website is sent: OpenRing's state as the agreement's objects
// (section 10), for the divisions linked to a website division only.
//
// Like the public picture (public-state.ts), every object is written out
// field by field from the data file, never copied from a row, and carries
// nothing the hall's own public screens do not show. Never add here: a
// match's private note, a penalty or clock reason, why someone withdrew,
// a gear check, a HEMA Ratings id or consent, a photo request, or anything
// about a person beyond the name and club of somebody added at the desk.
// People who came from the website are only ever pointed at by the
// website's own entrantId: their names are never sent back.
//
// Version 1.1 adds two things, both from the schedule and the day planner:
// a "division_schedule" for each linked division and day it is fought on
// (tentative from the Schedule page's estimate, then from the real draw and
// the pace on the day), and "estimatedAt" on a waiting match, the planner's
// rough time rounded down to five minutes as on the live page, sent again
// only when it moves by five minutes or more. A website that refused the
// schedule (version 1.0) is not sent one again until the link is set up
// again.
//
// The allowed field names of every kind are listed in website-link.test.ts.
import crypto from "node:crypto";
import type { PublicBracket, PublicBracketMatch, PublicBracketSide } from "@/lib/public-types";
import { computeMatchState } from "@/lib/scoring/score";
import { BRONZE_KEY } from "@/lib/tournament/bracket";
import { partKey } from "@/lib/tournament/double-elimination";
import { stageLabel } from "@/lib/tournament/stage";
import { slotLabel, type PartKind } from "@/lib/schedule";
import { SCHEDULE_LIMITS, SCORING_ID, steadyEstimate, type BuiltObject, type EntrantRef } from "@/lib/website-link/contract";
import { getTournament } from "../auth";
import { keyOfRow } from "../bracket-matches";
import type { Db } from "../db";
import { labelOf, loadDivision, talliesFor, type LoadedDivision } from "../division-data";
import { publicDivision, tableColumns } from "../divisions";
import { loadPlanner, type PlannerData } from "../planner";
import { arrangeQueue, loadDayFilter, loadLiveFighters, loadRestInfo, queuedInclude, queuedOrder, rulesFromConfig, toLogEntry, type RingQueue } from "../ring-state";
import { loadSchedule } from "../schedule";
import { LINK_ID } from "./settings";
import { REAL_DIVISION, REAL_MATCH } from "../rehearsal-filter";

interface PersonLike {
  id: string;
  name: string;
  club: string;
  websiteEntrantId: string | null;
}

interface MatchLike {
  id: string;
  eventId: string;
  status: string;
  startedAt: Date | null;
  finishedAt: Date | null;
  winner: string | null;
  endReason: string | null;
  redScore: number | null;
  blueScore: number | null;
  stage: string | null;
  round: number | null;
  slot: number | null;
  bracketPart: string;
  poolId: string | null;
  pool: { number: number } | null;
  ring: { number: number };
  red: PersonLike;
  blue: PersonLike;
}

export const ringObjectId = (number: number) => `ring-${number}`;
export const TOURNAMENT_STATE_ID = "tournament";
// The final pool is listed after every pool (pools are sorted by number).
export const FINAL_POOL_SORT = 1000;

// A bracket place is called the same whether or not its match has been
// made yet, so the website keeps one object for it: the placeholder with
// "Winner of semi-final 1" becomes the real match with a higher seq.
export const bracketPlaceId = (eventId: string, key: string) => `${eventId}.${key}`;

function matchObjectId(match: Pick<MatchLike, "id" | "eventId" | "stage" | "round" | "slot" | "bracketPart">): string {
  if (match.stage === "bracket" || match.stage === "bronze") return bracketPlaceId(match.eventId, keyOfRow(match));
  return match.id;
}

// How a confirmed match ended, when it is worth saying. Never a reason
// or a note the organiser wrote.
const ENDINGS: Record<string, string> = {
  forfeit: "Won by forfeit",
  couldNotContinue: "A fighter could not continue",
  disqualified: "Won by disqualification",
  suddenDeath: "Won in sudden death",
  refereeDecision: "Referee's decision after sudden death",
  doubleLimit: "Doubles limit reached",
};

const iso = (date: Date | null) => (date ? date.toISOString() : null);

export function hashObject(object: BuiltObject): string {
  return crypto.createHash("sha256").update(JSON.stringify([object.divisionId, object.data])).digest("hex").slice(0, 32);
}

// Everything the website should hold now. Empty when no division is linked.
export async function buildObjects(db: Db, now = Date.now()): Promise<BuiltObject[]> {
  const tournament = await getTournament(db);
  if (!tournament) return [];
  const events = await db.event.findMany({ where: { tournamentId: tournament.id, websiteDivisionId: { not: null }, ...REAL_DIVISION }, orderBy: { createdAt: "asc" } });
  if (events.length === 0) return [];
  const websiteIdOf = new Map(events.map((event) => [event.id, event.websiteDivisionId as string]));

  const out: BuiltObject[] = [];
  const deskPeople = new Map<string, PersonLike>();
  const ref = (person: PersonLike): EntrantRef => {
    if (person.websiteEntrantId) return { entrantId: person.websiteEntrantId };
    deskPeople.set(person.id, person);
    return { deskId: person.id };
  };

  // The rings: what each one is on, and what is next. Only matches of
  // linked divisions are named; live scores are worked out here too. The
  // rehearsal is never sent (see rehearsal-filter.ts): a ring fighting its
  // rehearsal match is sent as if that match were not listed.
  const queued = await db.match.findMany({
    where: { status: "queued", ring: { number: { lte: tournament.ringCount } }, ...REAL_MATCH },
    orderBy: queuedOrder,
    include: queuedInclude,
  });
  const live = await loadLiveFighters(db);
  const rest = await loadRestInfo(db, tournament.restSeconds, now);
  const dayFilter = await loadDayFilter(db, now);
  const liveScore = new Map<string, { red: number; blue: number }>();
  for (const row of queued) {
    if (row.startedAt === null || !websiteIdOf.has(row.eventId)) continue;
    const state = computeMatchState(rulesFromConfig(row.ruleSet.config), row.exchanges.map(toLogEntry));
    liveScore.set(row.id, { red: state.score.red, blue: state.score.blue });
  }
  const queues: RingQueue[] = [];
  for (let number = 1; number <= tournament.ringCount; number++) {
    queues.push(
      arrangeQueue(
        number,
        queued.filter((row) => row.ring.number === number),
        live,
        rest,
        dayFilter,
      ),
    );
  }

  // The running day's plan: rough times for waiting matches, and the
  // division schedules of the running day. No plan is better than no send.
  let plan: PlannerData | null = null;
  try {
    plan = await loadPlanner(db, now);
  } catch {
    plan = null;
  }
  const estimates = await matchEstimates(db, plan, queues);

  // Per division: its matches, pools, brackets, placings and state.
  const roundOf = new Map<string, string>();
  const sentMatchIds = new Map<string, string>();
  const matchObjects: BuiltObject[] = [];
  const divisionStates: { websiteId: string; final: boolean; at: Date }[] = [];
  for (const event of events) {
    const websiteId = websiteIdOf.get(event.id) as string;
    const loaded = await loadDivision(db, event.id);
    const shown = publicDivision(loaded);
    const people = new Map(loaded.row.entries.map((entry) => [entry.personId, entry.person]));
    const sideOf = (side: PublicBracketSide): EntrantRef => {
      const person = side.fighter ? people.get(side.fighter.id) : undefined;
      return person ? ref(person) : { label: (side.from ?? "To be decided").slice(0, 80) };
    };

    // Brackets: one object per part. A third-place match is a bracket of
    // its own, as the agreement suggests.
    const placeholders: BuiltObject[] = [];
    const brackets: BuiltObject[] = [];
    if (shown.bracket) {
      const bracket = shown.bracket;
      const placeId = (match: PublicBracketMatch, bronze = false) =>
        bracketPlaceId(event.id, bronze ? BRONZE_KEY : partKey(match.part, match.round, match.slot));
      const addBracket = (key: string, name: string, sortOrder: number, rounds: { label: string; matches: PublicBracketMatch[]; bronze?: boolean }[]) => {
        const kept = rounds.filter((round) => round.matches.length > 0).slice(0, 12);
        if (kept.length === 0) return;
        brackets.push({
          kind: "bracket",
          id: bracketPlaceId(event.id, key),
          divisionId: websiteId,
          data: {
            name,
            rounds: kept.map((round) => ({
              label: round.label.slice(0, 60),
              matchIds: round.matches.slice(0, 64).map((match) => placeId(match, round.bronze)),
            })),
            sortOrder,
          },
        });
        for (const round of kept) {
          for (const match of round.matches) {
            const id = placeId(match, round.bronze);
            roundOf.set(id, round.label);
            // A bye has no match: its place is drawn empty, and the person
            // shows in the next round.
            if (match.status === "bye" || match.matchId !== null) continue;
            placeholders.push({
              kind: "match",
              id,
              divisionId: websiteId,
              data: {
                label: (stageLabel({ stage: round.bronze ? "bronze" : "bracket", round: match.round, poolNumber: null, part: bracket.kind === "double" ? match.part : null, bracketSize: bracket.size }) ?? "Bracket match").slice(0, 80),
                round: round.label.slice(0, 80),
                a: sideOf(match.red),
                b: sideOf(match.blue),
                status: "scheduled",
                winner: null,
              },
            });
          }
        }
      };
      addBrackets(bracket, addBracket);
    }

    // Matches in the division: pools, tie-breaks, the bracket, and any
    // added by hand.
    const byHand = await db.match.findMany({
      where: { eventId: event.id, stage: null },
      orderBy: [{ createdAt: "asc" }, { position: "asc" }],
      include: { ring: true, pool: true, red: true, blue: true, _count: { select: { exchanges: true } } },
    });
    const rows: MatchLike[] = [...loaded.row.matches, ...byHand];
    const tallies = await talliesFor(db, [...loaded.row.matches, ...byHand]);
    const built = new Set<string>();
    for (const row of rows) {
      const id = matchObjectId(row);
      if (built.has(id)) continue;
      built.add(id);
      sentMatchIds.set(row.id, id);
      matchObjects.push(matchObject(row, id, websiteId, loaded, ref, liveScore.get(row.id) ?? null, tallies.get(row.id)?.doubles ?? null, roundOf.get(id) ?? null, estimates.get(row.id) ?? null));
    }
    for (const placeholder of placeholders) if (!built.has(placeholder.id)) matchObjects.push(placeholder);

    // Pool tables, already ranked, rows and columns in the order shown in
    // the hall.
    const criteria = tableColumns(loaded.rules).map((column) => ({ key: loaded.rules.ranking.criteria[column.index] as string, label: column.label }));
    const columns = [
      { key: "fought", label: "Fought" },
      { key: "wins", label: "Wins" },
      { key: "losses", label: "Losses" },
      { key: "draws", label: "Draws" },
      ...criteria.filter((column) => /^[A-Za-z0-9_]{1,30}$/.test(column.key) && !["fought", "wins", "losses", "draws"].includes(column.key)),
    ].slice(0, 12);
    for (const pool of shown.pools) {
      const stored = loaded.row.pools.find((item) => item.number === pool.number);
      if (!stored) continue;
      out.push({
        kind: "pool",
        id: stored.id,
        divisionId: websiteId,
        data: {
          name: pool.name,
          columns: columns.map((column) => ({ key: column.key, label: column.label.slice(0, 30) })),
          rows: pool.rows.slice(0, 100).flatMap((row) => {
            const person = people.get(row.fighter.id);
            if (!person) return [];
            const values: Record<string, string | number> = { fought: row.fought, wins: row.wins, losses: row.losses, draws: row.draws };
            criteria.forEach((column, index) => {
              if (columns.some((item) => item.key === column.key) && !(column.key in values)) values[column.key] = (row.values[index] ?? "").slice(0, 20);
            });
            return [{ rank: row.tied ? `${row.rank}=` : row.rank, entrant: ref(person), values }];
          }),
          matchIds: rows
            .filter((match) => match.poolId === stored.id)
            .slice(0, 500)
            .map((match) => matchObjectId(match)),
          sortOrder: pool.number,
        },
      });
    }
    // The final pool of "Pools, then a final pool" is sent as one more pool
    // table, named "Final pool" and listed after the pools. Version 1 of the
    // agreement has no way to say that its table decides the placings: the
    // placings themselves say so (see ROADMAP, version 1.1).
    if (shown.finalPool) {
      const final = shown.finalPool;
      out.push({
        kind: "pool",
        id: `${event.id}.final-pool`,
        divisionId: websiteId,
        data: {
          name: final.name,
          columns: columns.map((column) => ({ key: column.key, label: column.label.slice(0, 30) })),
          rows: final.rows.slice(0, 100).flatMap((row) => {
            const person = people.get(row.fighter.id);
            if (!person) return [];
            const values: Record<string, string | number> = { fought: row.fought, wins: row.wins, losses: row.losses, draws: row.draws };
            criteria.forEach((column, index) => {
              if (columns.some((item) => item.key === column.key) && !(column.key in values)) values[column.key] = (row.values[index] ?? "").slice(0, 20);
            });
            return [{ rank: row.tied ? `${row.rank}=` : row.rank, entrant: ref(person), values }];
          }),
          matchIds: rows
            .filter((match) => match.stage === "finalPool" || match.stage === "finalTiebreak")
            .slice(0, 500)
            .map((match) => matchObjectId(match)),
          sortOrder: FINAL_POOL_SORT,
        },
      });
    }

    out.push(...brackets);

    // Placings, one object per person, as soon as they are known. While
    // the division is not marked final they can still change (a withdrawal
    // taken back, a result reopened), and the division state says "live".
    for (const placing of shown.placings ?? []) {
      const person = people.get(placing.fighter.id);
      if (!person) continue;
      const data: Record<string, unknown> = { place: Math.min(Math.max(placing.place, 1), 9999), entrant: ref(person) };
      if (placing.shared) data.placeLabel = `${placing.place}=`.slice(0, 12);
      if (placing.withdrawn) data.note = "Withdrawn";
      out.push({ kind: "placing", id: `${event.id}.place.${person.id}`, divisionId: websiteId, data });
    }

    // Live or final, once the division has pools, a bracket or placings.
    if (loaded.row.pools.length > 0 || shown.bracket !== null || shown.placings !== null) {
      const started = [...loaded.row.pools.map((pool) => pool.createdAt), ...loaded.row.matches.map((match) => match.createdAt)];
      const liveSince = started.length > 0 ? new Date(Math.min(...started.map((date) => date.getTime()))) : event.createdAt;
      const final = event.finalAt !== null;
      divisionStates.push({ websiteId, final, at: final ? (event.finalAt as Date) : liveSince });
    }
  }

  // People added at the desk: only their name and club.
  out.unshift(...matchObjects);
  for (const person of deskPeople.values()) {
    const data: Record<string, unknown> = { name: person.name.slice(0, 120) || "Unnamed" };
    if (person.club) data.club = person.club.slice(0, 120);
    out.unshift({ kind: "desk_entrant", id: person.id, divisionId: null, data });
  }

  for (let number = 1; number <= tournament.ringCount; number++) {
    const queue = queues[number - 1];
    const current = queue.current && queue.current.startedAt !== null ? queue.current : null;
    const next = [...(queue.current && !current ? [queue.current] : []), ...queue.waiting].filter((row) => row.id !== current?.id);
    const named = (row: { id: string; eventId: string; stage: string | null; round: number | null; slot: number | null; bracketPart: string }) =>
      websiteIdOf.has(row.eventId) ? (sentMatchIds.get(row.id) ?? matchObjectId(row)) : null;
    out.push({
      kind: "ring",
      id: ringObjectId(number),
      divisionId: null,
      data: {
        name: `Ring ${number}`,
        currentMatchId: current ? named(current) : null,
        nextMatchIds: next
          .map(named)
          .filter((id): id is string => id !== null)
          .slice(0, 10),
        sortOrder: number,
      },
    });
  }

  // Each linked division's schedule, one object for each day it is fought
  // on. Not for a website that refused it.
  const link = await db.websiteLink.findUnique({ where: { id: LINK_ID }, select: { scheduleRefused: true } });
  if (!link?.scheduleRefused) {
    try {
      out.push(...(await scheduleObjects(db, events, plan, tournament.ringCount, now)));
    } catch (problem) {
      // The schedule could not be worked out this time. What was built
      // before stands, so nothing is taken back from the website, and the
      // results still go.
      console.error("[website link] the schedule could not be worked out:", problem instanceof Error ? problem.message : String(problem));
      out.push(...(await keptSchedules(db)));
    }
  }

  for (const state of divisionStates) {
    out.push({ kind: "division_state", id: state.websiteId, divisionId: state.websiteId, data: { status: state.final ? "final" : "live", at: state.at.toISOString() } });
  }
  // The whole tournament is final once every linked division is.
  if (divisionStates.length > 0) {
    const allFinal = divisionStates.length === events.length && divisionStates.every((state) => state.final);
    const times = divisionStates.map((state) => state.at.getTime());
    const at = new Date(allFinal ? Math.max(...times) : Math.min(...times));
    out.push({ kind: "tournament_state", id: TOURNAMENT_STATE_ID, divisionId: null, data: { status: allFinal ? "final" : "live", at: at.toISOString() } });
  }
  return out;
}

type AddBracket = (key: string, name: string, sortOrder: number, rounds: { label: string; matches: PublicBracketMatch[]; bronze?: boolean }[]) => void;

function addBrackets(bracket: PublicBracket, add: AddBracket): void {
  if (bracket.kind === "double") {
    add("winners", "Winners bracket", 1, bracket.rounds.map((round) => ({ label: round.name, matches: round.matches })));
    add("losers", "Losers bracket", 2, bracket.losers.map((round) => ({ label: round.name, matches: round.matches })));
    add("grand-final", "Grand final", 3, [
      ...(bracket.grandFinal ? [{ label: "Grand final", matches: [bracket.grandFinal] }] : []),
      ...(bracket.reset ? [{ label: "Grand final, second match", matches: [bracket.reset] }] : []),
    ]);
    return;
  }
  add("bracket", "Elimination", 1, bracket.rounds.map((round) => ({ label: round.name, matches: round.matches })));
  if (bracket.bronze) add("bronze-bracket", "Bronze match", 2, [{ label: "Bronze match", matches: [bracket.bronze], bronze: true }]);
}

// Each waiting match's rough start, by match id, as it is to be sent: the
// planner's start rounded down to five minutes, kept at what was sent
// before unless it moved by five minutes or more (steadyEstimate). None
// for a match under way or the one on deck (the ring's next), as on the
// live page.
async function matchEstimates(db: Db, plan: PlannerData | null, queues: readonly RingQueue[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (!plan) return out;
  const onDeck = new Set<string>();
  for (const queue of queues) {
    const next = queue.current && queue.current.startedAt === null ? queue.current.id : (queue.waiting.find((row) => !queue.busy.has(row.id) && !queue.gear.get(row.id) && !queue.rest.has(row.id))?.id ?? null);
    if (next) onDeck.add(next);
  }
  const sent = new Map<string, number>();
  for (const row of await db.linkObject.findMany({ where: { kind: "match", deleted: false }, select: { objectId: true, data: true } })) {
    try {
      const at = Date.parse((JSON.parse(row.data) as { estimatedAt?: unknown }).estimatedAt as string);
      if (Number.isFinite(at)) sent.set(row.objectId, at);
    } catch {
      // A row with no data is a tombstone.
    }
  }
  for (const ring of plan.rings) {
    for (const match of ring.matches) {
      if (!match.matchId || match.startedAt !== null || match.start === null || onDeck.has(match.matchId)) continue;
      out.set(match.matchId, steadyEstimate(match.start, sent.get(match.matchId) ?? null));
    }
  }
  return out;
}

// The schedules built last time, as they were.
async function keptSchedules(db: Db): Promise<BuiltObject[]> {
  const rows = await db.linkObject.findMany({ where: { kind: "division_schedule", deleted: false } });
  return rows.flatMap((row) => {
    try {
      return [{ kind: "division_schedule" as const, id: row.objectId, divisionId: row.divisionId, data: JSON.parse(row.data) as Record<string, unknown> }];
    } catch {
      return [];
    }
  });
}

const PART_KINDS: readonly PartKind[] = ["pools", "roundRobin", "bracket", "finalPool"];

// One "division_schedule" for each linked division and day (section 10,
// version 1.1). The times are the Schedule page's estimate, made before the
// draw, and "tentative"; on the running day, a division with matches on
// the rings takes its times from the day planner instead, from the real
// draw and the pace of the day. Like a match's rough time, each time is
// rounded down to five minutes and kept at what was sent before unless it
// moved by five minutes or more, so the website is not sent a new copy
// every few seconds.
async function scheduleObjects(db: Db, events: readonly { id: string; websiteDivisionId: string | null }[], plan: PlannerData | null, ringCount: number, now: number): Promise<BuiltObject[]> {
  const data = await loadSchedule(db, now);
  const lengthOf = new Map(data.divisions.map((row) => [row.id, row.lengthMs]));
  const before = new Map<string, { estimatedFinish?: unknown; parts?: { estimatedStart?: unknown; estimatedFinish?: unknown }[] }>();
  for (const row of await db.linkObject.findMany({ where: { kind: "division_schedule", deleted: false }, select: { objectId: true, data: true } })) {
    try {
      before.set(row.objectId, JSON.parse(row.data));
    } catch {
      // A row with no data is a tombstone.
    }
  }
  const steady = (raw: number, previous: unknown): string => {
    const at = typeof previous === "string" ? Date.parse(previous) : Number.NaN;
    return new Date(steadyEstimate(raw, Number.isFinite(at) ? at : null)).toISOString();
  };
  const out: BuiltObject[] = [];
  for (const day of data.schedule.days) {
    const items = day.items.filter((item) => item.matches > 0);
    for (const [index, item] of items.entries()) {
      const event = events.find((row) => row.id === item.divisionId);
      if (!event?.websiteDivisionId) continue;
      const id = `schedule-${event.id}-${day.date}`;
      if (!SCORING_ID.test(id)) continue;
      // The running day's real plan for this division, part by part.
      const planned = plan && plan.dayId === day.id ? plan.rings.flatMap((ring) => ring.matches).filter((match) => match.divisionId === event.id && match.start !== null && match.end !== null) : [];
      const later = (stage: string | null) => slotLabel(stage) === "Bracket" || slotLabel(stage) === "Final pool";
      const sent = before.get(id);
      const parts = item.parts
        .filter((part) => PART_KINDS.includes(part.kind))
        .slice(0, SCHEDULE_LIMITS.parts)
        .map((part, index) => {
          const own = planned.filter((match) => (part.kind === "bracket" || part.kind === "finalPool") === later(match.stage));
          const start = own.length > 0 ? Math.min(...own.map((match) => match.start as number)) : part.start;
          const finish = own.length > 0 ? Math.max(...own.map((match) => match.end as number)) : part.end;
          return { kind: part.kind, estimatedStart: steady(start, sent?.parts?.[index]?.estimatedStart), estimatedFinish: steady(finish, sent?.parts?.[index]?.estimatedFinish) };
        });
      const tentative = planned.length === 0;
      const finishes = parts.map((part) => Date.parse(part.estimatedFinish));
      const rings = item.rings.filter((number) => number >= 1 && number <= ringCount).slice(0, SCHEDULE_LIMITS.rings);
      const minutes = Math.round((lengthOf.get(event.id) ?? 0) / 60_000);
      const content: Record<string, unknown> = {
        date: day.date,
        dayName: day.name.slice(0, 40),
        plannedStart: new Date(item.start).toISOString(),
        estimatedFinish: finishes.length > 0 ? steady(Math.max(...finishes), sent?.estimatedFinish) : null,
        parts,
        ringIds: rings.map(ringObjectId),
        ringNames: rings.map((number) => `Ring ${number}`),
        tentative,
        note: tentative ? "Times are a guess and may change." : "Times are from the pace on the day and may change.",
        sortOrder: index + 1,
      };
      if (minutes >= SCHEDULE_LIMITS.minutesPerMatch.min) content.minutesPerMatch = Math.min(minutes, SCHEDULE_LIMITS.minutesPerMatch.max);
      out.push({ kind: "division_schedule", id, divisionId: event.websiteDivisionId, data: content });
    }
  }
  return out;
}

function matchObject(
  row: MatchLike,
  id: string,
  websiteId: string,
  loaded: LoadedDivision,
  ref: (person: PersonLike) => EntrantRef,
  live: { red: number; blue: number } | null,
  doubles: number | null,
  round: string | null,
  estimate: number | null,
): BuiltObject {
  const finished = row.status === "finished";
  const started = row.startedAt !== null;
  const status = finished ? "complete" : started ? "live" : "scheduled";
  const score = finished ? { red: row.redScore ?? 0, blue: row.blueScore ?? 0 } : started ? live : null;
  const a: Record<string, unknown> = { ...ref(row.red) };
  const b: Record<string, unknown> = { ...ref(row.blue) };
  if (score) {
    a.score = score.red;
    b.score = score.blue;
  }
  let label = labelOf(row, loaded.row.bracketSize) ?? "Match";
  if ((row.stage === "pool" || row.stage === "finalPool") && row.slot !== null) label = `${label}, bout ${row.slot + 1}`;
  const data: Record<string, unknown> = { label: label.slice(0, 80) };
  if (round) data.round = round.slice(0, 80);
  if (row.poolId && (row.stage === "pool" || row.stage === "tiebreak")) data.poolId = row.poolId;
  if (row.stage === "finalPool" || row.stage === "finalTiebreak") data.poolId = `${row.eventId}.final-pool`;
  data.ringId = ringObjectId(row.ring.number);
  data.a = a;
  data.b = b;
  data.status = status;
  data.winner = !finished ? null : row.winner === "red" ? "a" : row.winner === "blue" ? "b" : row.winner === "draw" ? "draw" : null;
  if (started) data.startedAt = iso(row.startedAt);
  if (finished) data.finishedAt = iso(row.finishedAt);
  // About when a waiting match may start (version 1.1).
  if (!started && !finished && estimate !== null) data.estimatedAt = new Date(estimate).toISOString();
  if (finished) {
    const note = row.winner === "doubleLoss" ? "Both fighters lost" : ENDINGS[row.endReason ?? ""];
    if (note) data.note = note;
    if (doubles !== null) data.stats = [{ label: "Doubles", value: doubles }];
  }
  return { kind: "match", id, divisionId: websiteId, data };
}
