// Reads a ring's matches from the data file and works out what its screens
// should show. Scores are always worked out here from the stored exchanges.
import type { Exchange } from "@/generated/prisma/client";
import {
  CLOCK_NOTICE_MS,
  DEVICE_ONLINE_MS,
  RING_SPLASH_MS,
  type BoardState,
  type FighterInfo,
  type LastResult,
  type RingSnapshot,
  type SnapshotMatch,
} from "@/lib/ring-types";
import { describeFinish, describeScored, formatClock } from "@/lib/scoring/describe";
import { parseRuleSet, RECORDING_LEVELS, type RecordingLevel, type RuleSet } from "@/lib/scoring/ruleset-schema";
import { computeMatchState, type FinishReason, type LogEntry, type Side, type Winner } from "@/lib/scoring/score";
import { getTournament } from "./auth";
import type { DbOrTx } from "./db";

// How many waiting matches a scorekeeper is sent, so it can carry on offline.
const UPCOMING = 6;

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

// A plain message if either fighter of a match is in a live match on another
// ring, or null if both are free. A match is live once it has started and
// until its result is confirmed.
export async function liveClash(db: DbOrTx, matchId: string): Promise<string | null> {
  const match = await db.match.findUnique({ where: { id: matchId }, select: { redFighterId: true, blueFighterId: true, ringId: true } });
  if (!match) return null;
  const people = [match.redFighterId, match.blueFighterId];
  const other = await db.match.findFirst({
    where: {
      id: { not: matchId },
      ringId: { not: match.ringId },
      status: "queued",
      startedAt: { not: null },
      OR: [{ redFighterId: { in: people } }, { blueFighterId: { in: people } }],
    },
    include: { ring: true, red: true, blue: true },
  });
  if (!other) return null;
  const busy = people.includes(other.redFighterId) ? other.red : other.blue;
  return `${busy.name} is in a match on ring ${other.ring.number} that has not finished. Confirm that result first, or ask the organiser to check the match list.`;
}

export async function loadRingSnapshot(db: DbOrTx, ringNumber: number, now = Date.now()): Promise<RingSnapshot | null> {
  const tournament = await getTournament(db);
  if (!tournament || ringNumber < 1 || ringNumber > tournament.ringCount) return null;
  const ring = await db.ring.findUnique({
    where: { tournamentId_number: { tournamentId: tournament.id, number: ringNumber } },
  });
  if (!ring) return null;

  const [rows, waitingCount, finished] = await Promise.all([
    db.match.findMany({
      where: { ringId: ring.id, status: "queued" },
      orderBy: [{ position: "asc" }, { createdAt: "asc" }],
      take: UPCOMING,
      include: { event: true, red: true, blue: true, ruleSet: true, exchanges: { orderBy: { seq: "asc" } } },
    }),
    db.match.count({ where: { ringId: ring.id, status: "queued" } }),
    db.match.findFirst({
      where: { ringId: ring.id, status: "finished" },
      orderBy: { finishedAt: "desc" },
      include: { red: true, blue: true, ruleSet: true },
    }),
  ]);

  // Warn the scorekeeper before they start a match whose fighter is still
  // in a live match on another ring.
  const first = rows[0];
  const blockedReason = first && first.startedAt === null ? await liveClash(db, first.id) : null;

  const ruleSets: Record<string, RuleSet> = {};
  const matches: SnapshotMatch[] = rows.map((row) => {
    if (!ruleSets[row.ruleSetId]) ruleSets[row.ruleSetId] = rulesFromConfig(row.ruleSet.config);
    return {
      id: row.id,
      division: row.event.name,
      ruleSetId: row.ruleSetId,
      recording: recordingLevelFor(row.event.recordingLevel, ruleSets[row.ruleSetId]),
      red: fighter(row.red),
      blue: fighter(row.blue),
      entries: row.exchanges.map(toLogEntry),
    };
  });

  let lastResult: LastResult | null = null;
  if (finished && finished.winner) {
    const names = { red: finished.red.name, blue: finished.blue.name };
    lastResult = {
      matchId: finished.id,
      reason: (finished.endReason ?? "endedEarly") as FinishReason,
      finishedAt: (finished.finishedAt ?? new Date(0)).getTime(),
      red: fighter(finished.red),
      blue: fighter(finished.blue),
      score: { red: finished.redScore ?? 0, blue: finished.blueScore ?? 0 },
      winner: finished.winner as Winner,
      text: describeFinish(
        rulesFromConfig(finished.ruleSet.config),
        {
          reason: (finished.endReason ?? "endedEarly") as FinishReason,
          winner: finished.winner as Winner,
          side: (finished.endSide ?? undefined) as Side | undefined,
        },
        names,
      ),
    };
  }

  return {
    serverNow: now,
    tournamentName: tournament.name,
    ringNumber,
    ruleSets,
    matches,
    waitingCount,
    lastResult,
    blockedReason,
  };
}

