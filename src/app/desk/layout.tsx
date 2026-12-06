import type { ReactNode } from "react";
import { EventClock } from "@/components/EventClock";
import { getTournament } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";
import { eventZone } from "@/lib/event-days";

export const dynamic = "force-dynamic";

// Every desk page shows clock times in the event's time zone (see
// eventZone) and on the event's clock (12-hour or 24-hour), worked out here
// once for the server's drawing and the browser's alike.
export default async function DeskLayout({ children }: { children: ReactNode }) {
  const tournament = await getTournament(await getDb());
  return (
    <EventClock zone={eventZone(tournament?.timeZone)} hour24={tournament?.hour24 ?? false}>
      {children}
    </EventClock>
  );
}
