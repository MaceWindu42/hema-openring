// Withdrawing a person from a division, and taking a withdrawal back.
//
// What a withdrawal does depends on how far the division has got (see
// withdrawOptions in divisions.ts):
//   - before the draw, they are simply not drawn;
//   - after the draw, before the pools finish, the organiser chooses:
//     forfeit their remaining pool matches (the usual choice: each opponent
//     is given the win) or set all their pool results aside (their matches
//     count for nothing and the ones not fought are taken off the rings);
//   - once their pool matches are done, their results stay and the next
//     person in the standings moves up into the bracket;
//   - in a bracket, single or double elimination, every match they would
//     still fight is given to the opponent as a forfeit as it comes up. Or,
//     before any bracket match starts, the bracket can be taken back so the
//     next person moves up, and the organiser confirms it again.
//
// Forfeits are never given by themselves: a withdrawal is the organiser's
// decision, confirmed on the division's page. The reason and the note are
// kept for the organiser and never reach a public screen.
import { isPoolChoice, isWithdrawReason, withdrawReasonLabel, type PoolChoice, type WithdrawReason } from "@/lib/check-in";
import { makeBracketMatches } from "./bracket-matches";
import type { Db, DbOrTx } from "./db";
import { reopenMatchIn } from "./desk";
import { loadDivision } from "./division-data";
import { takeBackSecondStage, undoBlocked, withdrawOptions } from "./divisions";
import { formatOf, hasFinalPool } from "@/lib/tournament/formats";
import { HttpError } from "./http";
import { readChanges, settleWithdrawnMatches } from "./withdrawn-matches";

export const WITHDRAW_NOTE_MAX = 300;

export interface WithdrawInput {
  personId: string;
  reason: WithdrawReason | string;
  note?: string;
  // After the draw, before the pools finish. Forfeit unless chosen.
  pools?: PoolChoice | string;
  // In a bracket no match of which has started: "remake" takes the bracket
  // back so the next person moves up. Forfeit unless chosen.
  bracket?: "remake" | "forfeit";
}

// Settles the withdrawn people's matches and makes the bracket's next
// matches, until nothing changes. Returns how many matches were changed.
async function settle(tx: DbOrTx, eventId: string): Promise<number> {
  const settled = await settleWithdrawnMatches(tx, eventId);
  if (settled.bracket > 0) await makeBracketMatches(tx, eventId);
  return settled.forfeited + settled.removed;
}

export async function withdrawFromDivision(db: Db, eventId: string, input: WithdrawInput, now = new Date()): Promise<string> {
  if (!isWithdrawReason(input.reason)) throw new HttpError(400, "Choose why they are withdrawing: injury, left the event, disqualified or other.");
  const note = (input.note ?? "").replace(/\s+/g, " ").trim();
  if (note.length > WITHDRAW_NOTE_MAX) throw new HttpError(400, `Keep the note to ${WITHDRAW_NOTE_MAX} letters or fewer.`);
  if (input.pools !== undefined && !isPoolChoice(input.pools)) throw new HttpError(400, "Choose to forfeit their pool matches or to set their pool results aside.");
  return db.$transaction(async (tx) => {
    const loaded = await loadDivision(tx, eventId);
    const entry = loaded.row.entries.find((item) => item.personId === input.personId);
    if (!entry) throw new HttpError(404, "That person is not entered in this division.");
    if (entry.status !== "entered") throw new HttpError(409, `${entry.person.name} has already withdrawn from ${loaded.row.name}.`);
    const options = withdrawOptions(loaded, input.personId);
    if (!options) throw new HttpError(409, "That person is not entered in this division.");
    if (options.blocked) throw new HttpError(409, options.blocked);

    let pools: "" | PoolChoice = "";
    if (options.choosePools) pools = (input.pools as PoolChoice | undefined) ?? "forfeit";
    else if (options.stage === "afterPools" || options.stage === "bracket" || options.stage === "out") pools = "forfeit";
    let remade = false;
    // In "Pools, then a final pool" the final pool stands where a bracket
    // would: the same choices, in its own words.
    const second = hasFinalPool(formatOf(loaded.row.format)) ? "final pool" : "bracket";
    if (input.bracket === "remake") {
      if (!options.canRemakeBracket) throw new HttpError(409, `A ${second} match has already started, so the ${second} stands. Their matches are given to their opponents as they come up.`);
      await takeBackSecondStage(tx, eventId);
      remade = true;
    }
    if (pools === "setAside") {
      // The tables change, so lots drawn for a tie no longer stand.
      await tx.entry.updateMany({ where: { eventId, lots: { not: null } }, data: { lots: null } });
    }
    await tx.entry.update({
      where: { id: entry.id },
      data: { status: "withdrawn", withdrawReason: input.reason, withdrawNote: note, withdrawnAt: now, withdrawPools: pools, withdrawChanges: "[]" },
    });
    const changed = await settle(tx, eventId);

    const name = entry.person.name;
    const changedText = changed === 0 ? "" : changed === 1 ? " 1 match was changed." : ` ${changed} matches were changed.`;
    switch (options.stage) {
      case "beforeDraw":
        return `${name} is withdrawn from ${loaded.row.name} and will not be drawn.`;
      case "pools":
        return pools === "setAside"
          ? `${name} is withdrawn. Their pool results are set aside and their matches still to come were taken off the rings.${changedText}`
          : `${name} is withdrawn. Their remaining pool matches were given to their opponents as forfeits.${changedText}`;
      case "afterPools":
        return `${name} is withdrawn. Their pool results stay, and the next person in the standings moves up.`;
      case "bracket":
        return remade
          ? `${name} is withdrawn and the ${second} was taken back. Check who advances below and confirm the ${second} again: the next person in the standings moves up.`
          : `${name} is withdrawn. Their ${second} matches go to their opponents as forfeits as they come up.${changedText}`;
      case "out":
        return `${name} is withdrawn. They keep their place, marked withdrawn.`;
    }
  }, { timeout: 60_000 });
}

