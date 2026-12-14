// What counts as real: the one place that says how to leave the rehearsal
// division (see rehearsal.ts) out of a list. Every public screen, the
// website link, the event report, check-in, the desk's counts, the people
// list, the planner and the schedule read the data file through these, so
// a new reader only has to add one of them to its "where".
//
// The rehearsal's matches are still on their rings: the ring's scorekeeper
// and its own scoreboard show them, marked as a rehearsal, because that is
// what the rehearsal is for. Nothing else does.
//
// No other imports, so any server file can use it without a loop.

// A division that is not the rehearsal: for event.findMany and the like.
export const REAL_DIVISION = { rehearsal: false } as const;

// A match of a real division: for match.findMany and the like.
export const REAL_MATCH = { event: { rehearsal: false } } as const;

// A person who is not one of the rehearsal's made-up fighters.
export const REAL_PERSON = { rehearsal: false } as const;

// An entry in a real division, of a real person.
export const REAL_ENTRY = { event: { rehearsal: false }, person: { rehearsal: false } } as const;

// For rows already read: whether a match (or anything with its division)
// belongs to the rehearsal. A row from a picture without the column counts
// as real.
export function inRehearsal(row: { event?: { rehearsal?: boolean | null } | null }): boolean {
  return row.event?.rehearsal === true;
}
