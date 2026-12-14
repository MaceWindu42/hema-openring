// Stores the entries a scorekeeper device sends.
//
// Safe to call again with the same entries: each entry carries an id the
// device made up, and an id that is already stored is skipped. That is what
// lets a device resend its queue after a dropped connection without anything
// being counted twice.
import { wireEntrySchema } from "@/lib/entries-schema";
import { noCallText } from "@/lib/queue";
import type { EntryVerdict } from "@/lib/ring-types";
import type { RuleSet } from "@/lib/scoring/ruleset-schema";
import { checkEntryAgainstRules, computeMatchState, isBeforeStartEntry, suddenDeathProblem, type LogEntry } from "@/lib/scoring/score";
import { needsWinner } from "@/lib/tournament/stage";
import { makeBracketMatches } from "./bracket-matches";
import { getTournament } from "./auth";
import { recordRingGearCheck } from "./check-in";
import type { Db } from "./db";
import { namesOf, divisionLook } from "./looks";
import { busyInMatch, gearStopsStart, liveClash, queuedInclude, rulesFromConfig, toLogEntry } from "./ring-state";

// An entry cannot claim to be older than this when it arrives.
const MAX_AGE_MS = 12 * 60 * 60 * 1000;

// An entry made this recently was sent while the device was connected. Older
// ones waited on the device through a dropped connection.
const FRESH_MS = 20_000;

// A forfeit may be confirmed this much before the final call has run out by
// the server's reckoning, to allow for the time entries take to arrive.
const CALL_SLACK_MS = 2_000;

interface MatchContext {
  id: string;
  eventId: string;
  // "bracket" or "bronze" for a match whose result moves fighters on.
  stage: string | null;
  // The part of a double elimination bracket, or "".
  bracketPart: string;
  // True for a tie-break match the organiser made a sudden death match.
  suddenDeathOnly: boolean;
  rules: RuleSet;
  redFighterId: string;
  blueFighterId: string;
  names: { red: string; blue: string };
  // The ring the match is listed on, which is not the sender's ring if the
  // organiser moved it after the sender last heard from the server.
  ringNumber: number;
  entries: LogEntry[];
  nextSeq: number;
  started: boolean;
  finished: boolean;
}

export interface ReceiveInput {
  ringNumber: number;
  deviceId: string | null;
  // The device's own time when it sent the batch.
  sentAt: number;
  entries: unknown[];
  // The server time the batch arrived. Left out, the time now is used.
  now?: number;
}

