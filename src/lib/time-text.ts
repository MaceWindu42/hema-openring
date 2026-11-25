// Tidies a time typed by hand into "HH:MM" on the 24-hour clock: "930",
// "9:30", "9.30" and "0930" all become "09:30", "14" becomes "14:00".
// Anything that is not a time is given back as typed, so the field can say
// what is wrong, and an empty field stays empty.
export function tidyTime(text: string): string {
  const typed = text.trim();
  if (!typed) return "";
  const parts = typed.match(/^(\d{1,2})(?:[:.h ]?(\d{2}))?$/);
  if (!parts) return typed;
  const hour = Number(parts[1]);
  const minute = parts[2] === undefined ? 0 : Number(parts[2]);
  if (hour > 23 || minute > 59) return typed;
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}
