// Putting a backup back from the desk. PUT sends the backup file itself (the
// raw bytes, written to the data folder as they arrive) and answers what is
// in it, changing nothing. POST then puts it in place ("restore", with the
// current event's code) or throws it away ("cancel"). Both need the
// organiser sign-in, as the backup download does. See
// src/lib/server/restore.ts.
import { z } from "zod";
import { requireOrganiser } from "@/lib/server/auth";
import { HttpError, assertSameOrigin, ok, readJson, route } from "@/lib/server/http";
import { RESTORE_MAX_BYTES, TOO_LARGE, cancelUpload, checkUpload, receiveUpload, restoreUpload } from "@/lib/server/restore";

const upload = z.string().max(64);

const body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("restore"), upload, eventCode: z.string().max(40), fileName: z.string().max(300).default("") }),
  z.object({ action: z.literal("cancel"), upload }),
]);

// The file's name, sent beside it so the page can say when the backup was
// made.
function fileNameOf(request: Request): string {
  const raw = request.headers.get("x-file-name") ?? "";
  try {
    return decodeURIComponent(raw).slice(0, 300);
  } catch {
    return "";
  }
}

export const PUT = route(async (request) => {
  assertSameOrigin(request);
  const organiser = await requireOrganiser(request);
  const declared = Number(request.headers.get("content-length") ?? "");
  if (Number.isFinite(declared) && declared > RESTORE_MAX_BYTES) {
    throw new HttpError(413, TOO_LARGE);
  }
  const id = await receiveUpload(request.body);
  return ok(await checkUpload(id, { fileName: fileNameOf(request), staffId: organiser.id }));
});

export const POST = route(async (request) => {
  assertSameOrigin(request);
  const organiser = await requireOrganiser(request);
  const input = await readJson(request, body);
  if (input.action === "cancel") {
    cancelUpload(input.upload);
    return ok({ cancelled: true });
  }
  return ok(await restoreUpload(input.upload, { eventCode: input.eventCode, fileName: input.fileName, staffId: organiser.id }));
});
