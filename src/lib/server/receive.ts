// Stores the entries a scorekeeper device sends.
//
// Safe to call again with the same entries: each entry carries an id the
// device made up, and an id that is already stored is skipped. That is what
// lets a device resend its queue after a dropped connection without anything
// being counted twice.
import { wireEntrySchema } from "@/lib/entries-schema";
import type { EntryVerdict } from "@/lib/ring-types";
import type { RuleSet } from "@/lib/scoring/ruleset-schema";
import { checkEntryAgainstRules, computeMatchState, type LogEntry } from "@/lib/scoring/score";
import type { Db } from "./db";
import { liveClash, rulesFromConfig, toLogEntry } from "./ring-state";

// An entry cannot claim to be older than this when it arrives.
const MAX_AGE_MS = 12 * 60 * 60 * 1000;

// An entry made this recently was sent while the device was connected. Older
// ones waited on the device through a dropped connection.
const FRESH_MS = 20_000;

interface MatchContext {
  id: string;
  rules: RuleSet;
  redFighterId: string;
  blueFighterId: string;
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
        include: { ring: true, ruleSet: true, exchanges: { orderBy: { seq: "asc" } } },
      });
      let context: MatchContext | null = null;
      if (match && match.ring.number === input.ringNumber) {
        const lastSeq = match.exchanges.length ? match.exchanges[match.exchanges.length - 1].seq : 0;
        context = {
          id: match.id,
          rules: rulesFromConfig(match.ruleSet.config),
          redFighterId: match.redFighterId,
          blueFighterId: match.blueFighterId,
          entries: match.exchanges.map(toLogEntry),
          nextSeq: lastSeq + 1,
          started: match.startedAt !== null,
          finished: match.status === "finished",
        };
      }
      contexts.set(matchId, context);
      return context;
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
      if (context.finished) {
        verdicts.push({ status: "rejected", reason: "That match already has a confirmed result." });
        continue;
      }
      const problem = checkEntryAgainstRules(context.rules, entry);
      if (problem) {
        verdicts.push({ status: "rejected", reason: problem });
        continue;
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

      // The device says how long ago the entry was made. The time it
      // happened is worked out on the server's clock from that, because a
      // device's own clock cannot be trusted.
      const age = Math.min(Math.max(input.sentAt - createdAt, 0), MAX_AGE_MS);
      const occurredAt = new Date(now - age);

      // A match may not start while one of its fighters is in a live match
      // on another ring: nobody can fight in two places at once, so one of
      // the two matches has the wrong fighter. This is only enforced for a
      // connected scorekeeper. Entries that waited through a dropped
      // connection record a fight that has already happened, so they are
      // kept, and the clash shows on the organiser's desk instead.
      if (!context.started && entry.kind !== "result") {
        let message = refused.get(context.id) ?? null;
        if (message === null && age < FRESH_MS) {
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

      // A forfeit before the first exchange never counts as a started match.
      if (!context.started && entry.kind !== "result") {
        await tx.match.update({ where: { id: context.id }, data: { startedAt: occurredAt } });
        context.started = true;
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
      }

      verdicts.push({ status: "accepted" });
    }
    return verdicts;
  });
}
