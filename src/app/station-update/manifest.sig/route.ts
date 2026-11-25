// The ring station update manifest's signature. See
// src/lib/server/station-update.ts.
import { fileResponse } from "@/lib/server/station-update";

export const dynamic = "force-dynamic";

export function GET(): Response {
  return fileResponse("manifest.sig");
}
