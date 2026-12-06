"use client";

// Tells the page how to write clock times: in the event's time zone, and on
// the 12-hour or the 24-hour clock (see setShownTimeZone and setShownHour24
// in src/lib/event-days.ts). It sits above the desk's pages, so it runs
// before them both on the server and in the browser: both draw "3:01 pm"
// in the event's zone, the first drawing and the browser's agree, and React
// has nothing to correct.
import type { ReactNode } from "react";
import { setShownHour24, setShownTimeZone } from "@/lib/event-days";

export function EventClock({ zone, hour24, children }: { zone: string; hour24: boolean; children: ReactNode }) {
  setShownTimeZone(zone);
  setShownHour24(hour24);
  return children;
}
