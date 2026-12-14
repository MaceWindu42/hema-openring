// Reads one division from the data file and works out where it stands: pool
// tables, who would advance, the bracket and the placings. The working out
// is done by the plain functions in src/lib/tournament. This file only
// fetches the facts for them.
//
// A pool table needs to know how many exchanges in each match were clean and
// how many were dirty. That comes from the match's own record, read through
// the scoring function, never from a stored total.
import type { Prisma } from "@/generated/prisma/client";
import type { RuleSet } from "@/lib/scoring/ruleset-schema";
import { computeMatchState } from "@/lib/scoring/score";
import { isBracketPart } from "@/lib/tournament/double-elimination";
import { bracketTypeOf, computeDivision, type DivisionComputed, type DivisionInput, type DivisionMatch } from "@/lib/tournament/division";
import { advanceModeOf, formatOf } from "@/lib/tournament/formats";
import { exchangeTally, type ExchangeTally } from "@/lib/tournament/match-facts";
import { isStage, stageLabel } from "@/lib/tournament/stage";
import type { MatchFacts } from "@/lib/tournament/standings";
import { checkedInOn, daysFromRows, divisionDays, eventZone, gearOnDay, localDate, type EventDay } from "@/lib/event-days";
import type { DbOrTx } from "./db";
import { HttpError } from "./http";
import { dbFile } from "./paths";
import { rulesFromConfig, toLogEntry } from "./ring-state";

export const divisionInclude = {
  ruleSet: true,
  // The event's days and whether gear is checked again each day, for the
  // division's own day.
  tournament: { include: { days: true } },
  entries: { include: { person: { include: { dayCheckIns: { select: { dayId: true } } } }, pool: true }, orderBy: { createdAt: "asc" } },
  pools: { orderBy: { number: "asc" } },
  matches: {
    where: { stage: { not: null } },
    orderBy: [{ createdAt: "asc" }, { position: "asc" }],
    include: { ring: true, pool: true, red: true, blue: true, _count: { select: { exchanges: true } } },
  },
} satisfies Prisma.EventInclude;

export type DivisionRow = Prisma.EventGetPayload<{ include: typeof divisionInclude }>;

// The division's days, and how its people stand on the day of its pools
// (or its whole bracket, with no pools): checked in that day, and the gear
// check that counts that day.
export function divisionDayOf(row: DivisionRow): { days: EventDay[]; dayId: string; bracketDayId: string } {
  const days = daysFromRows(row.tournament.days, localDate(Date.now(), eventZone(row.tournament.timeZone)));
  return { days, ...divisionDays(row, days) };
}

export function entryOnDay(row: DivisionRow, entry: DivisionRow["entries"][number], dayId = divisionDayOf(row).dayId): { checkedIn: boolean; gearStatus: string } {
  return {
    checkedIn: checkedInOn({ checkedIn: entry.person.checkedIn, days: entry.person.dayCheckIns.map((item) => item.dayId) }, dayId),
    gearStatus: gearOnDay(entry, dayId, row.tournament.gearEachDay),
  };
}
export type DivisionMatchRow = DivisionRow["matches"][number];

// ---------------------------------------------------------------------------
// Things worth working out once
// ---------------------------------------------------------------------------

interface Memo {
  file: string;
  // A saved rule set never changes, so it is read once.
  rules: Map<string, RuleSet>;
  // A confirmed match's exchange counts, kept until the match is reopened.
  tallies: Map<string, ExchangeTally>;
}

const holder = globalThis as unknown as { __divisionMemo?: Memo };

function memo(): Memo {
  const file = dbFile();
  if (!holder.__divisionMemo || holder.__divisionMemo.file !== file) {
    holder.__divisionMemo = { file, rules: new Map(), tallies: new Map() };
  }
  return holder.__divisionMemo;
}

// Forgets everything worked out, after a backup is put back in place of the
// data file (the file's name stays the same, its contents do not).
export function forgetDivisionMemo(): void {
  holder.__divisionMemo = undefined;
}

async function rulesById(db: DbOrTx, ids: readonly string[]): Promise<Map<string, RuleSet>> {
  const kept = memo().rules;
  const missing = [...new Set(ids)].filter((id) => !kept.has(id));
  if (missing.length > 0) {
    for (const row of await db.ruleSet.findMany({ where: { id: { in: missing } } })) kept.set(row.id, rulesFromConfig(row.config));
  }
  return kept;
}

export async function rulesOfDivision(db: DbOrTx, row: { ruleSetId: string }): Promise<RuleSet> {
  const rules = (await rulesById(db, [row.ruleSetId])).get(row.ruleSetId);
  if (!rules) throw new Error("A division's rule set is missing from the data file.");
  return rules;
}

type FinishedLike = Pick<DivisionMatchRow, "id" | "ruleSetId" | "finishedAt" | "status"> & { _count: { exchanges: number } };

