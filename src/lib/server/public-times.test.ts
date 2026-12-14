// Rough times on the live page: about when each waiting match may start,
// from the day planner, never for the match on deck, and the planner kept
// between pictures so a hall full of phones does not run it again and
// again. The last test times a big made-up event.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { clockAt, eventZone } from "@/lib/event-days";
import { publicMoment } from "@/lib/schedule";
import { freshThreeRings } from "@/test/helpers";
import { closeDb, type Db } from "./db";
import { addMadeUpFighters } from "./demo";
import { addDivision, updateSettings } from "./desk";
import { acceptDraw, makePoolMatches, previewDraw } from "./divisions";
import { plannedStarts } from "./planner";
import { TIMES_CACHE_MS, TIMES_MIN_MS, loadPublicState, publicTimesRuns } from "./public-state";
import { receiveEntries } from "./receive";

let db: Db;
let counter = 0;
const NOW = Date.UTC(2026, 10, 21, 10, 0, 0);

const entry = (matchId: string, kind: string, extra: object = {}) => ({
  id: `times-entry-${String(++counter).padStart(5, "0")}`,
  matchId,
  kind,
  clockMs: 0,
  createdAt: 9_000_000,
  ...extra,
});
const send = (ringNumber: number, entries: object[], at = NOW) => receiveEntries(db, { ringNumber, deviceId: null, sentAt: 9_000_000, entries, now: at });

beforeEach(async () => {
  db = await freshThreeRings();
});

afterAll(async () => {
  await closeDb();
});

async function zone(): Promise<string> {
  const tournament = await db.tournament.findUniqueOrThrow({ where: { id: "main" } });
  return eventZone(tournament.timeZone);
}

describe("rough times for the public", () => {
  it("gives waiting matches a time rounded down to five minutes, but never the match on deck", async () => {
    const state = await loadPublicState(db, NOW);
    const starts = await plannedStarts(db, NOW);
    const ring = state?.rings.find((item) => item.number === 1);
    expect(ring?.current?.id).toBe("demo-match-1");
    expect(ring?.current).not.toHaveProperty("about");
    const shown = ring?.waiting.filter((match) => match.about) ?? [];
    expect(shown.length).toBeGreaterThan(0);
    const here = await zone();
    for (const match of ring?.waiting ?? []) {
      const at = starts.get(match.id) as number;
      const expected = publicMoment(at) > NOW ? clockAt(publicMoment(at), here) : undefined;
      expect(match.about).toBe(expected);
      // A time that has come round already is "soon", never left blank.
      expect(match.soon).toBe(at !== undefined && expected === undefined ? true : undefined);
      // The event's clock: 12-hour with am and pm unless it chose 24-hour.
      if (match.about) expect(match.about).toMatch(/^\d{1,2}:\d[05] [ap]m$/);
    }
  });

  it("leaves the time off the first match free to start while a ring is fighting", async () => {
    await send(1, [entry("demo-match-1", "clock_start")]);
    const state = await loadPublicState(db, NOW + 1000);
    const ring = state?.rings.find((item) => item.number === 1);
    expect(ring?.current?.started).toBe(true);
    const deck = ring?.waiting.find((match) => match.waitingFor === null);
    expect(deck).toBeDefined();
    expect(deck?.about).toBeUndefined();
  });

  it("runs the planner again only when the rings' lists change, at most every 15 seconds, or after a minute", async () => {
    const step = TIMES_MIN_MS + 1000;
    const before = publicTimesRuns();
    await loadPublicState(db, NOW);
    await loadPublicState(db, NOW + 1000);
    expect(publicTimesRuns()).toBe(before + 1);
    // A match starting changes the lists, but not more often than every
    // 15 seconds.
    await send(1, [entry("demo-match-1", "clock_start")]);
    await loadPublicState(db, NOW + 2000);
    expect(publicTimesRuns()).toBe(before + 1);
    await loadPublicState(db, NOW + step);
    expect(publicTimesRuns()).toBe(before + 2);
    // A hit does not change them.
    await send(1, [entry("demo-match-1", "hit", { side: "red", categoryId: "high", clockMs: 5_000 })]);
    await loadPublicState(db, NOW + 2 * step);
    expect(publicTimesRuns()).toBe(before + 2);
    // The result does.
    await send(1, [entry("demo-match-1", "clock_stop", { clockMs: 20_000 }), entry("demo-match-1", "result", { clockMs: 20_000 })]);
    expect((await db.match.findUniqueOrThrow({ where: { id: "demo-match-1" } })).status).toBe("finished");
    await loadPublicState(db, NOW + 3 * step);
    expect(publicTimesRuns()).toBe(before + 3);
    // And so does the clock moving on.
    await loadPublicState(db, NOW + 3 * step + TIMES_CACHE_MS);
    expect(publicTimesRuns()).toBe(before + 4);
  });

  // About 900 waiting matches: the public picture's own reading of the
  // rings stops at SQLite's limit on query values somewhere above 1,000
  // waiting matches (see docs/ROADMAP.md), with or without the times.
  it("stays quick for a big event: twelve rings, about 400 fighters and 900 pool matches", { timeout: 300_000 }, async () => {
    await updateSettings(db, { ringCount: 12 });
    const ruleSet = await db.ruleSet.findFirstOrThrow();
    const ids: string[] = [];
    for (const name of ["Made-up longsword", "Made-up rapier", "Made-up sabre"]) {
      ids.push(await addDivision(db, { name, ruleSetId: ruleSet.id, drawNeedsCheckIn: false, format: "poolsOnly" }));
    }
    // People in one division, and some in two, so the planner has clashes
    // to work round.
    await addMadeUpFighters(db, { count: 110, divisionIds: [ids[0]], ready: true }, () => 0.1);
    await addMadeUpFighters(db, { count: 90, divisionIds: [ids[1]], ready: true }, () => 0.3);
    await addMadeUpFighters(db, { count: 70, divisionIds: [ids[2]], ready: true }, () => 0.5);
    await addMadeUpFighters(db, { count: 50, divisionIds: [ids[0], ids[1]], ready: true }, () => 0.7);
    for (const id of ids) {
      const preview = await previewDraw(db, id, { poolSize: 6 });
      await acceptDraw(db, id, { poolCount: preview.pools.length, drawNumber: preview.drawNumber });
      await makePoolMatches(db, id);
    }
    const matches = await db.match.count({ where: { status: "queued" } });
    expect(matches).toBeGreaterThan(800);

    const time = async (at: number) => {
      const started = performance.now();
      const state = await loadPublicState(db, at);
      return { ms: performance.now() - started, state };
    };
    const runs = publicTimesRuns();
    const cold = await time(NOW);
    const warm = await time(NOW + 1000);
    const warmAgain = await time(NOW + 2000);
    expect(publicTimesRuns()).toBe(runs + 1);
    const timed = cold.state?.rings.flatMap((ring) => ring.waiting).filter((match) => match.about).length ?? 0;
    expect(timed).toBeGreaterThan(700);
    // Written down in docs/TESTING.md.
    console.log(`[times] ${matches} waiting matches on 12 rings: picture with the planner ${Math.round(cold.ms)} ms, kept ${Math.round(warm.ms)} ms and ${Math.round(warmAgain.ms)} ms`);
    expect(Math.min(warm.ms, warmAgain.ms)).toBeLessThan(cold.ms);
  });
});
