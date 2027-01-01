// The organiser's desk: one address to read everything the desk page shows
// (GET) and one to make a change (POST). Making a change needs the organiser
// sign-in. Reading it is allowed to a check-in helper too, for Today
// read-only, without the event code (see desk-access.ts).
import { z } from "zod";
import { requireDeskUser, requireOrganiser } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";
import { loadDeskDataFor } from "@/lib/server/desk-access";
import { addMadeUpFighters, clearDemo, loadDemo, loadTwoDayDemo, MADE_UP_FIGHTERS } from "@/lib/server/demo";
import { DAY_LABEL_MAX, addDay, removeDay, setCurrentDay, setDivisionDay, setGearEachDay, updateDay } from "@/lib/server/days";
import { EXPECTED_MAX, saveDivisionSchedule } from "@/lib/server/schedule";
import {
  MAX_RINGS,
  addDivision,
  createDivision,
  addMatch,
  changeGuideStep,
  PAGE_SECONDS,
  SCORECARD_SECONDS,
  importRuleSet,
  loadDeskData,
  moveMatch,
  putMatchOnNow,
  REST_SECONDS,
  removeDevice,
  renameDevice,
  setOverviewView,
  removeDivision,
  removeMatch,
  removeRuleSet,
  reopenMatch,
  saveRuleSet,
  setDivisionRecording,
  setDivisionRuleSet,
  shiftMatch,
  updateSettings,
} from "@/lib/server/desk";
import { HttpError, assertSameOrigin, ok, route } from "@/lib/server/http";
import { jsonOrNotModified } from "@/lib/server/etag";
import { LOGO_MAX_BYTES } from "@/lib/server/logo-file";
import { applyLook, deleteLook, importLook, removeLogo, renameLook, saveLook, setCorners, setLogo, type LookTarget } from "@/lib/server/looks";
import { ENTER_AT_ONCE, addPerson, applyImport, describeImport, previewImport, removePerson, updatePerson } from "@/lib/server/people";
import { forgetPublicBody } from "@/lib/server/public-state";
import { makeRehearsal, refuseRehearsalChange, removeRehearsal } from "@/lib/server/rehearsal";
import { noteUsage } from "@/lib/server/usage-counts";
import type { ImportPlan } from "@/lib/contestants";
import { overviewViewSchema } from "@/lib/overview-view";
import { POOL_SIZE } from "@/lib/tournament/pools";

const id = z.string().min(1).max(64);
const name = (what: string, max: number) =>
  z.string(`Enter ${what}.`).trim().min(1, `Enter ${what}.`).max(max, `That is too long for ${what}.`);

// Where a look goes: a division, or the event when there is no division id.
const divisionId = id.nullable().optional();
const targetOf = (value: string | null | undefined): LookTarget => (value ? { kind: "division", eventId: value } : { kind: "event" });
const corner = z.object({ name: z.string().max(200), colour: z.string().max(40) });

