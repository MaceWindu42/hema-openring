"use client";

// Putting the clock to a time the referee asks for. Only offered with the
// clock stopped. The scorekeeper works in the same terms the screens show:
// time left when the rule set has a time limit, time gone when it has none.
import { useState } from "react";
import { formatClock } from "@/lib/scoring/describe";
import { Icon } from "../ui/icons";

export function ClockAdjust({
  readingMs,
  limitMs,
  running,
  onSet,
  onCancel,
}: {
  // What the clock reads now, as time gone.
  readingMs: number;
  limitMs: number | null;
  running: boolean;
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

  if (running) {
    return (
      <div className="flex-1 rounded-2xl border-4 border-line bg-panel p-4 shadow-card md:p-5">
        <h2 className="flex items-center gap-3 text-ring-title font-bold">
          <Icon name="stop" className="h-7 w-7 text-soft" />
          Stop the clock first
        </h2>
        <p className="mt-2 text-ring-body text-soft">The clock can only be adjusted while it is stopped. Stop it, then tap Adjust clock again.</p>
        <button type="button" className="btn mt-4 min-h-14 px-6 text-ring-body" onClick={onCancel}>
          OK
        </button>
      </div>
    );
  }

  const minutesPart = Math.floor(seconds / 60);
  const secondsPart = seconds % 60;
  const newReadingMs = limitMs === null ? seconds * 1000 : limitMs - seconds * 1000;
  const changed = seconds !== shownNow;

  return (
    <div className="flex-1 rounded-2xl border-4 border-line bg-panel p-4 shadow-card md:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-3 text-ring-title font-bold">
          <Icon name="timer" className="h-7 w-7 text-soft" />
          Adjust the clock
        </h2>
        <button type="button" className="btn min-h-14 px-6 text-ring-body" onClick={onCancel}>
          <Icon name="close" className="h-5 w-5" />
          Cancel
        </button>
      </div>
      <p className="text-ring-body text-soft">
        The clock shows {formatClock(shownNow * 1000)} {label}. Set what it should show, as the referee asks.
      </p>

      <div className="mt-3 flex flex-wrap items-end gap-4">
        <div>
          <label className="label text-ring-label" htmlFor="clockMinutes">
            Minutes
          </label>
          <input
            id="clockMinutes"
            className="field digits min-h-20 w-28 text-center text-4xl font-bold"
            type="number"
            inputMode="numeric"
            min={0}
            max={99}
            value={minutesPart}
            onChange={(event) => setSeconds(clamp((Number(event.target.value) || 0) * 60 + secondsPart))}
          />
        </div>
        <div>
          <label className="label text-ring-label" htmlFor="clockSeconds">
            Seconds
          </label>
          <input
            id="clockSeconds"
            className="field digits min-h-20 w-28 text-center text-4xl font-bold"
            type="number"
            inputMode="numeric"
            min={0}
            max={59}
            value={secondsPart}
            onChange={(event) => setSeconds(clamp(minutesPart * 60 + Math.min(59, Math.max(0, Number(event.target.value) || 0))))}
          />
        </div>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
          {[-10, -5, -1, 1, 5, 10].map((step) => (
            <button
              key={step}
              type="button"
              className="btn digits min-h-20 min-w-20 text-ring-action"
              aria-label={`${step > 0 ? "Add" : "Take off"} ${Math.abs(step)} ${Math.abs(step) === 1 ? "second" : "seconds"}`}
              onClick={() => setSeconds(clamp(seconds + step))}
            >
              {step > 0 ? "+" : "−"}
              {Math.abs(step)}s
            </button>
          ))}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-end gap-4">
        <div className="min-w-64 flex-1">
          <label className="label text-ring-label" htmlFor="clockReason">
            Reason (optional)
          </label>
          <input
            id="clockReason"
            className="field min-h-14 text-ring-label"
            value={reason}
            maxLength={200}
            onChange={(event) => setReason(event.target.value)}
            placeholder="For example: referee asked for 12 seconds back"
          />
        </div>
        <button
          type="button"
          className="btn btn-primary min-h-20 w-full text-ring-action sm:w-auto sm:px-10"
          disabled={!changed}
          onClick={() => onSet(newReadingMs, reason.trim())}
        >
          {changed ? `Set the clock to ${formatClock(seconds * 1000)}` : "Set the clock"}
        </button>
      </div>
      <p className="mt-3 text-ring-label text-soft">
        The change is kept in the match record and shown on the scoreboard for a few seconds. Undo takes it back.
      </p>
    </div>
  );
}
