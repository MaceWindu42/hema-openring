// Invented names for made-up fighters, for trying the app out with as many
// people as a real event. Every first name is paired with an invented
// family name made of two plain words, and every club name is invented too.
// None of them is meant to be a real person or a real club.
//
// No server-only imports, so it can be tested as plain functions.

export const MADE_UP_FIRST_NAMES = [
  "Ada", "Bram", "Cleo", "Dov", "Edda", "Finn", "Greta", "Hollis", "Ines", "Jory", "Kit", "Lenna",
  "Milo", "Nell", "Odo", "Pia", "Quill", "Rhea", "Soren", "Tamsin", "Ulla", "Vito", "Wren", "Xander",
  "Yara", "Zeno", "Alba", "Bastian", "Cyra", "Dorian", "Elin", "Fenna", "Gideon", "Hanne", "Ivo", "Juno",
  "Kasimir", "Liesel", "Matthis", "Noa", "Orla", "Piet", "Rosa", "Sander", "Thea", "Ugo", "Vesna", "Wilma",
] as const;

// Two plain words run together, so the family names are made up.
const FAMILY_FIRST = ["Ash", "Brook", "Cinder", "Dun", "Ember", "Fallow", "Glen", "Hazel", "Iron", "Juniper", "Kettle", "Lark"] as const;
const FAMILY_SECOND = ["bourne", "crest", "dale", "fell", "ford", "gate", "holt", "mere", "ridge", "shaw", "thorn", "wick"] as const;

export const MADE_UP_FAMILY_NAMES: readonly string[] = FAMILY_FIRST.flatMap((first) => FAMILY_SECOND.map((second) => `${first}${second}`));

export const MADE_UP_CLUBS = [
  "Copperkettle Sword Circle",
  "Lanternfield Fencing Hall",
  "Moss Hollow Longsword Club",
  "Saltmarsh Sword Society",
  "Thistledown Fencing Guild",
  "Owlbridge School of Arms",
  "Redfern Sword Hall",
  "Stonepath Fencing Circle",
  "Willowmere Historical Fencing",
  "Brambleford Blade Club",
  "Gullcliff Sword School",
  "Harrowgate Fencing Society",
] as const;

// How many names can ever be made, before any are taken.
export const MADE_UP_NAME_COUNT = MADE_UP_FIRST_NAMES.length * MADE_UP_FAMILY_NAMES.length;

export interface MadeUpPerson {
  name: string;
  club: string;
}

// "count" new people whose names are not in "taken" (compared without
// regard to capitals) and not repeated among themselves. "random" gives a
// number from 0 up to 1, so a test can fix the order. Fewer than "count"
// are returned only when every invented name is taken.
export function madeUpPeople(count: number, taken: Iterable<string>, random: () => number = Math.random): MadeUpPerson[] {
  const used = new Set([...taken].map((name) => name.trim().toLowerCase()));
  const out: MadeUpPerson[] = [];
  // Start at a random place and walk through every pairing once, in a
  // scattered order, so repeated additions never meet the same name twice.
  const total = MADE_UP_NAME_COUNT;
  const start = Math.floor(random() * total);
  // A step with no common factor with the total visits every pairing.
  const steps = [1009, 997, 991, 983, 977].filter((step) => gcd(step, total) === 1);
  const step = steps[Math.floor(random() * steps.length)] ?? 1;
  for (let index = 0; index < total && out.length < count; index++) {
    const at = (start + index * step) % total;
    const first = MADE_UP_FIRST_NAMES[at % MADE_UP_FIRST_NAMES.length];
    const family = MADE_UP_FAMILY_NAMES[Math.floor(at / MADE_UP_FIRST_NAMES.length)];
    const name = `${first} ${family}`;
    if (used.has(name.toLowerCase())) continue;
    used.add(name.toLowerCase());
    out.push({ name, club: MADE_UP_CLUBS[Math.floor(random() * MADE_UP_CLUBS.length)] });
  }
  return out;
}

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b);
}
