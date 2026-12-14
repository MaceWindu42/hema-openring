"use client";

// Putting the clock to a time the referee asks for. Only done with the
// clock stopped: while it runs, the step offers to stop it first. The
// scorekeeper works in the same terms the screens show: time left when the
// rule set has a time limit, time gone when it has none.
import { useState } from "react";
import { formatClock } from "@/lib/scoring/describe";
import { Icon } from "../ui/icons";

export function ClockAdjust({
  readingMs,
  limitMs,
  running,
  station,
  onStop,
  onSet,
  onCancel,
}: {
  // What the clock reads now, as time gone.
  readingMs: number;
  limitMs: number | null;
  running: boolean;
  // A ring station has no keyboard, so the reason box, which only a
  // keyboard can fill, is left out there.
  station: boolean;
  // Stops the running clock, so it can be adjusted.
  onStop: () => void;
  onSet: (newReadingMs: number, reason: string) => void;
  onCancel: () => void;
}) {
  // The value being edited is what is shown on the screens, in whole
  // seconds, rounded the same way the clock display rounds.
  const shownNow = Math.floor((limitMs === null ? readingMs : limitMs - readingMs) / 1000);
  const [seconds, setSeconds] = useState(shownNow);
  const [reason, setReason] = useState("");
  const most = limitMs === null ? 99 * 60 + 59 : Math.round(limitMs / 1000);
  const clamp = (value: number) => Math.min(most, Math.max(0, Math.round(value)));
  const label = limitMs === null ? "time gone" : "time left";

  // It takes over the screen like every other step (see Takeover in
  // Scorekeeper.tsx). Every change can be made by touch: the step buttons
  // go a minute or a few seconds at a time. The boxes and the reason can
  // also be typed into where there is a keyboard (not on a ring station).
  const panel = "flex min-h-0 flex-1 flex-col rounded-2xl border-4 border-line bg-panel p-4 shadow-card md:p-5 compact:p-3 short:p-3";
  const back = "btn min-h-16 px-6 text-ring-body max-md:min-h-14 compact:min-h-[84px] short:min-h-[max(3.5rem,11.2vh)]";
  if (running) {
    return (
      <div className={panel} data-step-panel>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h2 id="step-title" className="flex min-w-0 flex-1 basis-64 items-center gap-3 self-center text-ring-title font-bold short:text-ring-action">
            <Icon name="timer" className="h-7 w-7 text-soft" />
            The clock is running
          </h2>
          <button type="button" className={back} onClick={onCancel} data-step-cancel>
            <Icon name="close" className="h-5 w-5" />
            Go back
          </button>
        </div>
        <p className="mt-2 text-ring-body text-soft short:text-ring-label">The clock can only be adjusted while it is stopped.</p>
        <button
          type="button"
          className="btn btn-primary mt-6 min-h-20 w-full text-ring-action sm:w-auto sm:px-12 compact:mt-4 short:mt-3 short:min-h-[max(3.5rem,11.2vh)]"
          onClick={onStop}
          data-stop-and-adjust
        >
          <Icon name="stop" className="h-6 w-6" />
          Stop it and adjust
        </button>
      </div>
    );
  }

  const minutesPart = Math.floor(seconds / 60);
  const secondsPart = seconds % 60;
  const newReadingMs = limitMs === null ? seconds * 1000 : limitMs - seconds * 1000;
  const changed = seconds !== shownNow;
  const box = "field digits min-h-20 w-28 text-center text-4xl font-bold short:min-h-14 short:w-24 short:text-3xl";

  return (
    <div className={panel} data-step-panel>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-3 short:mb-1">
        <h2 id="step-title" className="flex min-w-0 flex-1 basis-64 items-center gap-3 self-center text-ring-title font-bold short:text-ring-action">
          <Icon name="timer" className="h-7 w-7 text-soft" />
          Adjust the clock
        </h2>
        <button type="button" className={back} onClick={onCancel} data-step-cancel>
          <Icon name="close" className="h-5 w-5" />
          Cancel
        </button>
      </div>
      <p className="text-ring-body text-soft short:text-ring-label">
        The clock shows {formatClock(shownNow * 1000)} {label}. Set what it should show, as the referee asks.
      </p>

      <div className="mt-3 flex flex-wrap items-end gap-4 short:mt-2 short:gap-3">
        <div>
          <label className="label text-ring-label short:mb-0" htmlFor="clockMinutes">
            Minutes
          </label>
          <input
            id="clockMinutes"
            className={box}
            type="number"
            inputMode="numeric"
            min={0}
            max={99}
            value={minutesPart}
            onChange={(event) => setSeconds(clamp((Number(event.target.value) || 0) * 60 + secondsPart))}
          />
        </div>
        <div>
          <label className="label text-ring-label short:mb-0" htmlFor="clockSeconds">
            Seconds
          </label>
          <input
            id="clockSeconds"
            className={box}
            type="number"
            inputMode="numeric"
            min={0}
            max={59}
            value={secondsPart}
            onChange={(event) => setSeconds(clamp(minutesPart * 60 + Math.min(59, Math.max(0, Number(event.target.value) || 0))))}
          />
        </div>
        <button
          type="button"
          className="btn btn-primary min-h-20 flex-1 text-ring-action sm:flex-none sm:px-10 short:min-h-[max(3.5rem,11.2vh)]"
          disabled={!changed}
          onClick={() => onSet(newReadingMs, reason.trim())}
        >
          {changed ? `Set the clock to ${formatClock(seconds * 1000)}` : "Set the clock"}
        </button>
      </div>

      <div className="mt-3 grid grid-cols-4 gap-2 md:grid-cols-8 short:mt-2" data-step-choices>
        {[-60, -10, -5, -1, 1, 5, 10, 60].map((step) => (
          <button
            key={step}
            type="button"
            className="btn digits min-h-16 whitespace-nowrap px-1 text-ring-action short:min-h-[max(3.5rem,11.2vh)] short:text-ring-body"
            aria-label={`${step > 0 ? "Add" : "Take off"} ${Math.abs(step) === 60 ? "1 minute" : `${Math.abs(step)} ${Math.abs(step) === 1 ? "second" : "seconds"}`}`}
            onClick={() => setSeconds(clamp(seconds + step))}
          >
            {step > 0 ? "+" : "−"}
            {Math.abs(step) === 60 ? "1 min" : `${Math.abs(step)}s`}
          </button>
        ))}
      </div>

      {!station && (
        <div className="mt-3 short:mt-2">
          <label className="label text-ring-label short:mb-0" htmlFor="clockReason">
            Reason (optional)
          </label>
          <input
            id="clockReason"
            className="field min-h-14 text-ring-label short:min-h-12"
            value={reason}
            maxLength={200}
            onChange={(event) => setReason(event.target.value)}
            placeholder="For example: referee asked for 12 seconds back"
          />
        </div>
      )}
      <p className="mt-3 text-ring-label text-soft short:hidden">
        The change is kept in the match record and shown on the scoreboard for a few seconds. Undo takes it back.
      </p>
    </div>
  );
}
