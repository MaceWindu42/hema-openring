// What Remove the division asks before it goes.
import { describe, expect, it } from "vitest";
import { removeQuestion } from "./DivisionsPage";

describe("removing a division", () => {
  it("says how many entries go with it, and that it has no matches", () => {
    expect(removeQuestion({ name: "Open", fighters: 0, started: false })).toBe("Remove the division Open? Nobody is entered in it. It has no matches. This cannot be undone.");
    expect(removeQuestion({ name: "Sabre", fighters: 1, started: false })).toBe(
      "Remove the division Sabre? Its 1 entry goes with it (the person stays on the Fighters list). It has no matches. This cannot be undone.",
    );
    expect(removeQuestion({ name: "Sabre", fighters: 12, started: true })).toBe(
      "Remove the division Sabre? Its 12 entries go with it (the people stay on the Fighters list), and so do its drawn pools. It has no matches. This cannot be undone.",
    );
  });
});
