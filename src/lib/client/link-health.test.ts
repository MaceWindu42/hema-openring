import { describe, expect, it } from "vitest";
import { freshLink, linkAnswered, linkFailed, linkSent, linkStatus, offlineAfterMs } from "./link-health";

const T = 1_000_000;

describe("how a screen describes its connection", () => {
  it("is connecting until the first answer, and online once it comes quickly", () => {
    let facts = freshLink(T);
    expect(linkStatus(facts, T + 500)).toBe("connecting");
    facts = linkSent(facts, T);
    facts = linkAnswered(facts, T + 200);
    expect(linkStatus(facts, T + 300)).toBe("online");
  });

  it("says slow, not offline, while one request has waited more than 3 seconds", () => {
    let facts = linkAnswered(linkSent(freshLink(T), T), T + 100);
    facts = linkSent(facts, T + 2000);
    expect(linkStatus(facts, T + 4900)).toBe("online");
    expect(linkStatus(facts, T + 5100)).toBe("slow");
    expect(linkStatus(facts, T + 9000)).toBe("slow");
    // Still nothing after 10 seconds without an answer: offline.
    expect(linkStatus(facts, T + 10_100)).toBe("offline");
  });

  it("stays slow after an answer that took more than 3 seconds, until a quick one", () => {
    let facts = linkAnswered(linkSent(freshLink(T), T), T + 4000);
    expect(linkStatus(facts, T + 4100)).toBe("slow");
    facts = linkAnswered(linkSent(facts, T + 6000), T + 6100);
    expect(linkStatus(facts, T + 6200)).toBe("online");
  });

  it("says slow after one or two lost requests, and offline after three in a row", () => {
    let facts = linkAnswered(linkSent(freshLink(T), T), T + 100);
    facts = linkFailed(linkSent(facts, T + 1000));
    expect(linkStatus(facts, T + 1100)).toBe("slow");
    facts = linkFailed(linkSent(facts, T + 2000));
    expect(linkStatus(facts, T + 2100)).toBe("slow");
    facts = linkFailed(linkSent(facts, T + 3000));
    expect(linkStatus(facts, T + 3100)).toBe("offline");
    // One answer puts it right at once.
    facts = linkAnswered(linkSent(facts, T + 4000), T + 4100);
    expect(linkStatus(facts, T + 4200)).toBe("online");
  });

  it("gives a screen that asks less often longer before it is offline", () => {
    expect(offlineAfterMs(2000, 8000)).toBe(12_000);
    expect(offlineAfterMs(1000, 8000)).toBe(10_000);
    expect(offlineAfterMs(15_000, 8000)).toBe(38_000);
    const facts = linkAnswered(linkSent(freshLink(T), T), T + 100);
    expect(linkStatus(facts, T + 20_000, offlineAfterMs(15_000, 8000))).toBe("online");
    expect(linkStatus(facts, T + 40_000, offlineAfterMs(15_000, 8000))).toBe("offline");
  });

  it("is offline when the server never answers at all", () => {
    expect(linkStatus(freshLink(T), T + 10_000)).toBe("offline");
  });
});
