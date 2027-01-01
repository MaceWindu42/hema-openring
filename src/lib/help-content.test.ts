// The desk's Help: the stages of an event and the three role cards.
import { describe, expect, it } from "vitest";
import { ROLE_CARDS, STAGES, TASKS, WORDS } from "./help-content";

describe("how a tournament runs", () => {
  it("has the seven stages in order, each with who and where", () => {
    expect(STAGES.map((stage) => stage.title)).toEqual(["Set up", "People", "Schedule", "Check-in", "Pools", "Bracket", "Results"]);
    for (const stage of STAGES) {
      expect(stage.who.length).toBeGreaterThan(0);
      expect(stage.where.every((place) => place.href.startsWith("/desk"))).toBe(true);
    }
  });
});

describe("what do you want to do", () => {
  it("answers each with a desk page, and explains the words", () => {
    expect(TASKS.length).toBe(10);
    expect(TASKS.every((task) => task.href.startsWith("/desk"))).toBe(true);
    for (const word of ["Division", "Pool", "Bracket", "Seed", "Bye", "Afterblow", "Double", "Ring-out", "Rule set", "Round robin", "Event code", "Scorekeeper", "Scoreboard", "Ring station"]) {
      expect(WORDS.map((item) => item.word)).toContain(word);
    }
    expect(JSON.stringify({ TASKS, WORDS })).not.toMatch(/[\u2013\u2014]/);
  });
});

describe("the role cards", () => {
  it("has one card for each job, with numbered steps and what to do when something goes wrong", () => {
    expect(ROLE_CARDS.map((card) => card.title)).toEqual(["Door and check-in volunteer", "Ring scorekeeper", "Desk organiser"]);
    for (const card of ROLE_CARDS) {
      // Short enough for one printed page.
      expect(card.steps.length).toBeGreaterThanOrEqual(4);
      expect(card.steps.length).toBeLessThanOrEqual(8);
      expect(card.trouble.length).toBeGreaterThanOrEqual(3);
    }
  });

  it("never uses a long dash", () => {
    expect(JSON.stringify({ STAGES, ROLE_CARDS })).not.toMatch(/[–—]/);
  });
});