// Returns one verdict per entry, in the order they were sent.
export async function receiveEntries(db: Db, input: ReceiveInput): Promise<EntryVerdict[]> {
  const now = input.now ?? Date.now();

  return db.$transaction(async (tx) => {
    const contexts = new Map<string, MatchContext | null>();
    // Matches refused in this batch because a fighter is busy elsewhere.
    const refused = new Map<string, string>();

    const contextFor = async (matchId: string): Promise<MatchContext | null> => {
      if (contexts.has(matchId)) return contexts.get(matchId) ?? null;
      const match = await tx.match.findUnique({
        where: { id: matchId },
        include: { ring: true, ruleSet: true, red: true, blue: true, exchanges: { orderBy: { seq: "asc" } } },
      });
      let context: MatchContext | null = null;
      if (match) {
        const lastSeq = match.exchanges.length ? match.exchanges[match.exchanges.length - 1].seq : 0;
        context = {
          id: match.id,
          eventId: match.eventId,
          stage: match.stage,
          bracketPart: match.bracketPart,
          suddenDeathOnly: match.suddenDeath,
          rules: rulesFromConfig(match.ruleSet.config),
          redFighterId: match.redFighterId,
          blueFighterId: match.blueFighterId,
          names: { red: match.red.name, blue: match.blue.name },
          ringNumber: match.ring.number,
          entries: match.exchanges.map(toLogEntry),
          nextSeq: lastSeq + 1,
          started: match.startedAt !== null,
          finished: match.status === "finished",
        };
      }
      contexts.set(matchId, context);
      return context;
    };

    // The sending screen's name, for the record of a gear check.
    let deviceLabel: string | null = null;
    const senderName = async (ringNumber: number): Promise<string> => {
      if (deviceLabel === null) {
        const device = input.deviceId ? await tx.device.findUnique({ where: { id: input.deviceId }, select: { label: true } }) : null;
        deviceLabel = device?.label ?? `Ring ${ringNumber} scorekeeper`;
      }
      return deviceLabel;
    };

    const verdicts: EntryVerdict[] = [];
    for (const raw of input.entries) {
      const parsed = wireEntrySchema.safeParse(raw);
      if (!parsed.success) {
        verdicts.push({ status: "rejected", reason: "This entry could not be read." });
        continue;
      }
      const { matchId, createdAt, ...rest } = parsed.data;
      const entry = rest as LogEntry;

      const stored = await tx.exchange.findUnique({ where: { id: entry.id }, select: { id: true } });
      if (stored) {
        verdicts.push({ status: "duplicate" });
        continue;
      }

      const context = await contextFor(matchId);
      if (!context) {
        verdicts.push({ status: "rejected", reason: "That match is not on this ring." });
        continue;
      }

      // The device says how long ago the entry was made. The time it
      // happened is worked out on the server's clock from that, because a
      // device's own clock cannot be trusted.
      const age = Math.min(Math.max(input.sentAt - createdAt, 0), MAX_AGE_MS);
      const occurredAt = new Date(now - age);
      // Made while the device was connected, as far as can be told.
      const fresh = age < FRESH_MS;

      // The organiser moved this match to another ring after this device
      // last heard from the server. A connected scorekeeper is simply told.
      // But entries that waited through a dropped connection record a fight
      // that has already happened here, so the match comes back to this ring
      // and nothing that was scored is thrown away.
      if (context.ringNumber !== input.ringNumber) {
        if (fresh || context.started || context.finished) {
          verdicts.push({ status: "rejected", reason: `That match is on ring ${context.ringNumber} now, not this ring.` });
          continue;
        }
        const here = await tx.ring.findFirst({ where: { number: input.ringNumber } });
        if (!here) {
          verdicts.push({ status: "rejected", reason: "That match is not on this ring." });
          continue;
        }
        const last = await tx.match.findFirst({ where: { ringId: here.id }, orderBy: { position: "desc" } });
        await tx.match.update({ where: { id: context.id }, data: { ringId: here.id, position: (last?.position ?? 0) + 1 } });
        context.ringNumber = input.ringNumber;
      }
      if (context.finished) {
        verdicts.push({ status: "rejected", reason: "That match already has a confirmed result." });
        continue;
      }
      const problem = checkEntryAgainstRules(context.rules, entry);
      if (problem) {
        verdicts.push({ status: "rejected", reason: problem });
        continue;
      }
      // Sudden death is only for a match that needs a winner, level when
      // time has run out, or a tie-break made a sudden death match. The
      // record is the same on the device and here, so this holds for
      // entries that waited through a dropped connection too.
      if (entry.kind === "sudden_death_start") {
        const state = computeMatchState(context.rules, context.entries);
        const problem = suddenDeathProblem(context.rules, state, {
          needsWinner: needsWinner(context.stage, context.bracketPart),
          fromTheStart: context.suddenDeathOnly,
        });
        if (problem) {
          verdicts.push({ status: "rejected", reason: problem });
          continue;
        }
      }
      if (entry.kind === "result" && entry.ending === "refereeDecision") {
        const state = computeMatchState(context.rules, context.entries);
        if (!state.suddenDeath?.exhausted) {
          verdicts.push({ status: "rejected", reason: "The referee's decision is only entered when sudden death has run its course with nobody winning." });
          continue;
        }
      }
      if (entry.kind === "undo") {
        const state = computeMatchState(context.rules, context.entries);
        const target = state.log.find((item) => item.entry.id === entry.undoesId);
        const takesBackClock = state.undoableId === entry.undoesId;
        if (!takesBackClock && (!target || target.voided)) {
          verdicts.push({ status: "rejected", reason: "There was nothing to undo." });
          continue;
        }
      }

      // A final call is only for a fighter who has not appeared, before the
      // match starts. It is never made for someone who is fighting on another
      // ring: nobody loses a match for being where the schedule sent them.
      if (entry.kind === "call_start") {
        if (context.started) {
          verdicts.push({ status: "rejected", reason: "This match has already started, so there is no call to make." });
          continue;
        }
        const busy = fresh ? await busyInMatch(tx, context.id, entry.side) : null;
        if (busy) {
          verdicts.push({ status: "rejected", reason: noCallText(busy) });
          continue;
        }
      }

      // A forfeit for not appearing needs the same care, and, when the rule
      // set gives the call a length, a final call that has run its time.
      // Like the check below, this is only enforced for a connected
      // scorekeeper: entries that waited record what has already happened.
      if (entry.kind === "result" && entry.ending === "forfeit" && entry.side && fresh && !context.started) {
        const busy = await busyInMatch(tx, context.id, entry.side);
        if (busy) {
          verdicts.push({
            status: "rejected",
            reason: `${busy.name} is fighting on ring ${busy.ringNumber}, so this match cannot be given as a forfeit.`,
          });
          continue;
        }
        const seconds = context.rules.noShow.callSeconds;
        if (seconds !== null) {
          const call = computeMatchState(context.rules, context.entries).call;
          const name = context.names[entry.side];
          if (!call || call.side !== entry.side) {
            verdicts.push({
              status: "rejected",
              reason: `Make the final call for ${name} first: tap Not here beside the name. The match can be given as a forfeit when the call runs out.`,
            });
            continue;
          }
          if (call.at !== null && occurredAt.getTime() < call.at + seconds * 1000 - CALL_SLACK_MS) {
            verdicts.push({ status: "rejected", reason: `The final call for ${name} has not run out yet.` });
            continue;
          }
        }
      }

      // A gear check at the ring is made before the match starts.
      if (entry.kind === "gear" && context.started) {
        verdicts.push({ status: "rejected", reason: "This match has already started, so gear is not checked for it now." });
        continue;
      }

      // In a division that checks gear at the ring, a match may not start
      // until each fighter's gear is confirmed. Like the rule below, this is
      // only enforced for a connected scorekeeper: entries that waited
      // through a dropped connection record a fight that has already
      // happened, so they are kept.
      if (!context.started && entry.kind !== "result" && !isBeforeStartEntry(entry) && fresh && !refused.has(context.id)) {
        const row = await tx.match.findUnique({ where: { id: context.id }, include: queuedInclude });
        const tournament = row ? await getTournament(tx) : null;
        const stop = row && tournament ? gearStopsStart(row, namesOf(divisionLook(tournament, row.event))) : null;
        if (stop) {
          verdicts.push({ status: "rejected", reason: stop });
          continue;
        }
      }

      // A match may not start while one of its fighters is in a live match
      // on another ring: nobody can fight in two places at once, so one of
      // the two matches has the wrong fighter. This is only enforced for a
      // connected scorekeeper. Entries that waited through a dropped
      // connection record a fight that has already happened, so they are
      // kept, and the clash shows on the organiser's desk instead.
      if (!context.started && entry.kind !== "result" && !isBeforeStartEntry(entry)) {
        let message = refused.get(context.id) ?? null;
        if (message === null && fresh) {
          message = await liveClash(tx, context.id);
          if (message) refused.set(context.id, message);
        }
        if (message) {
          verdicts.push({ status: "rejected", reason: message });
          continue;
        }
      }

      // The private note is kept on the match only, so it can never travel
      // to a screen with the list of entries.
      let note = "";
      let toStore: LogEntry = entry;
      if (entry.kind === "result" && entry.note !== undefined) {
        const { note: privateNote, ...publicPart } = entry;
        note = privateNote.trim();
        toStore = publicPart;
      }

      await tx.exchange.create({
        data: {
          id: toStore.id,
          matchId: context.id,
          seq: context.nextSeq,
          kind: toStore.kind,
          data: JSON.stringify(toStore),
          clockMs: toStore.clockMs,
          occurredAt,
          deviceId: input.deviceId,
        },
      });
      context.nextSeq += 1;
      context.entries.push({ ...toStore, at: occurredAt.getTime() });

      // A forfeit before the first exchange never counts as a started match,
      // and neither does a final call.
      if (!context.started && entry.kind !== "result" && !isBeforeStartEntry(entry) && entry.kind !== "undo") {
        await tx.match.update({ where: { id: context.id }, data: { startedAt: occurredAt } });
        context.started = true;
      }
      // Every entry taken back before the clock ever ran: the match is not
      // under way after all (see "started" in computeMatchState), so it can
      // be called, checked or moved again like any match still to come.
      if (context.started && entry.kind === "undo" && !computeMatchState(context.rules, context.entries).started) {
        await tx.match.update({ where: { id: context.id }, data: { startedAt: null } });
        context.started = false;
      }

      // A gear check is recorded on the person's entry too: passed, or sent
      // to the gear table, which holds their matches in this division.
      if (entry.kind === "gear") {
        await recordRingGearCheck(tx, {
          eventId: context.eventId,
          personId: entry.side === "red" ? context.redFighterId : context.blueFighterId,
          matchId: context.id,
          ringNumber: context.ringNumber,
          check: entry.check,
          passed: entry.passed,
          note: entry.note ?? "",
          by: await senderName(context.ringNumber),
          at: occurredAt,
        });
      }

      if (entry.kind === "penalty") {
        const state = computeMatchState(context.rules, context.entries);
        const item = state.log.find((scored) => scored.entry.id === entry.id);
        if (item?.penalty) {
          await tx.penalty.create({
            data: {
              exchangeId: entry.id,
              matchId: context.id,
              personId: entry.side === "red" ? context.redFighterId : context.blueFighterId,
              typeId: entry.typeId,
              step: item.penalty.step,
              label: item.penalty.label,
              points: item.penalty.points,
              reason: entry.reason ?? "",
            },
          });
        }
      }

      if (entry.kind === "result") {
        const state = computeMatchState(context.rules, context.entries);
        await tx.match.update({
          where: { id: context.id },
          data: {
            status: "finished",
            finishedAt: occurredAt,
            winner: state.result?.winner ?? "draw",
            endReason: state.result?.reason ?? "endedEarly",
            endSide: state.result?.side ?? null,
            endNote: note || null,
            redScore: state.score.red,
            blueScore: state.score.blue,
          },
        });
        context.finished = true;
        // A bracket result sends the winner on, and in double elimination
        // the loser down to the losers bracket: each next match is made as
        // soon as both of its fighters are known.
        if (context.stage === "bracket" || context.stage === "bronze") await makeBracketMatches(tx, context.eventId);
      }

      verdicts.push({ status: "accepted" });
    }
    return verdicts;
  });
}