// The clean, dirty and double counts of confirmed matches, by match id.
export async function talliesFor(db: DbOrTx, matches: readonly FinishedLike[]): Promise<Map<string, ExchangeTally>> {
  const kept = memo().tallies;
  if (kept.size > 20_000) kept.clear();
  const keyOf = (match: FinishedLike) => `${match.id}|${match.finishedAt?.getTime() ?? 0}|${match._count.exchanges}`;
  const finished = matches.filter((match) => match.status === "finished");
  const missing = finished.filter((match) => !kept.has(keyOf(match)));
  if (missing.length > 0) {
    const rules = await rulesById(
      db,
      missing.map((match) => match.ruleSetId),
    );
    const exchanges = await db.exchange.findMany({
      where: { matchId: { in: missing.map((match) => match.id) } },
      orderBy: [{ matchId: "asc" }, { seq: "asc" }],
      select: { matchId: true, data: true, occurredAt: true },
    });
    const byMatch = new Map<string, typeof exchanges>();
    for (const exchange of exchanges) byMatch.set(exchange.matchId, [...(byMatch.get(exchange.matchId) ?? []), exchange]);
    for (const match of missing) {
      const matchRules = rules.get(match.ruleSetId);
      if (!matchRules) continue;
      const state = computeMatchState(matchRules, (byMatch.get(match.id) ?? []).map(toLogEntry));
      kept.set(keyOf(match), exchangeTally(state.log));
    }
  }
  const out = new Map<string, ExchangeTally>();
  for (const match of finished) {
    const tally = kept.get(keyOf(match));
    if (tally) out.set(match.id, tally);
  }
  return out;
}

// ---------------------------------------------------------------------------
// From rows to plain facts
// ---------------------------------------------------------------------------

export function matchStatus(match: Pick<DivisionMatchRow, "status" | "startedAt"> & { _count: { exchanges: number } }): DivisionMatch["status"] {
  if (match.status === "finished") return "finished";
  // A final call is an entry too: the match is no longer simply waiting.
  return match.startedAt !== null || match._count.exchanges > 0 ? "on" : "waiting";
}

export function factsOf(match: DivisionMatchRow, tally: ExchangeTally | undefined): MatchFacts | null {
  if (match.status !== "finished" || !match.winner) return null;
  return {
    id: match.id,
    red: match.redFighterId,
    blue: match.blueFighterId,
    winner: match.winner as MatchFacts["winner"],
    forfeit: match.endReason === "forfeit",
    score: { red: match.redScore ?? 0, blue: match.blueScore ?? 0 },
    doubles: tally?.doubles ?? 0,
    clean: tally?.clean ?? { red: 0, blue: 0 },
    dirty: tally?.dirty ?? 0,
    tieBreak: match.stage === "tiebreak" || match.stage === "finalTiebreak",
  };
}

// "Pool B", "Quarter-final", "Losers round 2". "bracketSize" is the
// division's (Event.bracketSize), which names the losers final.
export function labelOf(
  match: { stage: string | null; round: number | null; pool: { number: number } | null; bracketPart?: string | null },
  bracketSize: number | null = null,
): string | null {
  return stageLabel({ stage: match.stage, round: match.round, poolNumber: match.pool?.number ?? null, part: match.bracketPart ?? null, bracketSize });
}

export interface LoadedDivision {
  row: DivisionRow;
  rules: RuleSet;
  input: DivisionInput;
  computed: DivisionComputed;
}

export async function computeRow(db: DbOrTx, row: DivisionRow): Promise<LoadedDivision> {
  const rules = await rulesOfDivision(db, row);
  const tallies = await talliesFor(db, row.matches);
  const input: DivisionInput = {
    format: formatOf(row.format),
    bracketType: bracketTypeOf(row.bracketType),
    bracketReset: row.bracketReset,
    bronzeMatch: row.bronzeMatch,
    advanceMode: advanceModeOf(row.advanceMode),
    advanceCount: row.advanceCount,
    ranking: rules.ranking,
    entrants: row.entries
      .filter((entry) => entry.poolId !== null || entry.bracketSlot !== null)
      .map((entry) => ({
        id: entry.personId,
        poolNumber: entry.pool?.number ?? null,
        poolPosition: entry.poolPosition,
        lots: entry.lots,
        bracketSeed: entry.bracketSeed,
        bracketSlot: entry.bracketSlot,
        // Only a withdrawal made by the organiser from this version on
        // changes anything. One made by an earlier version stays as it was.
        withdrawn: entry.status === "withdrawn" && entry.withdrawnAt !== null ? { setAside: entry.withdrawPools === "setAside" } : null,
      })),
    poolNumbers: row.pools.map((pool) => pool.number),
    matches: row.matches
      .filter((match) => isStage(match.stage))
      .map((match) => ({
        id: match.id,
        stage: match.stage as DivisionMatch["stage"],
        part: isBracketPart(match.bracketPart) ? match.bracketPart : null,
        poolNumber: match.pool?.number ?? null,
        round: match.round,
        slot: match.slot,
        red: match.redFighterId,
        blue: match.blueFighterId,
        status: matchStatus(match),
        facts: factsOf(match, tallies.get(match.id)),
      })),
  };
  return { row, rules, input, computed: computeDivision(input) };
}

export async function loadDivision(db: DbOrTx, eventId: string): Promise<LoadedDivision> {
  const row = await db.event.findUnique({ where: { id: eventId }, include: divisionInclude });
  if (!row) throw new HttpError(404, "That division no longer exists.");
  return computeRow(db, row);
}
