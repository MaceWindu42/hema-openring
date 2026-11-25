"use client";

// Tells the page which time zone to show clock times in (see
// setShownTimeZone in src/lib/event-days.ts). It sits above the desk's
// pages, so it runs before them both on the server and in the browser:
// both draw "10:42" in the event's zone, the first drawing and the
// browser's agree, and React has nothing to correct.
import type { ReactNode } from "react";
import { setShownTimeZone } from "@/lib/event-days";

export function EventTimeZone({ zone, children }: { zone: string; children: ReactNode }) {
  setShownTimeZone(zone);
  return children;
}
