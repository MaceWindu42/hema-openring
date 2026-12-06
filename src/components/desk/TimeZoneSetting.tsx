"use client";

// The event's time zone, under Settings, Event. Clock times on every screen and
// which day is running are worked out in it, so a server that keeps another
// time (a Docker container on UTC, say) still agrees with the hall. A new
// event takes the zone of the browser it was set up on.
import { useState } from "react";
import { isTimeZone, ownTimeZone, setShownTimeZone } from "@/lib/event-days";
import { Button, Card, SaveRow } from "../ui/parts";
import type { DeskSection } from "./use-desk";

export function TimeZoneSetting({ data, act, busy }: DeskSection) {
  const saved = data.tournament.timeZone;
  const [zone, setZone] = useState(saved || data.tournament.zone);
  const changed = zone.trim() !== saved;
  const known = isTimeZone(zone.trim());
  return (
    <Card title="Time zone" description="Clock times on every screen, and which day is running, follow this time zone.">
      <form
        className="flex flex-col gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          const chosen = zone.trim();
          // The page shows times in the new zone straight away.
          void act({ action: "updateSettings", timeZone: chosen }).then((done) => {
            if (done) setShownTimeZone(chosen);
          });
        }}
      >
        <label className="label" htmlFor="settingTimeZone">
          Time zone of the hall
        </label>
        <input id="settingTimeZone" className="field max-w-md" value={zone} onChange={(event) => setZone(event.target.value)} maxLength={64} autoComplete="off" spellCheck={false} required />
        <p className="hint">
          {saved ? "A name such as Europe/London or America/Chicago." : `Not chosen yet, so the server's own time zone (${data.tournament.zone}) is used. Check it and save.`}
          {!known && zone.trim() !== "" ? " This one is not a time zone this computer knows." : ""}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button type="button" onClick={() => setZone(ownTimeZone())} disabled={busy}>
            Use this computer&apos;s time zone
          </Button>
          <SaveRow changed={changed && known} busy={busy} label="Save the time zone" onUndo={() => setZone(saved || data.tournament.zone)} />
        </div>
      </form>
    </Card>
  );
}
