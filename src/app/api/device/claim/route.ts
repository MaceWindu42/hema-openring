// A screen says which ring it is, or that it is the overview screen.
import { z } from "zod";
import { deviceFromRequest } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";
import { claimRole } from "@/lib/server/devices";
import { HttpError, assertSameOrigin, ok, readJson, route } from "@/lib/server/http";

const schema = z.object({
  role: z.enum(["ring", "overview", "none"]),
  ringNumber: z.number().int().min(1).max(999).optional(),
});

export const POST = route(async (request) => {
  assertSameOrigin(request);
  const input = await readJson(request, schema);
  const device = await deviceFromRequest(request);
  if (!device) throw new HttpError(401, "This screen needs the event code first.");
  const db = await getDb();
  const updated = await claimRole(db, device, input);
  return ok({ role: updated.role, ringNumber: updated.ringNumber });
});
