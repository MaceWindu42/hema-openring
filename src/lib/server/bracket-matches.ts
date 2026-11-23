// Keeps a division's bracket matches in step with its results.
//
// A bracket match is only made once both of its fighters are known, because
// a match always has two real people. makeBracketMatches looks at the
// bracket as it stands and makes every match that is now due and does not
// exist yet. It is safe to call at any time and as often as wanted: it never
// makes a match twice. It is called when the organiser confirms who
// advances, and each time a bracket result is confirmed, which is how a
// winner moves on by themselves, and in double elimination how a loser
// drops to the losers bracket.
//
// A new match for someone who has withdrawn from the division is given to
// their opponent as a forfeit straight away (see withdrawn-matches.ts), and
// the matches that result makes are made in turn.
import { matchesToMake, staleMatches } from "@/lib/tournament/bracket";
import { readRingPlan, ringForMatch } from "@/lib/tournament/bracket-rings";
import { computeDivision, matchKey } from "@/lib/tournament/division";
import { doubleMatchesToMake, type BracketPart } from "@/lib/tournament/double-elimination";
import { getTournament } from "./auth";
import type { DbOrTx } from "./db";
import { loadDivision, matchStatus, type DivisionMatchRow } from "./division-data";
import { settleWithdrawnMatches } from "./withdrawn-matches";

const isBracketRow = (match: Pick<DivisionMatchRow, "stage">) => match.stage === "bracket" || match.stage === "bronze";

// The key of a stored bracket match in its bracket (see matchKey).
export const keyOfRow = (match: Pick<DivisionMatchRow, "stage" | "round" | "slot" | "bracketPart">) =>
  matchKey({ stage: match.stage, round: match.round, slot: match.slot, part: match.bracketPart });

interface Wanted {
  stage: "bracket" | "bronze";
  // The part for the rings, and what is stored ("" for single elimination).
  part: BracketPart;
  stored: string;
  round: number;
  index: number;
  red: string;
  blue: string;
}

// Returns how many matches were made.
export async function makeBracketMatches(db: DbOrTx, eventId: string): Promise<number> {
  const { row, computed } = await loadDivision(db, eventId);
  const size = computed.double?.size ?? computed.bracket?.size;
  if (size === undefined) return 0;
  const existing = new Set(row.matches.filter(isBracketRow).map(keyOfRow));
  const wanted: Wanted[] = computed.double
    ? doubleMatchesToMake(computed.double, existing).map((match) => ({ stage: "bracket", stored: match.part, ...match }))
    : computed.bracket
      ? matchesToMake(computed.bracket, existing).map((match) => ({
          stage: match.stage,
          part: "winners",
          stored: "",
          round: match.roundOf,
          index: match.index,
          red: match.red,
          blue: match.blue,
        }))
      : [];
  if (wanted.length === 0) return 0;

  const tournament = await getTournament(db);
  if (!tournament) return 0;
  // The rings chosen for the bracket: each match goes to its section's
  // ring, or to the closing ring (see bracket-rings.ts). Rings since taken
  // away are dropped, and ring 1 is used if none is left.
  const plan = readRingPlan(row.bracketRings, row.bracketRing, tournament.ringCount);
  const places = new Map<number, { ringId: string; position: number }>();
  let made = 0;
  for (const match of wanted) {
    const number = ringForMatch(plan, size, { part: match.part, stage: match.stage, roundOf: match.round, index: match.index });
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
        bracketPart: match.stored,
        round: match.round,
        slot: match.index,
        isDemo: row.isDemo,
      },
    });
  }
  if (made > 0) {
    const settled = await settleWithdrawnMatches(db, eventId);
    if (settled.bracket > 0) made += await makeBracketMatches(db, eventId);
  }
  return made;
}

// The bracket matches that rest on this match's result: the match its
// winner went on to, in double elimination the match its loser dropped
// into, and the second grand final for a grand final. Found by working the
// bracket out again without this result: every made match whose place no
// longer holds the same two people took a fighter from it, directly or
// through a bye. Only the ones that exist.
export async function followingMatches(db: DbOrTx, match: { id: string; eventId: string; stage: string | null }) {
  if (!match.stage || !isBracketRow(match)) return [];
  const loaded = await loadDivision(db, match.eventId);
  const without = computeDivision({
    ...loaded.input,
    matches: loaded.input.matches.map((item) => (item.id === match.id ? { ...item, status: "on" as const, facts: null } : item)),
  });
  const made = loaded.row.matches
    .filter((row) => isBracketRow(row) && row.id !== match.id)
    .map((row) => ({ key: keyOfRow(row), red: row.redFighterId, blue: row.blueFighterId, row }));
  const stale = new Set(staleMatches(without.cells, made));
  return made.filter((item) => stale.has(item.key)).map((item) => ({ row: item.row, status: matchStatus(item.row) }));
}
