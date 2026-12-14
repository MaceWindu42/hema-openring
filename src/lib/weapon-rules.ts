// Which rule set a new division starts with in the "Add a division"
// wizard. A division named for a weapon ("Rapier round robin", "Sabre,
// beginners") starts with a rule set named for the same weapon, when there
// is one; otherwise the usual rule set. The organiser can always choose
// another.
//
// No server-only imports: used by the wizard in the browser.

// Weapon words, as they are written in division and rule set names. Each
// is matched as a whole word, in any case. "saber" counts as "sabre".
const WEAPONS = [
  "longsword",
  "rapier",
  "sabre",
  "smallsword",
  "sidesword",
  "messer",
  "dussack",
  "singlestick",
  "backsword",
  "broadsword",
  "cutlass",
  "buckler",
  "spear",
  "staff",
  "dagger",
] as const;

const SPELLINGS: Record<string, string> = { saber: "sabre", "long sword": "longsword", "small sword": "smallsword", "side sword": "sidesword" };

// The first weapon named in a text, by where it is written: "Rapier and
// dagger" is rapier. Null when none is.
export function weaponOf(text: string): string | null {
  let lower = ` ${text.toLowerCase()} `;
  for (const [spelling, weapon] of Object.entries(SPELLINGS)) lower = lower.replace(new RegExp(`\\b${spelling}\\b`, "g"), weapon);
  let best: { weapon: string; at: number } | null = null;
  for (const weapon of WEAPONS) {
    const found = new RegExp(`\\b${weapon}s?\\b`).exec(lower);
    if (found && (best === null || found.index < best.at)) best = { weapon, at: found.index };
  }
  return best?.weapon ?? null;
}

// The rule set to start a division with: the usual one when the name names
// no weapon or the usual one is for that weapon, else the last rule set
// (the newest version, as the wizard lists them) named for that weapon,
// else the usual one. "matched" is true when the weapon picked it.
export function ruleSetForDivision(
  divisionName: string,
  ruleSets: readonly { id: string; name: string }[],
  usualId: string,
): { id: string; weapon: string | null; matched: boolean } {
  const weapon = weaponOf(divisionName);
  const usual = ruleSets.find((item) => item.id === usualId);
  if (!weapon || (usual && weaponOf(usual.name) === weapon)) return { id: usualId, weapon, matched: false };
  const same = ruleSets.filter((item) => weaponOf(item.name) === weapon);
  const chosen = same[same.length - 1];
  return chosen ? { id: chosen.id, weapon, matched: true } : { id: usualId, weapon, matched: false };
}
