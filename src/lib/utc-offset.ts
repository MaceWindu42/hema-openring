import { wallClock } from "./event-days";

// How many minutes a zone's clock is ahead of UTC at a moment (negative
// when behind): -300 for New York in winter, 60 for Berlin. The status
// screen on the server rack uses it to show the event's time, since the
// server itself runs on UTC.
export function utcOffsetMinutes(ms: number, zone: string): number {
  const wall = wallClock(ms, zone);
  const asUtc = Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute);
  const minute = Math.floor(ms / 60_000) * 60_000;
  return Math.round((asUtc - minute) / 60_000);
}
