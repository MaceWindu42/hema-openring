// The bracket matches still to be made on each ring (see src/lib/to-come.ts),
// read from the data file. Every scoreboard asks for its ring's picture
// about once a second, so the answer is kept while nothing it depends on
// changes.
import { divisionDays } from "@/lib/event-days";
import { bracketMatchesToCome, toComeOnRing, type ToComeMatch } from "@/lib/to-come";
import { getTournament } from "./auth";
import type { Db, DbOrTx } from "./db";
import { loadPublicDivisions } from "./divisions";
import { dbFile } from "./paths";
import { REAL_DIVISION } from "./rehearsal-filter";
import { loadDayFilter } from "./ring-state";

// The answer is kept until something it depends on changes: a match is
// made, finished, reopened or removed, or a division's bracket, its rings or
// its day change. Checking that is two small reads.
const holder = globalThis as unknown as { __toCome?: { file: string; key: string; all: ToComeMatch[] } | null };

export async function loadToCome(db: DbOrTx, now = Date.now()): Promise<ToComeMatch[]> {
  const tournament = await getTournament(db);
  if (!tournament) return [];
  const [counts, latest, events, dayFilter] = await Promise.all([
    db.match.groupBy({ by: ["status"], _count: { _all: true } }),
    db.match.aggregate({ _max: { createdAt: true, finishedAt: true } }),
    db.event.findMany({
      where: { tournamentId: tournament.id, ...REAL_DIVISION },
      orderBy: { createdAt: "asc" },
      select: { id: true, dayId: true, bracketDayId: true, bracketRing: true, bracketRings: true, bracketSize: true, bracketType: true, bronzeMatch: true },
    }),
    loadDayFilter(db, now),
  ]);
  const key = JSON.stringify([
    tournament.ringCount,
    counts.map((row) => [row.status, row._count._all]).sort(),
    latest._max.createdAt?.getTime() ?? 0,
    latest._max.finishedAt?.getTime() ?? 0,
    events,
    dayFilter.currentDayId,
  ]);
  const kept = holder.__toCome;
  if (kept && kept.file === dbFile() && kept.key === key) return kept.all;
  const divisions = await loadPublicDivisions(db as Db);
  const multi = dayFilter.days.length > 1;
  const onDay = (divisionId: string) => {
    if (!multi) return true;
    const event = events.find((item) => item.id === divisionId);
    return event ? divisionDays(event, dayFilter.days).bracketDayId === dayFilter.currentDayId : true;
  };
  const all = bracketMatchesToCome(divisions, tournament.ringCount, onDay);
  holder.__toCome = { file: dbFile(), key, all };
  return all;
}

// The stage names still to come on one ring: ["Final", "Bronze match"].
export async function loadToComeOnRing(db: DbOrTx, ringNumber: number, now = Date.now()): Promise<string[]> {
  return toComeOnRing(await loadToCome(db, now), ringNumber);
}
