// What the scorekeeper page shows from the server's last picture plus the
// entries still waiting on the device. This is what keeps a ring working
// with no connection.
import { describe, expect, it } from "vitest";
import type { RingSnapshot, WireEntry } from "./ring-types";
import { buildRingView, mergeEntries } from "./ring-view";
import { DEFAULT_RULESET } from "./scoring/bundled";
import type { LogEntry } from "./scoring/score";

const fighter = (name: string) => ({ name, club: "" });

function snapshot(entriesByMatch: Record<string, LogEntry[]> = {}): RingSnapshot {
  const match = (id: string, red: string, blue: string) => ({
    id,
    division: "Open",
    ruleSetId: "rules",
    recording: "priority" as const,
    red: fighter(red),
    blue: fighter(blue),
    entries: entriesByMatch[id] ?? [],
  });
  return {
    serverNow: 1_000_000,
    tournamentName: "Test",
    ringNumber: 1,
    ruleSets: { rules: DEFAULT_RULESET },
    matches: [match("m1", "A", "B"), match("m2", "C", "D"), match("m3", "E", "F")],
    waitingCount: 3,
    lastResult: null,
  };
}

let counter = 0;
const waiting = (matchId: string, entry: Record<string, unknown>): WireEntry =>
  ({ id: `w${++counter}`, matchId, clockMs: 0, createdAt: 5_000, ...entry }) as WireEntry;

describe("the scorekeeper's view of the ring", () => {
  it("shows nothing before the first picture arrives", () => {
    expect(buildRingView(null, [], 0)).toEqual({ current: null, upcoming: [], skipped: [], resting: [], onDeck: null, afterThat: null, finishedHere: 0 });
  });

  it("shows the first match and the ones after it", () => {
    const view = buildRingView(snapshot(), [], 0);
    expect(view.current?.match.id).toBe("m1");
    expect(view.upcoming.map((match) => match.id)).toEqual(["m2", "m3"]);
  });

  it("scores entries that are still waiting to be sent", () => {
    const view = buildRingView(snapshot(), [waiting("m1", { kind: "hit", side: "red", categoryId: "high" })], 0);
    expect(view.current?.state.score).toEqual({ red: 3, blue: 0 });
  });

  it("does not count an entry twice when the server already has it", () => {
    const pending = waiting("m1", { kind: "hit", side: "red", categoryId: "high" });
    const { matchId: _matchId, createdAt: _createdAt, ...stored } = pending;
    void _matchId;
    void _createdAt;
    const view = buildRingView(snapshot({ m1: [stored as LogEntry] }), [pending], 0);
    expect(view.current?.entries).toHaveLength(1);
    expect(view.current?.state.score).toEqual({ red: 3, blue: 0 });
  });

  it("puts waiting entries after the ones the server has, in the order they were made", () => {
    const stored: LogEntry = { id: "s1", kind: "hit", side: "blue", categoryId: "low", clockMs: 0 };
    const first = waiting("m1", { kind: "hit", side: "red", categoryId: "high" });
    const second = waiting("m1", { kind: "undo", undoesId: first.id });
    const view = buildRingView(snapshot({ m1: [stored] }), [first, second], 0);
    expect(view.current?.entries.map((entry) => entry.id)).toEqual(["s1", first.id, second.id]);
    expect(view.current?.state.score).toEqual({ red: 0, blue: 1 });
  });

  it("moves on to the next match when a result is confirmed while offline", () => {
    const pending = [
      waiting("m1", { kind: "hit", side: "red", categoryId: "high" }),
      waiting("m1", { kind: "result" }),
      waiting("m2", { kind: "clock_start" }),
      waiting("m2", { kind: "hit", side: "blue", categoryId: "low" }),
    ];
    const view = buildRingView(snapshot(), pending, 0);
    expect(view.finishedHere).toBe(1);
    expect(view.current?.match.id).toBe("m2");
    expect(view.current?.state.score).toEqual({ red: 0, blue: 1 });
    expect(view.upcoming.map((match) => match.id)).toEqual(["m3"]);
  });

  it("has no match once every one it knows about is finished", () => {
    const pending = ["m1", "m2", "m3"].map((matchId) => waiting(matchId, { kind: "result" }));
    const view = buildRingView(snapshot(), pending, 0);
    expect(view.current).toBeNull();
    expect(view.finishedHere).toBe(3);
  });

  it("shows a match again after the organiser reopens it", () => {
    const record: LogEntry[] = [
      { id: "s1", kind: "hit", side: "red", categoryId: "high", clockMs: 0 },
      { id: "s2", kind: "result", clockMs: 0 },
      { id: "s3", kind: "reopen", clockMs: 0 },
    ];
    const view = buildRingView(snapshot({ m1: record }), [], 0);
    expect(view.current?.match.id).toBe("m1");
    expect(view.current?.state.confirmed).toBe(false);
    expect(view.current?.state.score).toEqual({ red: 3, blue: 0 });
  });
});

