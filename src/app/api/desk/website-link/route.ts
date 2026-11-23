// The website link on the desk: how it stands (GET) and the organiser's
// actions (POST): saving the settings, testing the link, sending now, and
// fetching entrants with a preview before saving them. Both need the
// organiser sign-in. The access code is taken in, never given back.
import { z } from "zod";
import { requireOrganiser } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";
import { HttpError, assertSameOrigin, ok, readJson, route } from "@/lib/server/http";
import { forgetPublicBody } from "@/lib/server/public-state";
import { previewEntrants, saveEntrants, testLink, type EntrantsPreview } from "@/lib/server/website-link/entrants";
import { exclusive, redact, sendRound, wakeWebsiteLink } from "@/lib/server/website-link/sender";
import { loadLink, loadLinkStatus, saveLinkSettings } from "@/lib/server/website-link/settings";

const choices = z
  .object({
    divisions: z.record(z.string().max(100), z.string().max(120)).default({}),
    include: z.array(z.string().max(220)).max(2_000).default([]),
  })
  .default({ divisions: {}, include: [] });

const action = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("saveSettings"),
    baseUrl: z.string().max(400, "That address is too long.").optional(),
    accessCode: z.string().max(400, "That access code is too long. Copy it again from the website.").optional(),
    enabled: z.boolean().optional(),
    sendSeconds: z.number("Enter a number of seconds.").int("Enter a whole number of seconds.").optional(),
  }),
  z.object({ action: z.literal("test") }),
  z.object({ action: z.literal("sendNow") }),
  z.object({ action: z.literal("previewEntrants"), again: z.boolean().default(true), choices }),
  z.object({ action: z.literal("saveEntrants"), fingerprint: z.string().min(1).max(100), choices }),
]);

export const GET = route(async (request) => {
  await requireOrganiser(request);
  return ok({ status: await loadLinkStatus(await getDb()) });
});

export const POST = route(async (request) => {
  assertSameOrigin(request);
  await requireOrganiser(request);
  const input = await readJson(request, action);
  const db = await getDb();
  let message: string | null = null;
  let tone: "good" | "warn" = "good";
  let preview: EntrantsPreview | null = null;
  try {
    switch (input.action) {
      case "saveSettings":
        message = await saveLinkSettings(db, input);
        wakeWebsiteLink();
        break;
      case "test": {
        const result = await testLink(db);
        message = result.message;
        tone = result.ok ? "good" : "warn";
        break;
      }
      case "sendNow": {
        const report = await exclusive(() => sendRound(db, { force: true }));
        if (!report.ran) {
          message = "The link is off, or not set up yet. Nothing was sent.";
          tone = "warn";
        } else if (report.error) {
          message = report.error;
          tone = "warn";
        } else {
          const taken = report.accepted;
          message =
            taken > 0 ? `Sent. The website took ${taken === 1 ? "1 change" : `${taken} changes`}.` : report.rejected > 0 ? "Sent, but the website refused some of it. See below." : "Nothing new to send: the website has everything.";
          if (report.waiting > 0) message += ` ${report.waiting} more will follow by themselves.`;
        }
        break;
      }
      case "previewEntrants":
        preview = await previewEntrants(db, { again: input.again, choices: input.choices });
        break;
      case "saveEntrants":
        message = await saveEntrants(db, { fingerprint: input.fingerprint, choices: input.choices });
        forgetPublicBody();
        wakeWebsiteLink();
        break;
    }
  } catch (problem) {
    if (problem instanceof HttpError || problem instanceof z.ZodError) throw problem;
    // Anything else is written to the log with the access code taken out,
    // whichever code it might be.
    const saved = await loadLink(db).catch(() => null);
    let text = problem instanceof Error ? `${problem.name}: ${problem.message}` : String(problem);
    text = redact(redact(text, saved?.accessCode), input.action === "saveSettings" ? input.accessCode?.trim() : null);
    console.error("[website link] a desk action failed:", text);
    throw new HttpError(500, "Something went wrong on the server. Try again.");
  }
  return ok({ message, tone, preview, status: await loadLinkStatus(db) });
});
