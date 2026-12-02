// On the server stick: asks the server's own screen to show a reset code.
// Nothing comes back but whether a code is already showing. See
// src/lib/server/reset-code.ts.
import { assertSameOrigin, ok, route } from "@/lib/server/http";
import { requestScreenCode } from "@/lib/server/reset-code";

export const POST = route(async (request) => {
  assertSameOrigin(request);
  return ok(requestScreenCode());
});
