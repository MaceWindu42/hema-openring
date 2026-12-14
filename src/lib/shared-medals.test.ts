// Shared medal places, said before a division is marked final.
import { describe, expect, it } from "vitest";
import { sharedMedals } from "./shared-medals";

const at = (place: number, name: string, shared = false) => ({ place, shared, fighter: { name } });

describe("shared medal places", () => {
  it("names each medal place that is shared, and nothing else", () => {
    expect(sharedMedals(null)).toEqual([]);
    expect(sharedMedals([at(1, "Ana"), at(2, "Bo"), at(3, "Cy"), at(4, "Di", true), at(4, "Ed", true)])).toEqual([]);
    expect(sharedMedals([at(1, "Ana", true), at(1, "Bo", true), at(3, "Cy"), at(4, "Di")])).toEqual(["1st place is shared by Ana and Bo."]);
    expect(sharedMedals([at(1, "Ana"), at(2, "Bo"), at(3, "Cy", true), at(3, "Di", true), at(3, "Ed", true)])).toEqual(["3rd place is shared by Cy, Di and Ed."]);
  });
});