const action = z.discriminatedUnion("action", [
  z.object({ action: z.literal("setCorners"), divisionId, corners: z.object({ red: corner, blue: corner }).nullable() }),
  z.object({
    action: z.literal("uploadLogo"),
    divisionId,
    fileName: z.string().max(300).default(""),
    // The picture's bytes, as base64.
    data: z.string("Choose a picture first.").min(1, "That file is empty.").max(Math.ceil((LOGO_MAX_BYTES * 4) / 3) + 1024, "That picture is larger than 1 MB. Save it smaller and try again."),
  }),
  z.object({ action: z.literal("removeLogo"), divisionId }),
  z.object({ action: z.literal("saveLook"), divisionId, name: z.string().max(200) }),
  z.object({ action: z.literal("applyLook"), divisionId, lookId: id }),
  z.object({ action: z.literal("renameLook"), lookId: id, name: z.string().max(200) }),
  z.object({ action: z.literal("deleteLook"), lookId: id }),
  z.object({
    action: z.literal("importLook"),
    file: z.string("Choose a file to import.").min(1, "The file is empty.").max(1_450_000, "That file is too large for a look."),
  }),
  z.object({
    action: z.literal("updateSettings"),
    name: name("the event name", 120).optional(),
    eventCode: z.string().trim().max(40).optional(),
    ringCount: z
      .number("Enter the number of rings.")
      .int("Enter a whole number of rings.")
      .min(1, "There must be at least one ring.")
      .max(MAX_RINGS, `This version handles up to ${MAX_RINGS} rings.`)
      .optional(),
    overviewPageSeconds: z
      .number("Enter a number of seconds.")
      .int("Enter a whole number of seconds.")
      .min(PAGE_SECONDS.min, `Each overview page needs at least ${PAGE_SECONDS.min} seconds.`)
      .max(PAGE_SECONDS.max, `Each overview page can stay up for at most ${PAGE_SECONDS.max} seconds.`)
      .optional(),
    scorecardSeconds: z
      .number("Enter a number of seconds.")
      .int("Enter a whole number of seconds.")
      .min(SCORECARD_SECONDS.min, "Enter 0 for no scorecards.")
      .max(SCORECARD_SECONDS.max, `A scorecard can stay up for at most ${SCORECARD_SECONDS.max} seconds.`)
      .optional(),
    restSeconds: z
      .number("Enter the rest time.")
      .int("Enter a whole number.")
      .min(REST_SECONDS.min, "Enter 0 for no rest time.")
      .max(REST_SECONDS.max, `Rest can be at most ${REST_SECONDS.max / 60} minutes.`)
      .optional(),
    timeZone: z.string("Choose a time zone.").trim().min(1, "Choose a time zone.").max(64, "Choose a time zone from the list.").optional(),
    hour24: z.boolean().optional(),
  }),
  z.object({
    action: z.literal("addDivision"),
    name: name("a division name", 80),
    ruleSetId: id,
    format: z.string().max(40).optional(),
    bronzeMatch: z.boolean().optional(),
    advanceMode: z.enum(["overall", "perPool"]).optional(),
    advanceCount: z.number("Enter how many advance.").int("Enter a whole number.").min(1, "At least 1 must advance.").max(128, "At most 128 can advance.").optional(),
    dayId: id.nullish(),
  }),
  z.object({
    action: z.literal("createDivision"),
    name: name("a division name", 80),
    dayId: id.nullable().default(null),
    ruleSetId: id,
    recordingLevel: z.enum(["points", "priority", "detail"]).nullable().default(null),
    format: z.enum(["poolsOnly", "poolsThenElimination", "eliminationOnly", "roundRobin", "poolsThenFinalPool"], "Choose one of the formats listed."),
    bracketType: z.enum(["single", "double"], "Choose single or double elimination."),
    bronzeMatch: z.boolean(),
    bracketReset: z.boolean(),
    advanceMode: z.enum(["overall", "perPool"]),
    advanceCount: z.number("Enter how many go through.").int("Enter a whole number.").min(1, "At least 1 must go through.").max(128, "At most 128 can go through."),
    poolSize: z.number("Enter about how many people in each pool.").int("Enter a whole number.").min(POOL_SIZE.min, `At least ${POOL_SIZE.min} in a pool.`).max(POOL_SIZE.max, `At most ${POOL_SIZE.max} in a pool.`),
    gear: z.enum(["table", "sticker", "full", "none"], "Choose how gear is checked."),
    people: z
      .object({
        personIds: z.array(id).max(ENTER_AT_ONCE).default([]),
        added: z.array(z.object({ name: z.string().trim().max(120, "A name is too long."), club: z.string().trim().max(120, "A club name is too long.").default("") })).max(ENTER_AT_ONCE).default([]),
      })
      .optional(),
  }),
  z.object({ action: z.literal("addDay"), date: z.string().max(20).optional(), label: z.string().max(DAY_LABEL_MAX * 2).optional() }),
  z.object({
    action: z.literal("updateDay"),
    dayId: id,
    date: z.string().max(20).optional(),
    label: z.string().max(DAY_LABEL_MAX * 2, `Keep the day's name to ${DAY_LABEL_MAX} letters or fewer.`).optional(),
    rings: z.array(z.number().int().min(1).max(MAX_RINGS)).max(MAX_RINGS).optional(),
    hallCloses: z.string().max(10).optional(),
  }),
  z.object({ action: z.literal("removeDay"), dayId: id }),
  z.object({ action: z.literal("setCurrentDay"), dayId: id }),
  z.object({ action: z.literal("setGearEachDay"), on: z.boolean() }),
  z.object({
    action: z.literal("setDivisionDay"),
    eventId: id,
    dayId: id.optional(),
    bracketDayId: id.nullable().optional(),
    startTime: z.string().max(10).optional(),
  }),
  z.object({
    action: z.literal("setDivisionSchedule"),
    eventId: id,
    dayId: id.optional(),
    bracketDayId: id.nullable().optional(),
    startTime: z.string().max(10).optional(),
    bracketStartTime: z.string().max(10).optional(),
    rings: z.array(z.number().int().min(1).max(MAX_RINGS)).max(MAX_RINGS).optional(),
    expected: z.number("Enter the number of people expected.").int("Enter a whole number of people.").min(1, "Expect at least 1 person, or leave it empty.").max(EXPECTED_MAX).nullable().optional(),
    matchMinutes: z.number("Enter the minutes a match.").int("Enter a whole number of minutes.").min(1).max(30).optional(),
  }),
  z.object({ action: z.literal("loadTwoDayDemo") }),
  z.object({ action: z.literal("setDivisionRuleSet"), eventId: id, ruleSetId: id }),
  z.object({ action: z.literal("setDivisionRecording"), eventId: id, level: z.enum(["points", "priority", "detail"]) }),
  z.object({ action: z.literal("removeDivision"), eventId: id }),
  z.object({
    action: z.literal("addFighter"),
    name: name("the person's name", 120),
    club: z.string().trim().max(120, "The club name is too long.").default(""),
    eventId: id.nullable().optional(),
  }),
  z.object({ action: z.literal("removeFighter"), fighterId: id }),
  z.object({
    action: z.literal("updateFighter"),
    fighterId: id,
    name: name("the person's name", 120),
    club: z.string().trim().max(120, "The club name is too long.").default(""),
    hemaRatingsId: z.string().trim().max(40, "The HEMA Ratings id is too long.").nullable().optional(),
    divisionIds: z.array(id).max(50),
  }),
  z.object({
    // "check" works out what the import would do and saves nothing.
    // "save" does it.
    action: z.enum(["checkImport", "saveImport"]),
    text: z
      .string("Choose a file, or paste the rows, first.")
      .min(1, "There is nothing to read. Choose a file, or paste the rows, first.")
      .max(1_000_000, "That is too much to import in one go. Split it into smaller files."),
    createEvents: z.array(z.string().trim().min(1).max(80)).max(30).default([]),
  }),
  z.object({
    action: z.literal("addMatch"),
    ringNumber: z.number().int().min(1).max(MAX_RINGS),
    eventId: z.string("Choose a division for the match.").min(1, "Choose a division for the match.").max(64),
    redFighterId: z.string("Choose the red fighter.").min(1, "Choose the red fighter.").max(64),
    blueFighterId: z.string("Choose the blue fighter.").min(1, "Choose the blue fighter.").max(64),
  }),
  z.object({ action: z.literal("removeMatch"), matchId: id }),
  z.object({ action: z.literal("moveMatch"), matchId: id, ringNumber: z.number().int().min(1).max(MAX_RINGS) }),
  z.object({ action: z.literal("shiftMatch"), matchId: id, direction: z.enum(["up", "down"]) }),
  z.object({ action: z.literal("reopenMatch"), matchId: id }),
  z.object({ action: z.literal("putMatchOnNow"), matchId: id }),
  z.object({
    action: z.literal("importRuleSet"),
    file: z.string("Choose a file to import.").min(1, "The file is empty.").max(200_000, "The file is too large."),
  }),
  z.object({ action: z.literal("removeRuleSet"), ruleSetId: id }),
  // The editor's rules. Checked whole in saveRuleSet.
  z.object({ action: z.literal("saveRuleSet"), sourceId: id, rules: z.record(z.string(), z.unknown(), "There are no rules to save.") }),
  z.object({ action: z.literal("removeDevice"), deviceId: id }),
  z.object({ action: z.literal("renameDevice"), deviceId: id, label: name("a name for the screen", 60) }),
  z.object({ action: z.literal("setOverviewView"), deviceId: id, view: overviewViewSchema }),
  z.object({ action: z.literal("loadDemo") }),
  z.object({ action: z.literal("clearDemo") }),
  // The guide's rehearsal division (see src/lib/server/rehearsal.ts).
  z.object({ action: z.literal("makeRehearsal") }),
  z.object({ action: z.literal("removeRehearsal") }),
  z.object({ action: z.literal("guide"), step: z.string().min(1).max(120), change: z.enum(["tick", "skip", "undo"]) }),
  z.object({
    action: z.literal("addMadeUpFighters"),
    count: z
      .number("Enter how many.")
      .int("Enter a whole number.")
      .min(MADE_UP_FIGHTERS.min, `Add at least ${MADE_UP_FIGHTERS.min}.`)
      .max(MADE_UP_FIGHTERS.max, `Add at most ${MADE_UP_FIGHTERS.max} at a time.`),
    divisionIds: z.array(id, "Choose at least one division.").min(1, "Choose at least one division.").max(50),
    ready: z.boolean().default(true),
  }),
]);

