import type { ReactNode } from "react";
import { EventTimeZone } from "@/components/EventTimeZone";
import { getTournament } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";
import { eventZone } from "@/lib/event-days";

export const dynamic = "force-dynamic";

// Every desk page shows clock times in the event's time zone (see
// eventZone), worked out here once for the server's drawing and the
// browser's alike.
export default async function DeskLayout({ children }: { children: ReactNode }) {
  const tournament = await getTournament(await getDb());
  return <EventTimeZone zone={eventZone(tournament?.timeZone)}>{children}</EventTimeZone>;
}
