"use client";

// The small form pieces the rule set editor's screens are built from.
import { useState, type ReactNode } from "react";

// A radio choice as a card, like the "Add a division" wizard's.
export function Choice({ name, checked, onChange, title, children }: { name: string; checked: boolean; onChange: () => void; title: ReactNode; children?: ReactNode }) {
  return (
    <div className={`min-w-0 rounded-xl border p-3 ${checked ? "border-accent bg-raised" : "border-line"}`}>
      <label className="flex min-h-12 cursor-pointer items-center gap-3">
        <input type="radio" name={name} className="h-6 w-6 shrink-0" checked={checked} onChange={onChange} />
        <span className="min-w-0 flex-1 font-semibold">{title}</span>
      </label>
      {children && <div className="-mt-1 pl-9 text-base text-soft">{children}</div>}
    </div>
  );
}

export function Tick({ checked, onChange, label, hint }: { checked: boolean; onChange: (checked: boolean) => void; label: ReactNode; hint?: ReactNode }) {
  return (
    <label className="flex min-h-12 cursor-pointer items-start gap-3">
      <input type="checkbox" className="mt-1 h-6 w-6 shrink-0 accent-[var(--color-accent)]" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <span className="min-w-0">
        <span className="block font-semibold">{label}</span>
        {hint && <span className="block text-base text-soft">{hint}</span>}
      </span>
    </label>
  );
}

// A whole number. What is typed is kept as typed, so the box can be emptied
// and typed again: until it is a number the value is "not a number" (NaN),
// which the editor reports as a problem.
export function NumberBox({
  id,
  label,
  value,
  onChange,
  min = 0,
  max = 999,
  hideLabel,
}: {
  id: string;
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  hideLabel?: boolean;
}) {
  const [typed, setTyped] = useState(Number.isFinite(value) ? String(value) : "");
  const [seen, setSeen] = useState(value);
  // The value was changed from outside (another control, or Start again).
  if (!Object.is(seen, value)) {
    setSeen(value);
    if (Number.isFinite(value) && Number(typed) !== value) setTyped(String(value));
  }
  return (
    <div className="min-w-0">
      <label className={hideLabel ? "sr-only" : "label"} htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        className="field digits w-28"
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        value={typed}
        onChange={(event) => {
          setTyped(event.target.value);
          const next = event.target.value.trim() === "" ? Number.NaN : Number(event.target.value);
          setSeen(next);
          onChange(next);
        }}
      />
    </div>
  );
}

// A length of time as minutes and seconds, kept in seconds.
export function TimeBoxes({ id, value, onChange }: { id: string; value: number; onChange: (seconds: number) => void }) {
  const known = Number.isFinite(value);
  const minutes = known ? Math.floor(value / 60) : Number.NaN;
  const seconds = known ? value % 60 : Number.NaN;
  const join = (m: number, s: number) => onChange((Number.isFinite(m) ? m : 0) * 60 + (Number.isFinite(s) ? s : 0));
  return (
    <div className="flex flex-wrap gap-3" data-time={id}>
      <NumberBox id={`${id}Minutes`} label="Minutes" value={minutes} max={60} onChange={(m) => join(m, seconds)} />
      <NumberBox id={`${id}Seconds`} label="Seconds" value={seconds} max={59} onChange={(s) => join(minutes, s)} />
    </div>
  );
}

// A setting that can be switched off (stored as null): a tick, and the
// number or time when it is on.
export function OffOr({
  value,
  usual,
  onChange,
  label,
  hint,
  children,
}: {
  value: number | null;
  // What ticking it puts in.
  usual: number;
  onChange: (value: number | null) => void;
  label: string;
  hint?: ReactNode;
  children: (value: number) => ReactNode;
}) {
  return (
    <div className="rounded-xl border border-line p-3">
      <Tick checked={value !== null} onChange={(on) => onChange(on ? usual : null)} label={label} hint={hint} />
      {value !== null && <div className="mt-2 pl-9">{children(value)}</div>}
    </div>
  );
}
