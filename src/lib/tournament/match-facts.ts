// What the ranking needs to know about one match, worked out from its
// record: how many exchanges were clean and how many were dirty.
//
//   clean   a hit with no afterblow. It is a clean exchange for the fighter
//           who landed it.
//   dirty   a hit that was answered by an afterblow, or a double. It is a
//           dirty exchange for both fighters, whoever was given points.
//
// A ring-out, a penalty and "no exchange" are neither. An entry that was
// undone counts for nothing.
//
// Pure: it reads the scored record that computeMatchState returns.
import type { ScoredEntry } from "../scoring/score";

export interface ExchangeTally {
  doubles: number;
  clean: { red: number; blue: number };
  dirty: number;
}

export function exchangeTally(log: readonly ScoredEntry[]): ExchangeTally {
  const tally: ExchangeTally = { doubles: 0, clean: { red: 0, blue: 0 }, dirty: 0 };
  for (const item of log) {
    if (item.voided) continue;
    const entry = item.entry;
    if (entry.kind === "double") {
      tally.doubles += 1;
      tally.dirty += 1;
    } else if (entry.kind === "hit") {
      if (entry.afterblow) tally.dirty += 1;
      else tally.clean[entry.side] += 1;
    }
  }
  return tally;
}
