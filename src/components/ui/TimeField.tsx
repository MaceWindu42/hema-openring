"use client";

// A time of day typed as 24-hour "09:30", the way every time is shown in
// the app. A browser's own time field follows the computer's region and
// can show "09:30 AM" beside a page that says 14:30, so this is a plain
// field that tidies what is typed ("930" or "9.30" becomes "09:30") when
// the person leaves it.
import { tidyTime } from "@/lib/time-text";

export function TimeField({
  id,
  value,
  onChange,
  required,
  disabled,
  className = "",
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <input
      id={id}
      className={`field digits ${className}`}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      placeholder="09:30"
      pattern="([01][0-9]|2[0-3]):[0-5][0-9]"
      title="A 24-hour time, such as 09:30 or 14:00"
      maxLength={5}
      value={value}
      required={required}
      disabled={disabled}
      onChange={(event) => onChange(event.target.value)}
      onBlur={(event) => onChange(tidyTime(event.target.value))}
    />
  );
}
