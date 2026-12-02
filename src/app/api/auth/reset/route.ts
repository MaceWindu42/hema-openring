// Resetting a forgotten organiser password with a one-time code made at the
// server itself. A right code signs this browser in as that organiser and
// signs them out everywhere else. See src/lib/server/reset-code.ts.
import { z } from "zod";
import { organiserCookie } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";
import { assertSameOrigin, clientAddress, ok, readJson, route } from "@/lib/server/http";
import { resetWithCode } from "@/lib/server/reset-code";
import { NAME_MAX, PASSWORD_MAX } from "@/lib/organisers";

const schema = z.object({
  code: z.string("Type the reset code.").trim().min(1, "Type the reset code.").max(40, "That reset code is not right."),
  name: z.string("Type the sign-in name.").trim().min(1, "Type the sign-in name of the organiser to reset.").max(NAME_MAX),
  password: z.string("Choose a new password.").max(PASSWORD_MAX, "The password is too long."),
});

export const POST = route(async (request) => {
  assertSameOrigin(request);
  const input = await readJson(request, schema);
  const { staffId, epoch } = await resetWithCode(await getDb(), input, clientAddress(request));
  return ok({ ok: true }, { headers: { "Set-Cookie": organiserCookie(staffId, epoch) } });
});
