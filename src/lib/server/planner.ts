// The day planner on the desk: reads every ring's list, the bracket matches
// still to come and the people entered in several divisions, and hands them
// to the plain functions in src/lib/planner.ts.
import { clashTable, matchLength, planDay, type ClashPerson, type PlanMatch, type PlannedMatch } from "@/lib/planner";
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
import { arrangeQueue, loadLiveFighters, loadRestInfo, queuedInclude, queuedOrder, restWaitText, stageOf } from "./ring-state";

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
  // How long each division's matches are planned to take, and from what.
  divisions: { id: string; name: string; lengthMs: number; guessMinutes: number; finished: number }[];
  rings: { number: number; freeAt: number; matches: PlannerMatch[] }[];
  clashes: ClashPerson[];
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

export async function loadPlanner(db: Db, now = Date.now()): Promise<PlannerData> {
  const tournament = await getTournament(db);
  if (!tournament) throw new HttpError(409, "The event has not been set up yet.");
  const [queued, live, rest, events, finished, people, divisions] = await Promise.all([
    db.match.findMany({ where: { status: "queued", ring: { number: { lte: tournament.ringCount } } }, orderBy: queuedOrder, include: queuedInclude }),
    loadLiveFighters(db),
    loadRestInfo(db, tournament.restSeconds, now),
    db.event.findMany({ where: { tournamentId: tournament.id }, orderBy: { createdAt: "asc" } }),
    db.match.findMany({ where: { status: "finished", startedAt: { not: null }, finishedAt: { not: null } }, select: { eventId: true, startedAt: true, finishedAt: true } }),
    db.person.findMany({ where: { tournamentId: tournament.id }, include: { entries: { where: { status: "entered" }, include: { event: true } } } }),
    loadPublicDivisions(db),
  ]);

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
  }));

  // The bracket matches still to come, on the ring the bracket would put
  // them on, after the matches they wait for.
  const madeIds = new Set(queued.map((row) => row.id));
  for (const division of divisions) {
    const bracket = division.bracket;
    if (!bracket) continue;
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
      });
    }
  }

  const rings = Array.from({ length: tournament.ringCount }, (_, index) => index + 1);
  const plan = planDay({ now, restMs: rest.restMs, lastFinished: rest.lastFinished, rings, matches: planMatches });

  const out: PlannerData["rings"] = plan.rings.map((ring) => {
    const rows = queued.filter((row) => row.ring.number === ring.number);
    const queue = arrangeQueue(ring.number, rows, live, rest);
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
    divisions: events.map((event) => ({ id: event.id, name: event.name, ...(lengths.get(event.id) as { lengthMs: number; guessMinutes: number; finished: number }) })),
    rings: out,
    clashes: clashTable(
      plan,
      people.map((person) => ({ id: person.id, name: person.name, divisions: person.entries.map((entry) => entry.event.name) })),
    ),
  };
}
