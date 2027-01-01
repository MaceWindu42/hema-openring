import { describe, expect, it } from "vitest";
import { PROBLEM_TEXT, problemPlace, SCREEN_RETRY_MS } from "./page-problem";

describe("problemPlace", () => {
  it("knows the desk, the ring and wall screens, and the rest", () => {
    expect(problemPlace("/desk")).toBe("desk");
    expect(problemPlace("/desk/division/abc")).toBe("desk");
    expect(problemPlace("/ring/2/score")).toBe("screen");
    expect(problemPlace("/ring/2/board")).toBe("screen");
    expect(problemPlace("/board")).toBe("screen");
    expect(problemPlace("/overview")).toBe("screen");
    expect(problemPlace("/sign-in")).toBe("other");
    expect(problemPlace("/")).toBe("other");
  });

  it("does not take a longer word for a screen", () => {
    expect(problemPlace("/boarding")).toBe("other");
    expect(problemPlace("/desktop")).toBe("other");
  });

  it("says the wait the screen really uses", () => {
    expect(PROBLEM_TEXT.screen).toContain(`every ${SCREEN_RETRY_MS / 1000} seconds`);
  });
});
