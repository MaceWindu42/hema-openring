"use client";

// One ring as a small tile, the same on Today and on Rings and screens: its
// screen, the state of the match on now (medical hold, sudden death), the
// match on now or next, and how many are waiting. Works for one ring or
// twenty.
import type { ReactNode } from "react";
import { ringWaitLine } from "@/lib/desk-lists";
import { MATCH_STATE_TONE, MATCH_STATE_WORDS } from "@/lib/match-state-tone";
import { clockTime } from "@/lib/queue";
import type { DeskData } from "@/lib/server/desk";
import { Badge, type Tone } from "../ui/parts";

type DeskRing = DeskData["rings"][number];

// What the ring's screen is doing, in one wording everywhere.
export function screenBadge(status: DeskRing["status"]): { tone: Tone; text: string } {
  if (status.screens === 0) return { tone: "neutral", text: "No screen" };
  if (status.connectedScreens === 0) return { tone: "warn", text: "Not connected" };
  return { tone: "good", text: status.connectedScreens === 1 ? "Connected" : `${status.connectedScreens} connected` };
}

// "actions" (Scorekeeper, Scoreboard) turns the tile into a box with its own
// buttons; without them the whole tile is one link to the ring's matches,
// unless "linked" is false (a check-in helper cannot open Matches).
export function RingTile({ ring, multiDay, actions, linked = true }: { ring: DeskRing; multiDay: boolean; actions?: ReactNode; linked?: boolean }) {
  const status = ring.status;
  const screen = screenBadge(status);
  const href = `/desk/matches?ring=${ring.number}`;
  const state = status.onNow && status.state ? status.state : null;
  const later = status.onNow || status.next ? status.waiting - (status.onNow ? 0 : 1) : 0;
  const body = (
    <>
      <span className="flex flex-wrap items-center justify-between gap-2">
        {actions ? (
          <a className="inline-flex min-h-12 items-center text-lg font-bold hover:underline" href={href}>
            Ring {ring.number}
          </a>
        ) : (
          <span className="text-lg font-bold">Ring {ring.number}</span>
        )}
        <Badge tone={screen.tone}>{screen.text}</Badge>
      </span>
      {state && (
        <span className="flex" data-ring-state={state}>
          <Badge tone={MATCH_STATE_TONE[state]} icon={state === "medicalHold" ? "medical" : undefined}>
            {MATCH_STATE_WORDS[state]}
          </Badge>
        </span>
      )}
      <span className="block break-words text-base">
        {status.onNow ? (
          <>
            <span className="font-semibold text-soft">On now: </span>
            {status.onNow}
          </>
        ) : status.next ? (
          <>
            <span className="font-semibold text-soft">Next: </span>
            {status.next}
          </>
        ) : status.waiting > 0 ? (
          <span className="text-warn" data-ring-waiting>{ringWaitLine(ring.matches, clockTime)}</span>
        ) : (
          <span className="text-soft">Nothing waiting</span>
        )}
      </span>
      {status.rehearsal && (
        <span className="flex" data-ring-rehearsal={status.rehearsal}>
          <Badge tone={status.rehearsal === "finished" ? "good" : status.rehearsal === "on now" ? "accent" : "info"}>
            {status.rehearsal === "finished" ? "Rehearsal done" : status.rehearsal === "on now" ? "Rehearsal on now" : "Rehearsal waiting"}
          </Badge>
        </span>
      )}
      {(later > 0 || (multiDay && !ring.inUseToday)) && (
        <span className="text-sm text-soft">
          {later > 0 ? `${later} more waiting` : ""}
          {later > 0 && multiDay && !ring.inUseToday ? ". " : ""}
          {multiDay && !ring.inUseToday ? "Not in use today" : ""}
        </span>
      )}
      {actions && <span className="mt-auto grid grid-cols-2 gap-2">{actions}</span>}
    </>
  );
  return (
    <li id={actions ? `ring-${ring.number}` : undefined} data-ring-status={ring.number} className={actions ? "flex flex-col gap-2 rounded-xl border border-line p-3" : ""}>
      {actions ? (
        body
      ) : linked ? (
        <a href={href} className="flex h-full min-h-12 flex-col gap-2 rounded-xl border border-line p-3 hover:border-soft">
          {body}
        </a>
      ) : (
        <div className="flex h-full min-h-12 flex-col gap-2 rounded-xl border border-line p-3">{body}</div>
      )}
    </li>
  );
}

export function RingGrid({ data, actions, linked = true }: { data: DeskData; actions?: (ring: DeskRing) => ReactNode; linked?: boolean }) {
  const multiDay = data.days.list.length > 1;
  return (
    <ul className={`grid grid-cols-1 gap-2 sm:grid-cols-2 ${actions ? "xl:grid-cols-3 2xl:grid-cols-4" : "2xl:grid-cols-3"}`} data-ring-grid>
      {data.rings.map((ring) => (
        <RingTile key={ring.number} ring={ring} multiDay={multiDay} actions={actions?.(ring)} linked={linked} />
      ))}
    </ul>
  );
}
