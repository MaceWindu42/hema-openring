// A screen in the hall, from the desk's Rings and screens page: "Show its
// name" makes an overview screen show its name, large, for a few seconds,
// so it can be told apart from the others. Needs the organiser sign-in.
import { z } from "zod";
import { requireOrganiser } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";
import { assertSameOrigin, ok, readJson, route } from "@/lib/server/http";
import { showScreenName } from "@/lib/server/show-name";

const action = z.object({ action: z.literal("showName"), deviceId: z.string().min(1).max(64) });

export const POST = route(async (request) => {
  assertSameOrigin(request);
  await requireOrganiser(request);
  const input = await readJson(request, action);
  return ok({ message: await showScreenName(await getDb(), input.deviceId) });
});
