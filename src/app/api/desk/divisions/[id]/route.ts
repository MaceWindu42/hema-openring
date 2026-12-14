// One division on the organiser's desk: everything its page shows (GET) and
// every change that can be made to it (POST). Both need the organiser
// sign-in.
import { z } from "zod";
import { requireOrganiser } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";
import { fillPoolWithMadeUpResults } from "@/lib/server/demo";
import { MAX_RINGS, renameDivision, reopenMatch, setDivisionRecording, setDivisionRuleSet } from "@/lib/server/desk";
import {
  ADVANCE_COUNT,
  SEED_NUMBER,
  acceptDraw,
  addTieBreakMatches,
  confirmAdvancement,
  discardPools,
  drawLots,
  loadDivisionView,
  makePoolMatches,
  markDivisionFinal,
  movePoolMember,
  previewDraw,
  redrawSeeding,
  setBracketRing,
  setBracketRings,
  setDivisionFormat,
  setEntrySeed,
  setPoolRing,
  undoAdvancement,
  type DrawPreview,
} from "@/lib/server/divisions";
import { HttpError, assertSameOrigin, ok, readJson, route } from "@/lib/server/http";
import { clearOfClassesText, keepClearOfClasses } from "@/lib/server/class-times";
import { GEAR_LINE_MAX, GEAR_LINES_MAX } from "@/lib/check-in";
import { MATCH_MINUTES, setDivisionCheckIn } from "@/lib/server/divisions";
import { refuseRehearsalChange } from "@/lib/server/rehearsal";
import { WITHDRAW_NOTE_MAX, undoWithdrawal, withdrawFromDivision } from "@/lib/server/withdrawals";
import { describeRingPlan } from "@/lib/tournament/bracket-rings";
import { forgetPublicBody } from "@/lib/server/public-state";
import { jsonOrNotModified } from "@/lib/server/etag";
import { ENTER_AT_ONCE, enterPeople } from "@/lib/server/people";
import { POOL_SIZE } from "@/lib/tournament/pools";
import { formatOf, hasFinalPool } from "@/lib/tournament/formats";

const id = z.string().min(1).max(64);
const ringNumber = z.number("Choose a ring.").int().min(1).max(MAX_RINGS);
const poolNumber = z.number().int().min(1).max(200);
const drawNumber = z
  .number("Enter a draw number.")
  .int("A draw number is a whole number.")
  .min(0, "A draw number cannot be below zero.")
  .max(2_000_000_000, "That draw number is too big.");
const people = z.array(id).max(2000);