// Takes a withdrawal back, if none of the matches it changed has been fought
// since: each match given as a forfeit is reopened (which is refused if a
// match that rested on its result has started), and each match taken off
// the rings is put back at the end of its ring's list.
export async function undoWithdrawal(db: Db, eventId: string, personId: string): Promise<string> {
  return db.$transaction(async (tx) => {
    const loaded = await loadDivision(tx, eventId);
    const entry = loaded.row.entries.find((item) => item.personId === personId);
    if (!entry) throw new HttpError(404, "That person is not entered in this division.");
    if (entry.status !== "withdrawn") throw new HttpError(409, `${entry.person.name} has not withdrawn from ${loaded.row.name}.`);
    const blocked = undoBlocked(loaded.row, entry);
    if (blocked) throw new HttpError(409, blocked);

    const changes = readChanges(entry.withdrawChanges);
    // Entered again first, so that the matches put back are not settled
    // again straight away.
    await tx.entry.update({
      where: { id: entry.id },
      data: { status: "entered", withdrawReason: null, withdrawNote: "", withdrawnAt: null, withdrawPools: "", withdrawChanges: "" },
    });
    let reopened = 0;
    let restored = 0;
    for (const change of [...changes].reverse()) {
      if (change.kind === "forfeit") {
        const match = await tx.match.findUnique({ where: { id: change.matchId }, include: { red: true, blue: true } });
        // A match the forfeit made was taken off when an earlier one was
        // reopened, or the result was reopened since: nothing to do.
        if (!match || match.status !== "finished" || match.endReason !== "forfeit") continue;
        try {
          await reopenMatchIn(tx, match.id);
        } catch (problem) {
          if (problem instanceof HttpError) {
            throw new HttpError(409, `This withdrawal cannot be taken back: ${match.red.name} against ${match.blue.name} was given as a forfeit, and ${problem.message.charAt(0).toLowerCase()}${problem.message.slice(1)}`);
          }
          throw problem;
        }
        reopened += 1;
      } else {
        const last = await tx.match.findFirst({ where: { ringId: change.ringId }, orderBy: { position: "desc" } });
        await tx.match.create({
          data: {
            eventId,
            ringId: change.ringId,
            ruleSetId: loaded.row.ruleSetId,
            redFighterId: change.red,
            blueFighterId: change.blue,
            position: (last?.position ?? 0) + 1,
            stage: change.stage,
            poolId: change.poolId,
            round: change.round,
            slot: change.slot,
            suddenDeath: change.suddenDeath,
            isDemo: change.isDemo,
          },
        });
        restored += 1;
      }
    }
    if (entry.withdrawPools === "setAside") await tx.entry.updateMany({ where: { eventId, lots: { not: null } }, data: { lots: null } });
    // A match reopened here may be against someone else who has withdrawn.
    await settle(tx, eventId);
    const parts: string[] = [];
    if (reopened > 0) parts.push(reopened === 1 ? "1 forfeit was reopened" : `${reopened} forfeits were reopened`);
    if (restored > 0) parts.push(restored === 1 ? "1 match was put back on its ring" : `${restored} matches were put back on their rings`);
    return `${entry.person.name} is entered in ${loaded.row.name} again (the withdrawal was for: ${withdrawReasonLabel(entry.withdrawReason).toLowerCase()}).${parts.length > 0 ? ` ${parts.join(", and ")}.` : ""}`;
  }, { timeout: 60_000 });
}

