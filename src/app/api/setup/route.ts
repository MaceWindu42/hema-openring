// First-run setup: names the event, creates the organiser sign-in and sets
// the event code. Works once. After that the organiser signs in instead,
// except that sending the same setup again (when the page gave up waiting
// on a slow computer, but the first try worked) opens the desk.
import { z } from "zod";
import { getTournament, organiserCookie } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";
import { loadDemo } from "@/lib/server/demo";
import { earlierSetup, setUpTournament } from "@/lib/server/desk";
import { HttpError, assertSameOrigin, clientAddress, ok, readJson, route } from "@/lib/server/http";
import { clearFailures, isBlocked, recordFailure } from "@/lib/server/ratelimit";
import { MAX_DAYS } from "@/lib/event-days";
import { NAME_MAX, PASSWORD_MAX, PASSWORD_MIN } from "@/lib/organisers";

const schema = z.object({
  eventName: z
    .string("Give the event a name.")
    .trim()
    .min(1, "Give the event a name.")
    .max(120, "The event name is too long."),
  organiserName: z
    .string("Choose a sign-in name.")
    .trim()
    .min(1, "Choose a sign-in name.")
    .max(NAME_MAX, "The sign-in name is too long."),
  password: z
    .string("Choose a password.")
    .min(PASSWORD_MIN, `The password needs at least ${PASSWORD_MIN} characters.`)
    .max(PASSWORD_MAX, "The password is too long."),
  eventCode: z.string("Choose an event code.").trim().min(1, "Choose an event code.").max(40),
  loadDemo: z.boolean().optional(),
  firstDay: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose the date of the first day.").optional(),
  dayCount: z.number("Choose how many days.").int("Choose how many days.").min(1, "An event has at least 1 day.").max(MAX_DAYS, `An event can have at most ${MAX_DAYS} days.`).optional(),
  // The setup browser's time zone. One the server does not know is ignored.
  timeZone: z.string().max(64).optional(),
});

export const POST = route(async (request) => {
  assertSameOrigin(request);
  const input = await readJson(request, schema);
  const db = await getDb();
  // On a server already set up this checks a password, so it counts as a try
  // at signing in, together with those on the sign-in page.
  const key = `sign-in:${clientAddress(request)}`;
  if (await getTournament(db)) {
    if (isBlocked(key)) throw new HttpError(429, "Too many wrong tries. Wait a minute, then try again.");
    recordFailure(key);
  }
  const earlier = await earlierSetup(db, input);
  if (earlier) clearFailures(key);
  if (earlier) return ok({ ok: true, alreadySetUp: true }, { headers: { "Set-Cookie": organiserCookie(earlier) } });
  const { staffId } = await setUpTournament(db, input);
  if (input.loadDemo) await loadDemo(db);
  return ok({ ok: true }, { headers: { "Set-Cookie": organiserCookie(staffId) } });
});