const action = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("setFormat"),
    format: z.string().max(40).optional(),
    bracketType: z.enum(["single", "double"]).optional(),
    bracketReset: z.boolean().optional(),
    bronzeMatch: z.boolean().optional(),
    spreadClubs: z.boolean().optional(),
    separatePools: z.boolean().optional(),
    poolSize: z.number("Enter about how many people in each pool.").int("Enter a whole number.").min(POOL_SIZE.min, `At least ${POOL_SIZE.min} in a pool.`).max(POOL_SIZE.max, `At most ${POOL_SIZE.max} in a pool.`).optional(),
    advanceMode: z.enum(["overall", "perPool"]).optional(),
    advanceCount: z
      .number("Enter how many advance.")
      .int("Enter a whole number.")
      .min(ADVANCE_COUNT.min, `At least ${ADVANCE_COUNT.min} must advance.`)
      .max(ADVANCE_COUNT.max, `At most ${ADVANCE_COUNT.max} can advance.`)
      .optional(),
  }),
  z.object({
    action: z.literal("setSeed"),
    personId: id,
    seed: z
      .number("Enter a seed number, or leave it blank.")
      .int("A seed number is a whole number.")
      .min(SEED_NUMBER.min, "Seed numbers start at 1.")
      .max(SEED_NUMBER.max, `Seed numbers go up to ${SEED_NUMBER.max}.`)
      .nullable(),
  }),
  z.object({
    action: z.literal("previewDraw"),
    poolCount: z.number("Enter the number of pools.").int("Enter a whole number of pools.").min(1, "Choose at least one pool.").max(200).optional(),
    poolSize: z.number("Enter the pool size.").int("Enter a whole number.").min(2, "A pool needs at least two people.").max(200).optional(),
    drawNumber: drawNumber.optional(),
  }),
  z.object({ action: z.literal("acceptDraw"), poolCount: z.number().int().min(1).max(200), drawNumber, expect: z.array(people).max(200).optional() }),
  z.object({ action: z.literal("discardPools") }),
  z.object({ action: z.literal("movePerson"), personId: id, poolNumber }),
  z.object({ action: z.literal("setPoolRing"), poolNumber, ringNumber }),
  z.object({ action: z.literal("makePoolMatches") }),
  z.object({ action: z.literal("fillPool"), poolNumber }),
  z.object({ action: z.literal("drawLots") }),
  z.object({ action: z.literal("addTieBreaks"), suddenDeath: z.boolean().optional() }),
  z.object({ action: z.literal("redrawSeeding"), drawNumber: drawNumber.optional() }),
  z.object({
    action: z.literal("confirmAdvance"),
    ringNumber: ringNumber.optional(),
    // The rings the page showed for the bracket, which may be its suggestion.
    rings: z.array(ringNumber).max(MAX_RINGS).optional(),
    closingRing: ringNumber.optional(),
    expect: people,
  }),
  z.object({ action: z.literal("setBracketRings"), rings: z.array(ringNumber).min(1, "Choose at least one ring for the bracket.").max(MAX_RINGS), closingRing: ringNumber.optional() }),
  z.object({ action: z.literal("undoAdvance") }),
  z.object({ action: z.literal("setBracketRing"), ringNumber }),
  z.object({ action: z.literal("markFinal"), final: z.boolean() }),
  z.object({ action: z.literal("reopenMatch"), matchId: id }),
  z.object({
    action: z.literal("setCheckIn"),
    drawNeedsCheckIn: z.boolean().optional(),
    gearAtRing: z.enum(["none", "sticker", "full"]).optional(),
    gearChecklist: z.array(z.string().max(GEAR_LINE_MAX * 2)).max(GEAR_LINES_MAX * 2).optional(),
    matchMinutes: z
      .number("Enter the minutes per match.")
      .int("Enter a whole number of minutes.")
      .min(MATCH_MINUTES.min, `At least ${MATCH_MINUTES.min} minute per match.`)
      .max(MATCH_MINUTES.max, `At most ${MATCH_MINUTES.max} minutes per match.`)
      .optional(),
  }),
  z.object({
    action: z.literal("withdraw"),
    personId: id,
    reason: z.enum(["injury", "left", "disqualified", "other"], "Choose why they are withdrawing."),
    note: z.string().max(WITHDRAW_NOTE_MAX * 2).optional(),
    pools: z.enum(["forfeit", "setAside"]).optional(),
    bracket: z.enum(["remake", "forfeit"]).optional(),
  }),
  z.object({ action: z.literal("undoWithdraw"), personId: id }),
  z.object({
    action: z.literal("enterPeople"),
    personIds: z.array(id).max(ENTER_AT_ONCE).default([]),
    added: z.array(z.object({ name: z.string().trim().max(120, "A name is too long."), club: z.string().trim().max(120, "A club name is too long.").default("") })).max(ENTER_AT_ONCE).default([]),
  }),
  z.object({ action: z.literal("setRuleSet"), ruleSetId: id }),
  z.object({ action: z.literal("setRecording"), level: z.enum(["points", "priority", "detail"]) }),
  z.object({ action: z.literal("rename"), name: z.string("Enter a name for the division.").max(200, "That name is too long.") }),
]);

type Context = { params: Promise<{ id: string }> };

export const GET = route(async (request, context: Context) => {
  const organiser = await requireOrganiser(request);
  const { id: eventId } = await context.params;
  const view = await loadDivisionView(await getDb(), eventId, organiser.name);
  // A page that has the same picture gets a short "nothing new" answer.
  return jsonOrNotModified(request, view as unknown as Record<string, unknown>, view.serverNow);
});

