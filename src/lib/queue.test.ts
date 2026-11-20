// Which match a ring works on: the listed order, except that a match is
// passed over while one of its fighters is in a live match on another ring.
import { describe, expect, it } from "vitest";
import { busyFighter, noCallText, pickCurrent, pickOnDeck, waitingForText, type Busy, type QueueEntry } from "./queue";

const busy = (name = "Rowan Pike", ringNumber = 2): Busy => ({ side: "red", name, ringNumber });
const waiting = (id: string, blocked: Busy | null = null): QueueEntry => ({ id, started: false, busy: blocked });
const underWay = (id: string): QueueEntry => ({ id, started: true, busy: null });

describe("choosing the match a ring is on", () => {
  it("takes the first match in the list when everyone is free", () => {
    expect(pickCurrent([waiting("a"), waiting("b"), waiting("c")])).toEqual({ currentId: "a", skippedIds: [] });
  });

  it("has nothing to offer for an empty list", () => {
    expect(pickCurrent([])).toEqual({ currentId: null, skippedIds: [] });
  });

  it("passes over a match whose fighter is busy and offers the next one that can start", () => {
    expect(pickCurrent([waiting("a", busy()), waiting("b"), waiting("c")])).toEqual({ currentId: "b", skippedIds: ["a"] });
  });

  it("passes over several in a row", () => {
    const pick = pickCurrent([waiting("a", busy()), waiting("b", busy("Ines Carvalho", 3)), waiting("c"), waiting("d")]);
    expect(pick).toEqual({ currentId: "c", skippedIds: ["a", "b"] });
  });

  it("only counts matches ahead of the offered one as passed over", () => {
    expect(pickCurrent([waiting("a"), waiting("b", busy())])).toEqual({ currentId: "a", skippedIds: [] });
  });

  it("brings the skipped match straight back once its fighters are free", () => {
    const blocked = [waiting("a", busy()), waiting("b"), waiting("c")];
    expect(pickCurrent(blocked).currentId).toBe("b");
    // The other ring confirms its result: nothing is busy any more.
    const free = blocked.map((match) => ({ ...match, busy: null }));
    expect(pickCurrent(free)).toEqual({ currentId: "a", skippedIds: [] });
  });

  it("keeps a match that has started as the one the ring is on, whatever its place in the list", () => {
    // The ring started "b" while "a" was passed over. "a" is free again,
    // but "b" is under way and must be finished first.
    expect(pickCurrent([waiting("a"), underWay("b"), waiting("c")])).toEqual({ currentId: "b", skippedIds: [] });
  });

  it("offers nothing when every waiting match needs a busy fighter", () => {
    expect(pickCurrent([waiting("a", busy()), waiting("b", busy())])).toEqual({ currentId: null, skippedIds: ["a", "b"] });
  });

  it("offers the first match anyway when the screen is offline and nothing else is left", () => {
    // It cannot learn that the fighter is free, so it must not leave the
    // ring stuck. While other matches can start, it still passes over.
    expect(pickCurrent([waiting("a", busy()), waiting("b", busy())], { offline: true })).toEqual({ currentId: "a", skippedIds: [] });
    expect(pickCurrent([waiting("a", busy()), waiting("b")], { offline: true })).toEqual({ currentId: "b", skippedIds: ["a"] });
  });
});

describe("who is busy", () => {
  const match = { red: { id: "p1", name: "Aldous Venn" }, blue: { id: "p2", name: "Marit Solberg" } };

  it("finds nobody when neither fighter is in a live match", () => {
    expect(busyFighter(match, 1, new Map())).toBeNull();
    expect(busyFighter(match, 1, new Map([["p9", [2]]]))).toBeNull();
  });

  it("names the fighter and the ring they are on", () => {
    expect(busyFighter(match, 1, new Map([["p2", [3]]]))).toEqual({ side: "blue", name: "Marit Solberg", ringNumber: 3 });
    expect(busyFighter(match, 1, new Map([["p1", [2]]]))).toEqual({ side: "red", name: "Aldous Venn", ringNumber: 2 });
  });

  it("does not count a live match on the same ring", () => {
    expect(busyFighter(match, 1, new Map([["p1", [1]]]))).toBeNull();
  });

  it("says it in plain words", () => {
    expect(waitingForText({ name: "J. Rivera", ringNumber: 2 })).toBe("Waiting for J. Rivera, fighting on ring 2");
    expect(noCallText({ name: "J. Rivera", ringNumber: 2 })).toMatch(/^J\. Rivera is fighting on ring 2, so no call was made\./);
  });
});

describe("who is on deck", () => {
  const ids = (list: QueueEntry[]) => list.map((match) => match.id);

  it("is the next two matches in the list after the one the ring is on", () => {
    const queue = [underWay("a"), waiting("b"), waiting("c"), waiting("d")];
    expect(ids(pickOnDeck(queue, "a"))).toEqual(["b", "c"]);
    expect(ids(pickOnDeck(queue, "a", 1))).toEqual(["b"]);
  });

  it("counts from the match that is up next when the ring is between matches", () => {
    const queue = [waiting("a"), waiting("b"), waiting("c")];
    expect(ids(pickOnDeck(queue, pickCurrent(queue).currentId))).toEqual(["b", "c"]);
  });

  it("never names a pair that is being passed over because a fighter is busy on another ring", () => {
    const queue = [underWay("a"), waiting("b", busy()), waiting("c"), waiting("d", busy("Ines Carvalho", 3)), waiting("e")];
    expect(ids(pickOnDeck(queue, "a"))).toEqual(["c", "e"]);
  });

  it("names a match listed ahead of the current one once its fighters are free again", () => {
    // "a" was passed over earlier, so the ring is on "b". With everyone
    // free, "a" is the next match the ring will start.
    const queue = [waiting("a"), underWay("b"), waiting("c")];
    expect(pickCurrent(queue).currentId).toBe("b");
    expect(ids(pickOnDeck(queue, "b"))).toEqual(["a", "c"]);
  });

  it("is nobody when the list is empty, or holds only the current match", () => {
    expect(pickOnDeck([], null)).toEqual([]);
    expect(pickOnDeck([underWay("a")], "a")).toEqual([]);
    expect(pickOnDeck([waiting("a")], "a")).toEqual([]);
  });

  it("is nobody when every other match is waiting for a busy fighter", () => {
    expect(pickOnDeck([underWay("a"), waiting("b", busy()), waiting("c", busy())], "a")).toEqual([]);
  });

  it("gives one match when only one can follow", () => {
    expect(ids(pickOnDeck([underWay("a"), waiting("b", busy()), waiting("c")], "a"))).toEqual(["c"]);
  });

  it("leaves out a second match that has somehow started", () => {
    expect(ids(pickOnDeck([underWay("a"), underWay("b"), waiting("c")], "a"))).toEqual(["c"]);
  });
});