describe("keeping the clock in step across two clocks", () => {
  it("turns the server's times into this device's times, and uses the device's own for waiting entries", () => {
    const stored: LogEntry = { id: "s1", kind: "clock_stop", clockMs: 10_000, at: 2_000_000 };
    const pending = waiting("m1", { kind: "clock_start", clockMs: 10_000 });
    // The server's clock is 400 seconds ahead of this device's.
    const merged = mergeEntries(snapshot({ m1: [stored] }).matches[0], [pending], 400_000);
    expect(merged[0].at).toBe(1_600_000);
    expect(merged[1].at).toBe(5_000);
  });

  it("runs a clock that was started offline from the moment it was started", () => {
    const view = buildRingView(snapshot(), [waiting("m1", { kind: "clock_start", clockMs: 0 })], 0);
    expect(view.current?.state.clock).toEqual({ running: true, elapsedMs: 0, anchorAt: 5_000 });
  });
});

describe("a fighter who is busy on another ring", () => {
  const busy = { side: "red" as const, name: "Rowan Pike", ringNumber: 2 };
  const withBusy = (ids: string[]): RingSnapshot => {
    const base = snapshot();
    return { ...base, matches: base.matches.map((match) => (ids.includes(match.id) ? { ...match, busy } : match)) };
  };

  it("passes over the match and offers the next one that can start", () => {
    const view = buildRingView(withBusy(["m1"]), [], 0);
    expect(view.current?.match.id).toBe("m2");
    expect(view.skipped).toEqual([{ match: expect.objectContaining({ id: "m1" }), busy }]);
  });

  it("keeps the skipped match in its place in the list", () => {
    const view = buildRingView(withBusy(["m1"]), [], 0);
    expect(view.upcoming.map((match) => match.id)).toEqual(["m1", "m3"]);
  });

  it("brings it back when the server says the fighter is free", () => {
    expect(buildRingView(withBusy(["m1"]), [], 0).current?.match.id).toBe("m2");
    const view = buildRingView(snapshot(), [], 0);
    expect(view.current?.match.id).toBe("m1");
    expect(view.skipped).toEqual([]);
  });

  it("stays on the offered match once it has started here, even before the server knows", () => {
    const pending = [waiting("m2", { kind: "clock_start" })];
    // The fighter is free again, but this ring is in the middle of m2.
    const view = buildRingView(snapshot(), pending, 0);
    expect(view.current?.match.id).toBe("m2");
    expect(view.upcoming.map((match) => match.id)).toEqual(["m1", "m3"]);
  });

  it("offers nothing while every match it knows needs a busy fighter", () => {
    const view = buildRingView(withBusy(["m1", "m2", "m3"]), [], 0);
    expect(view.current).toBeNull();
    expect(view.skipped.map((item) => item.match.id)).toEqual(["m1", "m2", "m3"]);
  });

  it("offers the first of them when offline, because it can no longer learn they are free", () => {
    const view = buildRingView(withBusy(["m1", "m2", "m3"]), [], 0, { offline: true });
    expect(view.current?.match.id).toBe("m1");
    // The page still knows who it was told about, to warn the scorekeeper.
    expect(view.current?.match.busy).toEqual(busy);
  });

  it("keeps passing over while offline as long as another match can start", () => {
    const view = buildRingView(withBusy(["m1"]), [], 0, { offline: true });
    expect(view.current?.match.id).toBe("m2");
  });

  it("reads a picture saved by an older version, which says nothing about busy fighters", () => {
    const old = snapshot();
    for (const match of old.matches) delete (match as { busy?: unknown }).busy;
    expect(buildRingView(old, [], 0).current?.match.id).toBe("m1");
  });
});

