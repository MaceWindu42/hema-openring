// The ring station update's files. See src/lib/server/station-update.ts.
import { fileResponse } from "@/lib/server/station-update";

export const dynamic = "force-dynamic";

export function GET(): Response {
  return fileResponse("kiosk.tar.gz");
}
