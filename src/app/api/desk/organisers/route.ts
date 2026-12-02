// The desk's Organisers tab: who may use the desk (GET), and adding one,
// removing one and changing your own password (POST). Every action needs the
// organiser sign-in. See src/lib/server/organisers.ts.
import { z } from "zod";
import { organiserCookie, requireOrganiser } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";
import { HttpError, assertSameOrigin, ok, readJson, route } from "@/lib/server/http";
import { addOrganiser, changeOwnPassword, listOrganisers, removeOrganiser } from "@/lib/server/organisers";
import { clearFailures, isBlocked, recordFailure } from "@/lib/server/ratelimit";
import { NAME_MAX, PASSWORD_MAX } from "@/lib/organisers";

const body = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("add"),
    name: z.string("Choose a sign-in name.").max(NAME_MAX, "The sign-in name is too long."),
    password: z.string("Choose a starting password.").max(PASSWORD_MAX, "The password is too long."),
  }),
  z.object({ action: z.literal("remove"), staffId: z.string().min(1).max(64) }),
  z.object({
    action: z.literal("password"),
    current: z.string("Type your current password.").min(1, "Type your current password.").max(PASSWORD_MAX),
    password: z.string("Choose a new password.").max(PASSWORD_MAX, "The password is too long."),
  }),
]);

export const GET = route(async (request) => {
  const me = await requireOrganiser(request);
  return ok({ me: me.id, organisers: await listOrganisers(await getDb()) });
});

export const POST = route(async (request) => {
  assertSameOrigin(request);
  const me = await requireOrganiser(request);
  const input = await readJson(request, body);
  const db = await getDb();
  const headers: Record<string, string> = {};
  if (input.action === "add") {
    await addOrganiser(db, input);
  } else if (input.action === "remove") {
    await removeOrganiser(db, me.id, input.staffId);
  } else {
    const key = `password:${me.id}`;
    if (isBlocked(key)) throw new HttpError(429, "Too many wrong tries. Wait a minute, then try again.");
    let epoch: number;
    try {
      epoch = await changeOwnPassword(db, me.id, input);
    } catch (error) {
      if (error instanceof HttpError && error.message.startsWith("The current password")) recordFailure(key);
      throw error;
    }
    clearFailures(key);
    // Every other computer is signed out; this one gets a fresh cookie.
    headers["Set-Cookie"] = organiserCookie(me.id, epoch);
  }
  return ok({ me: me.id, organisers: await listOrganisers(db) }, { headers });
});
