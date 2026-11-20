// A screen enters the event code to be allowed to score.
import { z } from "zod";
import { deviceCookie } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";
import { deviceInfo, registerDevice } from "@/lib/server/devices";
import { HttpError, assertSameOrigin, clientAddress, ok, readJson, route } from "@/lib/server/http";
import { clearFailures, isBlocked, recordFailure } from "@/lib/server/ratelimit";

const schema = z.object({ code: z.string().max(40).optional() });

export const POST = route(async (request) => {
  assertSameOrigin(request);
  const key = `code:${clientAddress(request)}`;
  if (isBlocked(key)) throw new HttpError(429, "Too many wrong tries. Wait a minute, then try again.");
  const input = await readJson(request, schema);
  const db = await getDb();
  const outcome = await registerDevice(db, request, input.code);
  if (outcome === "wrong code") {
    recordFailure(key);
    throw new HttpError(401, "That is not the event code. Check it with the tournament desk.");
  }
  clearFailures(key);
  const headers = outcome.isNew ? { "Set-Cookie": deviceCookie(outcome.device.id) } : undefined;
  const info = await deviceInfo(db, request);
  // The cookie is only on its way to the browser, so fill the answer in by hand.
  return ok(
    {
      ...info,
      admitted: true,
      device: {
        id: outcome.device.id,
        label: outcome.device.label,
        role: outcome.device.role,
        ringNumber: outcome.device.ringNumber,
        ringNumbers: info.device?.ringNumbers ?? [],
      },
    },
    { headers },
  );
});
