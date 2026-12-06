"use client";

// How the event writes clock times, under Settings, Event: the 12-hour
// clock with am and pm ("3:01 pm", the default) or the 24-hour clock
// ("15:01"). Every time of day on every screen follows it: the desk, the
// rings, the overview screens, the live page and the schedule. Match clocks
// count minutes and seconds, so they do not change.
import { useState } from "react";
import { setShownHour24, timeOfDayText } from "@/lib/event-days";
import { Card, SaveRow } from "../ui/parts";
import type { DeskSection } from "./use-desk";

const CHOICES = [
  { hour24: false, label: "12-hour, with am and pm", example: `${timeOfDayText(9, 30, false)}, ${timeOfDayText(15, 1, false)}` },
  { hour24: true, label: "24-hour", example: `${timeOfDayText(9, 30, true)}, ${timeOfDayText(15, 1, true)}` },
] as const;

export function ClockSetting({ data, act, busy }: DeskSection) {
  const saved = data.tournament.hour24;
  const [hour24, setHour24] = useState(saved);
  return (
    <Card
      title="Clock times"
      description="How times of day are written on every screen: the desk, the rings, the overview screens, the live page and the schedule. Match clocks are not changed."
    >
      <form
        className="flex flex-col gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          // The page writes times the new way straight away.
          void act({ action: "updateSettings", hour24 }).then((done) => {
            if (done) setShownHour24(hour24);
          });
        }}
        data-clock-setting
      >
        <fieldset className="flex flex-col gap-1">
          <legend className="label">Write times on the</legend>
          {CHOICES.map((choice) => (
            <label key={String(choice.hour24)} className="flex min-h-12 cursor-pointer items-start gap-3 py-1">
              <input type="radio" name="settingClock" className="mt-1 h-6 w-6 shrink-0" checked={hour24 === choice.hour24} onChange={() => setHour24(choice.hour24)} />
              <span>
                <span className="block font-semibold">{choice.label}</span>
                <span className="digits block text-sm text-soft">Such as {choice.example}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <SaveRow changed={hour24 !== saved} busy={busy} label="Save the clock times" onUndo={() => setHour24(saved)} />
      </form>
    </Card>
  );
}
