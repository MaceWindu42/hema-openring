"use client";

// A time of day, shown and typed the way the event writes times: "9:30 am"
// on the 12-hour clock or "09:30" on the 24-hour clock (see clockText in
// src/lib/event-days.ts). A browser's own time field follows the
// computer's region and can show "09:30 AM" beside a page that says
// 14:30, so this is a plain field. Whatever is typed ("930", "9.30",
// "2 pm") is tidied into the "09:30" the event keeps, which is what the
// page is given, and shown in the event's way when the person leaves it.
// An empty field shows the shape of a time ("h:mm am"), not a sample time
// that could be read as a value.
import { useState } from "react";
import { clockText, shownClockHour24 } from "@/lib/event-days";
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
  // "09:30", empty, or what was typed when it is not a time yet.
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  disabled?: boolean;
  className?: string;
}) {
  const hour24 = shownClockHour24();
  const [text, setText] = useState(() => clockText(value));
  const [kept, setKept] = useState(value);
  // The page changed the value itself (Undo, or the saved one came back):
  // show that. This is the documented way to follow a prop.
  if (value !== kept) {
    setKept(value);
    setText(clockText(value));
  }
  return (
    <input
      id={id}
      className={`field digits ${className}`}
      type="text"
      inputMode={hour24 ? "numeric" : "text"}
      autoComplete="off"
      // The shape of a time, never a time, so an empty field cannot be
      // taken for one that is filled in.
      placeholder={hour24 ? "hh:mm" : "h:mm am"}
      title={hour24 ? "A time on the 24-hour clock, such as 09:30 or 14:00" : "A time such as 9:30 am or 2:00 pm"}
      maxLength={10}
      value={text}
      required={required}
      disabled={disabled}
      onChange={(event) => {
        const typed = event.target.value;
        const tidy = tidyTime(typed);
        setText(typed);
        setKept(tidy);
        onChange(tidy);
      }}
      onBlur={() => setText(clockText(kept))}
    />
  );
}
