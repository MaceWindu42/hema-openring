// The ring station update's signed manifest. See
// src/lib/server/station-update.ts.
import { manifestResponse } from "@/lib/server/station-update";

export const dynamic = "force-dynamic";

export function GET(request: Request): Promise<Response> {
  return manifestResponse(request);
}