// Asked every few seconds by each open desk page: an unchanged picture is a
// short "nothing new" answer (see src/lib/server/etag.ts).
export const GET = route(async (request) => {
  const user = await requireDeskUser(request);
  const data = await loadDeskDataFor(await getDb(), user);
  return jsonOrNotModified(request, data as unknown as Record<string, unknown>, data.serverNow);
});

export const POST = route(async (request) => {
  assertSameOrigin(request);
  const organiser = await requireOrganiser(request);
  const text = await request.text();
  if (text.length > 1_500_000) throw new HttpError(413, "That is too much to send in one go.");
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new HttpError(400, "What was sent could not be read.");
  }
  const input = action.parse(json);
  const db = await getDb();
  if ("eventId" in input) await refuseRehearsalChange(db, input.eventId);

  // A short message for the desk to show, when there is something to say.
  let message: string | null = null;
  let plan: ImportPlan | null = null;
  // The id of a division the wizard just made, so the page can open it.
  let created: string | null = null;
  // The rule set the editor just saved, and who still uses the old one.
  let saved: Awaited<ReturnType<typeof saveRuleSet>> = null;
  switch (input.action) {
    case "setCorners":
      message = await setCorners(db, targetOf(input.divisionId), input.corners);
      break;
    case "uploadLogo":
      message = await setLogo(db, targetOf(input.divisionId), Buffer.from(input.data, "base64"), input.fileName);
      break;
    case "removeLogo":
      message = await removeLogo(db, targetOf(input.divisionId));
      break;
    case "saveLook":
      message = await saveLook(db, input.name, targetOf(input.divisionId));
      break;
    case "applyLook":
      message = await applyLook(db, input.lookId, targetOf(input.divisionId));
      break;
    case "renameLook":
      message = await renameLook(db, input.lookId, input.name);
      break;
    case "deleteLook":
      message = await deleteLook(db, input.lookId);
      break;
    case "importLook":
      message = await importLook(db, input.file);
      break;
    case "updateSettings":
      await updateSettings(db, input);
      break;
    case "addDivision":
      await addDivision(db, input);
      break;
    case "createDivision": {
      const made = await createDivision(db, input);
      noteUsage("wizardFinished");
      created = made.id;
      message = made.message;
      break;
    }
    case "addDay":
      message = await addDay(db, input);
      break;
    case "updateDay":
      message = await updateDay(db, input.dayId, input);
      break;
    case "removeDay":
      message = await removeDay(db, input.dayId);
      break;
    case "setCurrentDay":
      message = await setCurrentDay(db, input.dayId);
      break;
    case "setGearEachDay":
      message = await setGearEachDay(db, input.on);
      break;
    case "setDivisionDay":
      message = await setDivisionDay(db, input.eventId, input);
      break;
    case "setDivisionSchedule":
      message = await saveDivisionSchedule(db, input.eventId, input);
      break;
    case "loadTwoDayDemo":
      message = await loadTwoDayDemo(db);
      break;
    case "setDivisionRuleSet":
      await setDivisionRuleSet(db, input.eventId, input.ruleSetId);
      break;
    case "setDivisionRecording":
      await setDivisionRecording(db, input.eventId, input.level);
      break;
    case "removeDivision":
      await removeDivision(db, input.eventId);
      break;
    case "addFighter":
      await addPerson(db, input);
      break;
    case "removeFighter":
      await removePerson(db, input.fighterId);
      break;
    case "updateFighter":
      message = await updatePerson(db, { personId: input.fighterId, name: input.name, club: input.club, hemaRatingsId: input.hemaRatingsId, divisionIds: input.divisionIds });
      break;
    case "checkImport":
      plan = await previewImport(db, input.text, input.createEvents);
      break;
    case "saveImport":
      message = describeImport(await applyImport(db, input.text, input.createEvents));
      break;
    case "addMatch":
      await addMatch(db, input);
      break;
    case "removeMatch":
      await removeMatch(db, input.matchId);
      break;
    case "moveMatch":
      await moveMatch(db, input.matchId, input.ringNumber);
      message = `The match is now last in ring ${input.ringNumber}'s list. Use the up button there to bring it forward.`;
      break;
    case "shiftMatch":
      await shiftMatch(db, input.matchId, input.direction);
      break;
    case "reopenMatch":
      message = await reopenMatch(db, input.matchId);
      break;
    case "putMatchOnNow":
      message = await putMatchOnNow(db, input.matchId);
      break;
    case "importRuleSet": {
      const result = await importRuleSet(db, input.file);
      message = result.alreadyThere
        ? `"${result.name}" version ${result.version} was already here. Nothing changed.`
        : `"${result.name}" version ${result.version} was added. Choose it for a division to use it.`;
      break;
    }
    case "removeRuleSet":
      await removeRuleSet(db, input.ruleSetId);
      break;
    case "saveRuleSet":
      saved = await saveRuleSet(db, input.sourceId, input.rules);
      message = saved ? `"${saved.name}" version ${saved.version} is saved.` : "Nothing was changed, so nothing was saved.";
      break;
    case "removeDevice":
      await removeDevice(db, input.deviceId);
      break;
    case "renameDevice":
      message = await renameDevice(db, input.deviceId, input.label);
      break;
    case "setOverviewView":
      message = await setOverviewView(db, input.deviceId, input.view);
      break;
    case "loadDemo":
      await loadDemo(db);
      message = "The made-up tournament is loaded. Rings 1, 2 and 3 have matches waiting, and each division has a page where its pools and bracket are run.";
      break;
    case "guide":
      message = await changeGuideStep(db, input.step, input.change);
      break;
    case "addMadeUpFighters":
      message = await addMadeUpFighters(db, input);
      break;
    case "clearDemo":
      await clearDemo(db);
      message = "The made-up tournament has been cleared.";
      break;
    case "makeRehearsal":
      message = await makeRehearsal(db);
      break;
    case "removeRehearsal":
      message = await removeRehearsal(db);
      break;
  }
  // The overview and the live page should see the change the next time
  // they ask.
  forgetPublicBody();
  return ok({ message, plan, created, saved, data: await loadDeskData(db, organiser.name) });
});
