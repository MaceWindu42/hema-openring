// Keeps the matches of people who withdrew in step with their withdrawal.
//
// When a person withdraws after the draw, every match of theirs in that
// division that has not started is settled as it comes up:
//   - a pool or tie-break match, when the organiser chose to set their pool
//     results aside, is taken off its ring (it would count for nothing);
//   - any other match is given to the opponent as a forfeit, as the rule set
//     counts a forfeit. In a bracket that sends the opponent on, which may
//     make the next match, which may be theirs again: the caller makes the
//     bracket's next matches and calls this again until nothing changes.
//
// It is safe to call at any time and as often as wanted. It only looks at
// withdrawals made by the organiser from this version on ("withdrawnAt" is
// set): a person withdrawn by an older version keeps their matches as they
// were. Each change is written down on the withdrawn person's entry, so the
// withdrawal can be taken back.
import crypto from "node:crypto";
import { computeMatchState, type LogEntry, type Side } from "@/lib/scoring/score";
import type { DbOrTx } from "./db";
import { rulesFromConfig, toLogEntry } from "./ring-state";

// What a withdrawal changed, in order.
export type WithdrawChange =
  | { kind: "forfeit"; matchId: string }
  | {
      kind: "removed";
      ringId: string;
      ruleSetId: string;
      stage: string;
      poolId: string | null;
      round: number | null;
      slot: number | null;
      red: string;
      blue: string;
      suddenDeath: boolean;
      isDemo: boolean;
    };

export function readChanges(text: string): WithdrawChange[] {
  if (!text) return [];
  try {
    const value: unknown = JSON.parse(text);
    return Array.isArray(value) ? (value as WithdrawChange[]) : [];
  } catch {
    return [];
  }
}

const POOL_STAGES = new Set(["pool", "tiebreak"]);
const BRACKET_STAGES = new Set(["bracket", "bronze"]);

// Records the opponent's win for a match one side has withdrawn from, as a
// forfeit entry in the match record, the same as a scorekeeper's.
async function forfeitMatch(
  db: DbOrTx,
  match: { id: string; ruleSet: { config: string }; exchanges: { seq: number; clockMs: number; data: string; occurredAt: Date }[] },
  side: Side,
  at: Date,
): Promise<void> {
  const rules = rulesFromConfig(match.ruleSet.config);
  const last = match.exchanges[match.exchanges.length - 1];
  const entry = { id: `withdrawn-${crypto.randomUUID()}`, kind: "result", ending: "forfeit", side, clockMs: last?.clockMs ?? 0 } as LogEntry;
  const state = computeMatchState(rules, [...match.exchanges.map(toLogEntry), { ...entry, at: at.getTime() }]);
  await db.exchange.create({
    data: { id: entry.id, matchId: match.id, seq: (last?.seq ?? 0) + 1, kind: "result", data: JSON.stringify(entry), clockMs: entry.clockMs, occurredAt: at },
  });
  await db.match.update({
    where: { id: match.id },
    data: {
      status: "finished",
      finishedAt: at,
      winner: state.result?.winner ?? (side === "red" ? "blue" : "red"),
      endReason: "forfeit",
      endSide: side,
      endNote: "Withdrawn from the division",
      redScore: state.score.red,
      blueScore: state.score.blue,
    },
  });
}

export interface Settled {
  forfeited: number;
  removed: number;
  // How many of the forfeits were bracket matches: their winners move on.
  bracket: number;
}

export async function settleWithdrawnMatches(db: DbOrTx, eventId: string, now = new Date()): Promise<Settled> {
  const settled: Settled = { forfeited: 0, removed: 0, bracket: 0 };
  const entries = await db.entry.findMany({ where: { eventId, status: "withdrawn", withdrawnAt: { not: null } } });
  if (entries.length === 0) return settled;
  const byPerson = new Map(entries.map((entry) => [entry.personId, entry]));
  const ids = [...byPerson.keys()];
  const matches = await db.match.findMany({
    where: { eventId, status: "queued", startedAt: null, stage: { not: null }, OR: [{ redFighterId: { in: ids } }, { blueFighterId: { in: ids } }] },
    orderBy: [{ createdAt: "asc" }, { position: "asc" }],
    include: { ruleSet: true, exchanges: { orderBy: { seq: "asc" } } },
  });
  const changes = new Map<string, WithdrawChange[]>();
  const note = (personId: string, change: WithdrawChange) => changes.set(personId, [...(changes.get(personId) ?? []), change]);

  for (const match of matches) {
    const red = byPerson.get(match.redFighterId);
    const blue = byPerson.get(match.blueFighterId);
    const stage = match.stage ?? "";
    const asideBy = POOL_STAGES.has(stage) ? [red, blue].find((entry) => entry?.withdrawPools === "setAside") : undefined;
    if (asideBy) {
      await db.match.delete({ where: { id: match.id } });
      note(asideBy.personId, {
        kind: "removed",
        ringId: match.ringId,
        ruleSetId: match.ruleSetId,
        stage,
        poolId: match.poolId,
        round: match.round,
        slot: match.slot,
        red: match.redFighterId,
        blue: match.blueFighterId,
        suddenDeath: match.suddenDeath,
        isDemo: match.isDemo,
      });
      settled.removed += 1;
      continue;
    }
    // When both have withdrawn, the red side goes through and is settled
    // in turn at their next match.
    const side: Side = blue ? "blue" : "red";
    const owner = (side === "blue" ? blue : red) as NonNullable<typeof red>;
    await forfeitMatch(db, match, side, now);
    note(owner.personId, { kind: "forfeit", matchId: match.id });
    settled.forfeited += 1;
    if (BRACKET_STAGES.has(stage)) settled.bracket += 1;
  }

  for (const [personId, added] of changes) {
    const entry = byPerson.get(personId);
    if (!entry) continue;
    await db.entry.update({ where: { id: entry.id }, data: { withdrawChanges: JSON.stringify([...readChanges(entry.withdrawChanges), ...added]) } });
  }
  return settled;
}
