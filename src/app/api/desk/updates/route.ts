// The desk's Updates tab: how things stand (GET), and the organiser's
// requests to the server's updater (POST): look for a newer version,
// install it, look on USB sticks, install one of the files found there,
// and go back. Both need the organiser sign-in. Only these actions, and
// for a USB file only the number of one the server found, ever reach the
// server. See src/lib/server/updates.ts.
import { z } from "zod";
import { requireOrganiser } from "@/lib/server/auth";
import { assertSameOrigin, ok, readJson, route } from "@/lib/server/http";
import { readUpdatesView, requestUpdate } from "@/lib/server/updates";

const body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("check") }),
  z.object({ action: z.literal("install") }),
  z.object({ action: z.literal("usb-list") }),
  z.object({ action: z.literal("usb-install"), file: z.number().int().min(1).max(99) }),
  z.object({ action: z.literal("back") }),
]);

export const GET = route(async (request) => {
  await requireOrganiser(request);
  return ok({ updates: readUpdatesView() });
});

export const POST = route(async (request) => {
  assertSameOrigin(request);
  await requireOrganiser(request);
  const input = await readJson(request, body);
  const id = requestUpdate(input.action, input.action === "usb-install" ? input.file : undefined);
  return ok({ id, updates: readUpdatesView() });
});
