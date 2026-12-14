"use client";

// The event's time zone, under Settings, Event. Clock times on every screen and
// which day is running are worked out in it, so a server that keeps another
// time (a Docker container on UTC, say) still agrees with the hall. A new
// event takes the zone of the browser it was set up on.
//
// The zone is chosen from a list of every zone the browser knows, with
// this computer's own zone first, so nobody has to type "America/Chicago"
// right. The list is made in the browser only: the server's own zone (often
// UTC) must not end up first.
import { useState, useSyncExternalStore } from "react";
import { isTimeZone, ownTimeZone, setShownTimeZone } from "@/lib/event-days";
import { Button, Card, SaveRow } from "../ui/parts";
import type { DeskSection } from "./use-desk";

let zones: string[] | null = null;

// Every zone this browser knows, in name order. Empty on a browser too old
// to say, which then offers only this computer's zone and the saved one.
function knownZones(): string[] {
  if (zones) return zones;
  try {
    const intl = Intl as unknown as { supportedValuesOf?: (key: string) => string[] };
    zones = intl.supportedValuesOf ? [...intl.supportedValuesOf("timeZone")].sort((a, b) => a.localeCompare(b)) : [];
  } catch {
    zones = [];
  }
  return zones;
}

const noChange = () => () => undefined;

// This computer's zone, then the one saved (or shown), then every other.
export function zoneChoices(own: string | null, current: string, all: readonly string[]): string[] {
  return [...new Set([own, current, ...all].filter((zone): zone is string => !!zone))];
}

export function TimeZoneSetting({ data, act, busy }: DeskSection) {
  const saved = data.tournament.timeZone;
  const [zone, setZone] = useState(saved || data.tournament.zone);
  // Null while the page is drawn on the server.
  const own = useSyncExternalStore(noChange, ownTimeZone, () => null);
  const all = useSyncExternalStore(noChange, knownZones, () => null);
  const choices = zoneChoices(own, zone, all ?? []);
  const changed = zone !== saved;
  const known = isTimeZone(zone);
  return (
    <Card title="Time zone" description="Clock times on every screen, and which day is running, follow this time zone.">
      <form
        className="flex flex-col gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          // The page shows times in the new zone straight away.
          void act({ action: "updateSettings", timeZone: zone }).then((done) => {
            if (done) setShownTimeZone(zone);
          });
        }}
      >
        <label className="label" htmlFor="settingTimeZone">
          Time zone of the hall
        </label>
        <select id="settingTimeZone" className="field max-w-md" value={zone} onChange={(event) => setZone(event.target.value)} required data-time-zone>
          {choices.map((item) => (
            <option key={item} value={item}>
              {item.replace(/_/g, " ")}
              {item === own ? " (this computer)" : ""}
            </option>
          ))}
        </select>
        <p className="hint">
          {saved
            ? "This computer's time zone is first in the list. The rest are by region: type Europe, America or Australia to jump there."
            : `Not chosen yet, so the server's own time zone (${data.tournament.zone}) is used. Check it and save.`}
          {!known ? " This one is not a time zone this computer knows." : ""}
        </p>
        <div className="flex flex-wrap gap-2">
          {own && own !== zone && (
            <Button type="button" onClick={() => setZone(own)} disabled={busy}>
              Use this computer&apos;s time zone
            </Button>
          )}
          <SaveRow changed={changed && known} busy={busy} label="Save the time zone" onUndo={() => setZone(saved || data.tournament.zone)} />
        </div>
      </form>
    </Card>
  );
}
