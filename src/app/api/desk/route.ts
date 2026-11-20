// The organiser's desk: one address to read everything the desk page shows
// (GET) and one to make a change (POST). Both need the organiser sign-in.
import { z } from "zod";
import { requireOrganiser } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";
import { clearDemo, loadDemo } from "@/lib/server/demo";
import {
  MAX_RINGS,
  addDivision,
  addFighter,
  addMatch,
  importFighters,
  importRuleSet,
  loadDeskData,
  removeDevice,
  removeDivision,
  removeFighter,
  removeMatch,
  removeRuleSet,
  setDivisionRuleSet,
  updateSettings,
} from "@/lib/server/desk";
import { HttpError, assertSameOrigin, ok, route } from "@/lib/server/http";

const id = z.string().min(1).max(64);
const name = (what: string, max: number) =>
  z.string(`Enter ${what}.`).trim().min(1, `Enter ${what}.`).max(max, `That is too long for ${what}.`);

const action = z.discriminatedUnion("action", [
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
  }),
  z.object({ action: z.literal("addDivision"), name: name("a division name", 80), ruleSetId: id }),
  z.object({ action: z.literal("setDivisionRuleSet"), eventId: id, ruleSetId: id }),
  z.object({ action: z.literal("removeDivision"), eventId: id }),
  z.object({
    action: z.literal("addFighter"),
    name: name("the fighter's name", 120),
    club: z.string().trim().max(120, "The club name is too long.").default(""),
    eventId: id.nullable().optional(),
  }),
  z.object({ action: z.literal("removeFighter"), fighterId: id }),
  z.object({
    action: z.literal("importFighters"),
    csv: z.string("Choose a file to import.").min(1, "The file is empty.").max(1_000_000, "The file is too large."),
  }),
  z.object({
    action: z.literal("addMatch"),
    ringNumber: z.number().int().min(1).max(MAX_RINGS),
    eventId: z.string("Choose a division for the match.").min(1, "Choose a division for the match.").max(64),
    redFighterId: z.string("Choose the red fighter.").min(1, "Choose the red fighter.").max(64),
    blueFighterId: z.string("Choose the blue fighter.").min(1, "Choose the blue fighter.").max(64),
  }),
  z.object({ action: z.literal("removeMatch"), matchId: id }),
  z.object({
    action: z.literal("importRuleSet"),
    file: z.string("Choose a file to import.").min(1, "The file is empty.").max(200_000, "The file is too large."),
  }),
  z.object({ action: z.literal("removeRuleSet"), ruleSetId: id }),
  z.object({ action: z.literal("removeDevice"), deviceId: id }),
  z.object({ action: z.literal("loadDemo") }),
  z.object({ action: z.literal("clearDemo") }),
]);

export const GET = route(async (request) => {
  const organiser = await requireOrganiser(request);
  return ok(await loadDeskData(await getDb(), organiser.name));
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

  // A short message for the desk to show, when there is something to say.
  let message: string | null = null;
  switch (input.action) {
    case "updateSettings":
      await updateSettings(db, input);
      break;
    case "addDivision":
      await addDivision(db, input);
      break;
    case "setDivisionRuleSet":
      await setDivisionRuleSet(db, input.eventId, input.ruleSetId);
      break;
    case "removeDivision":
      await removeDivision(db, input.eventId);
      break;
    case "addFighter":
      await addFighter(db, input);
      break;
    case "removeFighter":
      await removeFighter(db, input.fighterId);
      break;
    case "importFighters": {
      const report = await importFighters(db, input.csv);
      const parts = [`${report.added} added`, `${report.alreadyThere} already on the list`];
      if (report.divisionsAdded.length) parts.push(`new divisions: ${report.divisionsAdded.join(", ")}`);
      message = `Import finished: ${parts.join(", ")}.`;
      if (report.problems.length) message += ` ${report.problems.slice(0, 8).join(" ")}`;
      break;
    }
    case "addMatch":
      await addMatch(db, input);
      break;
    case "removeMatch":
      await removeMatch(db, input.matchId);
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
    case "removeDevice":
      await removeDevice(db, input.deviceId);
      break;
    case "loadDemo":
      await loadDemo(db);
      message = "The made-up tournament is loaded. Ring 1 has matches waiting.";
      break;
    case "clearDemo":
      await clearDemo(db);
      message = "The made-up tournament has been cleared.";
      break;
  }
  return ok({ message, data: await loadDeskData(db, organiser.name) });
});
