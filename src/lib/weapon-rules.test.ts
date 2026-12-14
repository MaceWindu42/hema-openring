// The wizard's first rule set for a division named for a weapon.
import { describe, expect, it } from "vitest";
import { ruleSetForDivision, weaponOf } from "./weapon-rules";

const RULE_SETS = [
  { id: "ls5", name: "Priority targets longsword (version 5)" },
  { id: "ls6", name: "Priority targets longsword (version 6)" },
  { id: "fa", name: "Fixed afterblow longsword (version 4)" },
  { id: "r1", name: "Club rapier rules (version 1)" },
  { id: "r2", name: "Club rapier rules (version 2)" },
  { id: "sb", name: "Saber cutting points (version 1)" },
];

describe("a division's first rule set", () => {
  it("finds the weapon a name is for", () => {
    expect(weaponOf("Rapier round robin")).toBe("rapier");
    expect(weaponOf("Rapier and dagger")).toBe("rapier");
    expect(weaponOf("Open Saber")).toBe("sabre");
    expect(weaponOf("Women's long sword")).toBe("longsword");
    expect(weaponOf("Open")).toBeNull();
    // Whole words only.
    expect(weaponOf("Staffordshire open")).toBeNull();
  });

  it("starts with the newest rule set for the same weapon, else the usual one", () => {
    expect(ruleSetForDivision("Rapier round robin", RULE_SETS, "ls6")).toEqual({ id: "r2", weapon: "rapier", matched: true });
    expect(ruleSetForDivision("Sabre, beginners", RULE_SETS, "ls6")).toEqual({ id: "sb", weapon: "sabre", matched: true });
    // The usual rule set is already for longsword: it stays.
    expect(ruleSetForDivision("Open longsword", RULE_SETS, "ls6")).toEqual({ id: "ls6", weapon: "longsword", matched: false });
    // No rule set for this weapon, or no weapon named: the usual one.
    expect(ruleSetForDivision("Smallsword", RULE_SETS, "ls6")).toEqual({ id: "ls6", weapon: "smallsword", matched: false });
    expect(ruleSetForDivision("Open", RULE_SETS, "ls6")).toEqual({ id: "ls6", weapon: null, matched: false });
  });
});