export async function loadBoardState(db: DbOrTx, ringNumber: number, now = Date.now()): Promise<BoardState | null> {
  const snapshot = await loadRingSnapshot(db, ringNumber, now);
  if (!snapshot) return null;
  const tournament = await getTournament(db);
  const devices = await db.device.findMany({
    where: { role: "ring", ringNumber, codeEpoch: tournament?.codeEpoch ?? -1 },
  });

  let splashUntil: number | null = null;
  for (const device of devices) {
    if (!device.claimedAt) continue;
    const until = device.claimedAt.getTime() + RING_SPLASH_MS;
    if (until > now && (splashUntil === null || until > splashUntil)) splashUntil = until;
  }
  const scorekeeperConnected = devices.length
    ? devices.some((device) => now - device.lastSeenAt.getTime() < DEVICE_ONLINE_MS)
    : null;

  const [first, second] = snapshot.matches;
  let current: BoardState["current"] = null;
  if (first) {
    const rules = snapshot.ruleSets[first.ruleSetId];
    const state = computeMatchState(rules, first.entries);
    const timeLimitMs = rules.end.timeLimitSeconds === null ? null : rules.end.timeLimitSeconds * 1000;
    // Tell both corners when the clock was adjusted, in the same terms the
    // scoreboard's clock uses (time left when there is a limit).
    let clockNotice: { text: string; until: number } | null = null;
    if (state.clockSet && state.clockSet.at !== null && state.clockSet.at + CLOCK_NOTICE_MS > now) {
      const shown = timeLimitMs === null ? state.clockSet.toMs : Math.max(0, timeLimitMs - state.clockSet.toMs);
      clockNotice = { text: `Clock set to ${formatClock(shown)}`, until: state.clockSet.at + CLOCK_NOTICE_MS };
    }
    current = {
      id: first.id,
      division: first.division,
      red: first.red,
      blue: first.blue,
      started: state.started,
      score: state.score,
      doubles: state.doubles,
      penalties: {
        red: { calls: state.penalties.red.calls, lastLabel: state.penalties.red.lastLabel },
        blue: { calls: state.penalties.blue.calls, lastLabel: state.penalties.blue.lastLabel },
      },
      clock: state.clock,
      timeLimitMs,
      clockNotice,
      lastExchange: state.last ? describeScored(rules, state.last) : null,
      finishText: state.finish ? describeFinish(rules, state.finish, { red: first.red.name, blue: first.blue.name }) : null,
      phase: state.phase,
      onHold: state.onHold,
    };
  }

  return {
    serverNow: now,
    tournamentName: snapshot.tournamentName,
    ringNumber,
    splashUntil,
    scorekeeperConnected,
    current,
    onDeck: second ? { division: second.division, red: second.red, blue: second.blue } : null,
    lastResult: snapshot.lastResult,
  };
}
