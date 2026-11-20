// Organiser sign-out.
import { ORGANISER_COOKIE, clearCookie } from "@/lib/server/auth";
import { assertSameOrigin, ok, route } from "@/lib/server/http";

export const POST = route(async (request) => {
  assertSameOrigin(request);
  return ok({ ok: true }, { headers: { "Set-Cookie": clearCookie(ORGANISER_COOKIE) } });
});