export const POST = route(async (request, context: Context) => {
  assertSameOrigin(request);
  const organiser = await requireOrganiser(request);
  const { id: eventId } = await context.params;
  const input = await readJson(request, action);
  const db = await getDb();
  await refuseRehearsalChange(db, eventId);

  let message: string | null = null;
  let preview: DrawPreview | null = null;
  // "Pools, then a final pool" has a final pool where others have a bracket.
  const hasFinalPoolFormat = async (id: string) => hasFinalPool(formatOf((await db.event.findUnique({ where: { id }, select: { format: true } }))?.format ?? ""));
  switch (input.action) {
    case "setFormat":
      await setDivisionFormat(db, eventId, input);
      break;
    case "enterPeople": {
      const count = await enterPeople(db, eventId, input);
      message = count === 0 ? "Nobody new was entered: they are all in this division already." : `${count === 1 ? "1 person is" : `${count} people are`} now entered in this division.`;
      break;
    }
    case "rename":
      message = await renameDivision(db, eventId, input.name);
      break;
    case "setSeed":
      await setEntrySeed(db, eventId, input.personId, input.seed);
      break;
    case "previewDraw":
      if (input.poolCount === undefined && input.poolSize === undefined) throw new HttpError(400, "Enter the number of pools, or the size of pool you want.");
      preview = await previewDraw(db, eventId, input);
      break;
    case "acceptDraw":
      await acceptDraw(db, eventId, input);
      message = "The pools are saved. Until the first pool match starts you can still move a person or draw again.";
      // A draw made again after the pool matches were on the rings puts
      // them on again: kept clear of the club's classes the same way.
      if ((await db.match.count({ where: { eventId, stage: "pool" } })) > 0) {
        const classes = clearOfClassesText(await keepClearOfClasses(db, eventId));
        if (classes) message += ` ${classes}`;
      }
      break;
    case "discardPools":
      await discardPools(db, eventId);
      message = "The pools were discarded.";
      break;
    case "movePerson":
      await movePoolMember(db, eventId, input.personId, input.poolNumber);
      break;
    case "setPoolRing":
      await setPoolRing(db, eventId, input.poolNumber, input.ringNumber);
      break;
    case "makePoolMatches": {
      const { made, practiceRemoved } = await makePoolMatches(db, eventId);
      const classes = clearOfClassesText(await keepClearOfClasses(db, eventId));
      message = `${made === 1 ? "1 pool match is" : `${made} pool matches are`} now on the rings, at the end of each ring's list, in round order.${practiceRemoved > 0 ? ` This division's made-up practice matches were taken off the rings so they do not hold the pools up.` : ""}${classes ? ` ${classes}` : ""}`;
      break;
    }
    case "fillPool":
      message = await fillPoolWithMadeUpResults(db, eventId, input.poolNumber);
      break;
    case "drawLots":
      message = await drawLots(db, eventId);
      break;
    case "addTieBreaks":
      message = await addTieBreakMatches(db, eventId, { suddenDeath: input.suddenDeath });
      break;
    case "redrawSeeding":
      await redrawSeeding(db, eventId, input.drawNumber);
      break;
    case "confirmAdvance": {
      const practiceRemoved = await confirmAdvancement(db, eventId, input);
      const finalPool = await hasFinalPoolFormat(eventId);
      const practice = practiceRemoved > 0 ? ` This division's made-up practice matches were taken off the rings so they do not hold the ${finalPool ? "final pool" : "bracket"} up.` : "";
      message = finalPool
        ? `The final pool is drawn and its matches are on the ring. Its table decides the placings once every match has a result.${practice}`
        : `The bracket is made and its first matches are on the rings. Each winner moves on by themselves when the result is confirmed.${practice}`;
      break;
    }
    case "undoAdvance":
      await undoAdvancement(db, eventId);
      message = (await hasFinalPoolFormat(eventId)) ? "The final pool was taken back. Nobody has gone through." : "The bracket was taken back. Nobody has advanced.";
      break;
    case "setBracketRings": {
      const plan = await setBracketRings(db, eventId, input);
      const made = (await db.event.findUnique({ where: { id: eventId }, select: { advancedAt: true } }))?.advancedAt;
      message = (await hasFinalPoolFormat(eventId))
        ? `The final pool is fought on ring ${plan.closingRing}.${made ? " Matches already listed stay where they are." : ""}`
        : `${describeRingPlan(plan)}${made ? " Matches already listed stay where they are." : ""}`;
      break;
    }
    case "setBracketRing":
      await setBracketRing(db, eventId, input.ringNumber);
      message = `New bracket matches will go to ring ${input.ringNumber}. Matches already listed stay where they are.`;
      break;
    case "markFinal":
      await markDivisionFinal(db, eventId, input.final);
      message = input.final ? "This division is marked final." : "This division is no longer marked final. Its placings are provisional again.";
      break;
    case "reopenMatch":
      message = await reopenMatch(db, input.matchId);
      break;
    case "setCheckIn":
      await setDivisionCheckIn(db, eventId, input);
      break;
    case "withdraw":
      message = await withdrawFromDivision(db, eventId, input);
      break;
    case "undoWithdraw":
      message = await undoWithdrawal(db, eventId, input.personId);
      break;
    case "setRuleSet":
      await setDivisionRuleSet(db, eventId, input.ruleSetId);
      message = "The rule set is changed. Matches that have not started follow it. Matches already started or finished keep the rules they were fought under.";
      break;
    case "setRecording":
      await setDivisionRecording(db, eventId, input.level);
      break;
  }
  // The overview and the live page should see the change the next time
  // they ask.
  forgetPublicBody();
  return ok({ message, preview, view: await loadDivisionView(db, eventId, organiser.name) });
});
