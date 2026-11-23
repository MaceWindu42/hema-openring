// Keeps a division's bracket matches in step with its results.
//
// A bracket match is only made once both of its fighters are known, because
// a match always has two real people. makeBracketMatches looks at the
// bracket as it stands and makes every match that is now due and does not
// exist yet. It is safe to call at any time and as often as wanted: it never
// makes a match twice. It is called when the organiser confirms who
// advances, and each time a bracket result is confirmed, which is how a
// winner moves on by themselves.
import { BRONZE_KEY, cellKey, followers, matchesToMake } from "@/lib/tournament/bracket";
import { readRingPlan, ringForMatch } from "@/lib/tournament/bracket-rings";
import { getTournament } from "./auth";
import type { DbOrTx } from "./db";
import { loadDivision, matchStatus, type DivisionMatchRow } from "./division-data";

const keyOf = (match: Pick<DivisionMatchRow, "stage" | "round" | "slot">) =>
  match.stage === "bronze" ? BRONZE_KEY : cellKey(match.round ?? 0, match.slot ?? 0);

// Returns how many matches were made.
export async function makeBracketMatches(db: DbOrTx, eventId: string): Promise<number> {
  const { row, computed } = await loadDivision(db, eventId);
  if (!computed.bracket) return 0;
  const existing = new Set(row.matches.filter((match) => match.stage === "bracket" || match.stage === "bronze").map(keyOf));
  const wanted = matchesToMake(computed.bracket, existing);
  if (wanted.length === 0) return 0;

  const tournament = await getTournament(db);
  if (!tournament) return 0;
  // The rings chosen for the bracket: each match goes to its section's
  // ring, or to the closing ring (see bracket-rings.ts). Rings since taken
  // away are dropped, and ring 1 is used if none is left.
  const plan = readRingPlan(row.bracketRings, row.bracketRing, tournament.ringCount);
  const size = computed.bracket.size;
  const places = new Map<number, { ringId: string; position: number }>();
  let made = 0;
  for (const match of wanted) {
    const number = ringForMatch(plan, size, { part: "winners", stage: match.stage, roundOf: match.roundOf, index: match.index });
    let place = places.get(number);
    if (!place) {
      const ring = await db.ring.findUnique({ where: { tournamentId_number: { tournamentId: tournament.id, number } } });
      if (!ring) continue;
      const last = await db.match.findFirst({ where: { ringId: ring.id }, orderBy: { position: "desc" } });
      place = { ringId: ring.id, position: last?.position ?? 0 };
      places.set(number, place);
    }
    place.position += 1;
    made += 1;
    await db.match.create({
      data: {
        eventId: row.id,
        ringId: place.ringId,
        ruleSetId: row.ruleSetId,
        redFighterId: match.red,
        blueFighterId: match.blue,
        position: place.position,
        stage: match.stage,
        round: match.roundOf,
        slot: match.index,
        isDemo: row.isDemo,
      },
    });
  }
  return made;
}

// The matches that took a fighter from this one: the next round's match,
// and for a semi-final the bronze match too. Only the ones that exist.
export async function followingMatches(db: DbOrTx, match: { eventId: string; stage: string | null; round: number | null; slot: number | null }) {
  if (match.stage !== "bracket" || match.round === null || match.slot === null) return [];
  const keys = new Set(followers(match.round, match.slot));
  if (keys.size === 0) return [];
  const rows = await db.match.findMany({
    where: { eventId: match.eventId, stage: { in: ["bracket", "bronze"] } },
    include: { red: true, blue: true, ring: true, pool: true, _count: { select: { exchanges: true } } },
  });
  return rows.filter((row) => keys.has(keyOf(row))).map((row) => ({ row, status: matchStatus(row) }));
}
