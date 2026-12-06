// Tidies a time typed by hand into "HH:MM" on the 24-hour clock, the way
// times of day are kept: "930", "9:30", "9.30" and "0930" all become
// "09:30", "14" becomes "14:00", and on the 12-hour clock "9:30 pm",
// "9.30pm" and "9 pm" become "21:30" and "21:00", "12 am" is "00:00" and
// "12:15 pm" is "12:15". Anything that is not a time is given back as
// typed, so the field can say what is wrong, and an empty field stays
// empty.
export function tidyTime(text: string): string {
  const typed = text.trim();
  if (!typed) return "";
  const parts = typed.match(/^(\d{1,2})(?:[:.h ]?(\d{2}))?\s*(?:([ap])\.?\s*m?\.?)?$/i);
  if (!parts) return typed;
  let hour = Number(parts[1]);
  const minute = parts[2] === undefined ? 0 : Number(parts[2]);
  const half = parts[3]?.toLowerCase();
  if (minute > 59) return typed;
  if (half) {
    if (hour < 1 || hour > 12) return typed;
    hour = (hour % 12) + (half === "p" ? 12 : 0);
  }
  if (hour > 23) return typed;
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}
