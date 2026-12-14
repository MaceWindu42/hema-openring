// Where a person fights, for the check-in page: from the public picture
// once their matches are on the rings, from their pool before that.
import { describe, expect, it } from "vitest";
import { ACHTERBERG, CARVALHO, DARZI, PIKE, SOLBERG, VENN, current, publicState, ring, waiting } from "@/test/public-fixtures";
import { checkInPlace, checkInPlaceText } from "./check-in-place";

const inPool = (match: ReturnType<typeof waiting>, stage = "Pool A") => ({ ...match, stage });

describe("where a person fights, at the door", () => {
  const state = publicState([
    ring(1, { current: current("c", VENN, SOLBERG, { divisionId: "open", stage: "Pool B" }) }),
    ring(3, {
      current: current("d", PIKE, DARZI, { divisionId: "open", stage: "Pool A", started: false }),
      waiting: [inPool(waiting("a", ACHTERBERG, CARVALHO)), { ...inPool(waiting("b", CARVALHO, PIKE)), about: "11:40" }, { ...inPool(waiting("e", DARZI, ACHTERBERG)), soon: true }],
    }),
  ]);
  const pool = { label: "Pool A", ringNumber: 3, matchesMade: true };

  it("says their pool, its ring and about when, the same as the live page", () => {
    expect(checkInPlace(state, VENN.id, "open", null)).toEqual({ label: "Pool B", ringNumber: 1, when: "on now" });
    expect(checkInPlace(state, PIKE.id, "open", pool)).toEqual({ label: "Pool A", ringNumber: 3, when: "next" });
    expect(checkInPlace(state, ACHTERBERG.id, "open", pool)).toEqual({ label: "Pool A", ringNumber: 3, when: null });
    expect(checkInText(state, CARVALHO.id)).toBe("Pool A, ring 3");
    // Darzi's first is on deck; a later one would say "soon".
    expect(checkInText(state, DARZI.id)).toBe("Pool A, ring 3, next");
  });

  it("takes the pool from the draw before its matches are on the rings, and says nothing before the draw", () => {
    expect(checkInPlace(state, "nobody", "open", { label: "Pool C", ringNumber: 2, matchesMade: false })).toEqual({ label: "Pool C", ringNumber: 2, when: null });
    expect(checkInPlace(null, "nobody", "open", { label: "Pool C", ringNumber: 2, matchesMade: false })).toEqual({ label: "Pool C", ringNumber: 2, when: null });
    // Their pool matches are all fought: nothing left to say.
    expect(checkInPlace(state, "nobody", "open", { label: "Pool C", ringNumber: 2, matchesMade: true })).toBeNull();
    expect(checkInPlace(state, "nobody", "open", null)).toBeNull();
    // Only the division asked about.
    expect(checkInPlace(state, PIKE.id, "rapier", null)).toBeNull();
  });

  it("says a final call, a time, soon, and a match in no pool plainly", () => {
    const called = publicState([
      ring(2, {
        current: current("f", PIKE, DARZI, { divisionId: "open", stage: null, started: false, call: { side: "red", name: PIKE.name, endsAt: 5, startedAt: 1, seconds: 60 } as never }),
        waiting: [waiting("g", VENN, SOLBERG), { ...waiting("h", ACHTERBERG, VENN), about: "11:40" }, { ...waiting("i", CARVALHO, VENN), soon: true }],
      }),
    ]);
    expect(checkInPlaceText(checkInPlace(called, PIKE.id, "open", null)!)).toBe("Ring 2, final call");
    expect(checkInPlaceText(checkInPlace(called, ACHTERBERG.id, "open", null)!)).toBe("Ring 2, about 11:40");
    expect(checkInPlaceText(checkInPlace(called, CARVALHO.id, "open", null)!)).toBe("Ring 2, soon");
  });
});

function checkInText(state: Parameters<typeof checkInPlace>[0], personId: string): string {
  const place = checkInPlace(state, personId, "open", null);
  return place ? checkInPlaceText(place) : "";
}