describe("a final call on the scorekeeper's screen", () => {
  it("shows a call that is still waiting to be sent, without starting the match", () => {
    const view = buildRingView(snapshot(), [waiting("m1", { kind: "call_start", side: "blue" })], 0);
    expect(view.current?.match.id).toBe("m1");
    expect(view.current?.state.call).toMatchObject({ side: "blue", at: 5_000 });
    expect(view.current?.state.started).toBe(false);
  });

  it("comes back the same after the page is reloaded", () => {
    // After a reload the page has only what it saved: the server's last
    // picture and the entries still waiting. Both are plain JSON.
    const saved = JSON.parse(JSON.stringify({ snapshot: snapshot(), pending: [waiting("m1", { kind: "call_start", side: "red" })] }));
    const view = buildRingView(saved.snapshot, saved.pending, 0);
    expect(view.current?.state.call).toMatchObject({ side: "red", at: 5_000 });
  });

  it("counts down from when the server says the call began, on this device's clock", () => {
    const stored: LogEntry = { id: "c1", kind: "call_start", side: "red", clockMs: 0, at: 2_000_000 };
    // The server's clock is 400 seconds ahead of this device's.
    const view = buildRingView(snapshot({ m1: [stored] }), [], 400_000);
    expect(view.current?.state.call?.at).toBe(1_600_000);
  });

  it("goes away when the call is cancelled, and the match is still the one on", () => {
    const pending = [waiting("m1", { kind: "call_start", side: "red" }), waiting("m1", { kind: "call_end" })];
    const view = buildRingView(snapshot(), pending, 0);
    expect(view.current?.match.id).toBe("m1");
    expect(view.current?.state.call).toBeNull();
  });

  it("moves on to the next match once the forfeit is confirmed", () => {
    const pending = [waiting("m1", { kind: "call_start", side: "red" }), waiting("m1", { kind: "result", ending: "forfeit", side: "red" })];
    const view = buildRingView(snapshot(), pending, 0);
    expect(view.finishedHere).toBe(1);
    expect(view.current?.match.id).toBe("m2");
  });
});

describe("who the scorekeeper calls up next", () => {
  const busy = { side: "red" as const, name: "Rowan Pike", ringNumber: 2 };

  it("is the next match on deck, and the one after that", () => {
    const view = buildRingView(snapshot(), [], 0);
    expect(view.current?.match.id).toBe("m1");
    expect(view.onDeck?.id).toBe("m2");
    expect(view.afterThat?.id).toBe("m3");
  });

  it("moves on as soon as a result is confirmed on this device, before the server has heard", () => {
    const pending = [waiting("m1", { kind: "clock_start" }), waiting("m1", { kind: "result" })];
    const view = buildRingView(snapshot(), pending, 0);
    expect(view.current?.match.id).toBe("m2");
    expect(view.onDeck?.id).toBe("m3");
    expect(view.afterThat).toBeNull();
  });

  it("does not put a pair on deck while one of them is busy on another ring", () => {
    const picture = snapshot();
    picture.matches[1].busy = busy;
    const view = buildRingView(picture, [], 0);
    expect(view.current?.match.id).toBe("m1");
    expect(view.onDeck?.id).toBe("m3");
    expect(view.afterThat).toBeNull();
    // The pair that is waiting is still in the list, with the reason.
    expect(view.upcoming.find((match) => match.id === "m2")?.busy).toEqual(busy);
  });

  it("has nobody on deck when the current match is the last", () => {
    const picture = snapshot();
    picture.matches = picture.matches.slice(0, 1);
    const view = buildRingView(picture, [], 0);
    expect(view.current?.match.id).toBe("m1");
    expect(view.onDeck).toBeNull();
    expect(view.afterThat).toBeNull();
    expect(view.upcoming).toEqual([]);
  });

  it("has nobody on deck when the ring has no matches at all", () => {
    const picture = snapshot();
    picture.matches = [];
    expect(buildRingView(picture, [], 0)).toMatchObject({ current: null, onDeck: null, afterThat: null });
  });

  it("carries the pool or bracket round with each match", () => {
    const picture = snapshot();
    picture.matches[1].stage = "Pool B";
    expect(buildRingView(picture, [], 0).onDeck?.stage).toBe("Pool B");
  });
});
