// Medal places (1st to 3rd) that two or more people share, in plain words,
// for the division page's "Mark this division final": "1st place is shared
// by Ana Reyes and Bo Lind." A shared place is never settled quietly (see
// src/lib/tournament/standings.ts), so the organiser is told before the
// placings are made final.
//
// No server-only imports: used by the division page in the browser.
import { ordinal } from "./tournament/standings";

function names(list: readonly string[]): string {
  if (list.length <= 1) return list.join("");
  return `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`;
}

export function sharedMedals(placings: readonly { place: number; shared: boolean; fighter: { name: string } }[] | null): string[] {
  if (!placings) return [];
  const byPlace = new Map<number, string[]>();
  for (const item of placings) {
    if (!item.shared || item.place > 3) continue;
    byPlace.set(item.place, [...(byPlace.get(item.place) ?? []), item.fighter.name]);
  }
  return [...byPlace.entries()]
    .filter(([, people]) => people.length > 1)
    .sort(([a], [b]) => a - b)
    .map(([place, people]) => `${ordinal(place)} place is shared by ${names(people)}.`);
}