// ---------------------------------------------------------------------------
// Withdrawing from the whole event
// ---------------------------------------------------------------------------

// One division in a withdrawal from the whole event: what will happen
// there, or why it cannot be done here.
export interface EventWithdrawalLine {
  divisionId: string;
  division: string;
  text: string;
  // Set when this division cannot be withdrawn from here (a match of theirs
  // has started, or the division is marked final).
  blocked: string | null;
}

export interface EventWithdrawalPreview {
  personId: string;
  name: string;
  // Every division they are still entered in, in the order the divisions
  // were made.
  lines: EventWithdrawalLine[];
}

// What withdrawing from the whole event does in each division, with the
// usual choices made: remaining pool matches and bracket matches go to the
// opponents as forfeits. A division needing another choice is withdrawn on
// its own page.
function eventLineText(options: NonNullable<ReturnType<typeof withdrawOptions>>, second: string): string {
  switch (options.stage) {
    case "beforeDraw":
      return "Not drawn yet: they are simply left out of the draw.";
    case "pools":
      return "Their remaining pool matches go to their opponents as forfeits. Results already fought stay in the tables.";
    case "bracket":
      return `Their ${second} matches go to their opponents as forfeits as they come up. They keep the place their results earn, marked withdrawn.`;
    default:
      return options.text;
  }
}

export async function eventWithdrawalPreview(db: Db, personId: string): Promise<EventWithdrawalPreview> {
  const person = await db.person.findUnique({
    where: { id: personId },
    include: { entries: { where: { status: "entered" }, include: { event: { select: { id: true, createdAt: true } } } } },
  });
  if (!person) throw new HttpError(404, "That person is no longer on the list.");
  const lines: EventWithdrawalLine[] = [];
  for (const entry of [...person.entries].sort((a, b) => a.event.createdAt.getTime() - b.event.createdAt.getTime())) {
    const loaded = await loadDivision(db, entry.eventId);
    const options = withdrawOptions(loaded, personId);
    if (!options) continue;
    const second = hasFinalPool(formatOf(loaded.row.format)) ? "final pool" : "bracket";
    lines.push({ divisionId: entry.eventId, division: loaded.row.name, text: eventLineText(options, second), blocked: options.blocked });
  }
  return { personId, name: person.name, lines };
}

// Withdraws a person from every division they are still entered in, with
// one reason and note for all, as if done on each division's page with the
// usual choices (forfeits). A division that cannot be done here is left
// as it is and named in the answer.
export async function withdrawFromEvent(db: Db, personId: string, input: Omit<WithdrawInput, "personId" | "pools" | "bracket">, now = new Date()): Promise<string> {
  if (!isWithdrawReason(input.reason)) throw new HttpError(400, "Choose why they are withdrawing: injury, left the event, disqualified or other.");
  const preview = await eventWithdrawalPreview(db, personId);
  if (preview.lines.length === 0) throw new HttpError(409, `${preview.name} is not entered in any division, so there is nothing to withdraw from.`);
  const done: string[] = [];
  const left: string[] = [];
  for (const line of preview.lines) {
    if (line.blocked) {
      left.push(`${line.division}: ${line.blocked}`);
      continue;
    }
    try {
      await withdrawFromDivision(db, line.divisionId, { personId, reason: input.reason, note: input.note, pools: "forfeit", bracket: "forfeit" }, now);
      done.push(line.division);
    } catch (problem) {
      if (!(problem instanceof HttpError)) throw problem;
      left.push(`${line.division}: ${problem.message}`);
    }
  }
  if (done.length === 0) throw new HttpError(409, `${preview.name} was not withdrawn. ${left.join(" ")}`);
  const list = done.length === 1 ? done[0] : `${done.slice(0, -1).join(", ")} and ${done[done.length - 1]}`;
  const rest = left.length > 0 ? ` Still entered: ${left.join(" ")}` : "";
  return `${preview.name} is withdrawn from ${list}.${rest}`;
}
