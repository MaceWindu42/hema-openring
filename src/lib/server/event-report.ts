// Works out the event report for the developers (see src/lib/event-report.ts)
// from the data file and the server's own counts. Read-only: it changes
// nothing and sends nothing. Only the organiser's browser sends it, and only
// when they choose to.
//
// Every field is built here by hand from counts, fixed lists and lengths of
// time. Never copy a row, a name, a note or a date into it: a test lists
// every field it may hold and plants names, codes and addresses that must
// not come out (event-report.test.ts).
import fs from "node:fs";
import os from "node:os";
import { APP_VERSION } from "@/lib/app";
import { REPORT_FORMAT, GUIDE_STEP_WORDS, minutesSpread, type DivisionReport, type EventReport } from "@/lib/event-report";
import { dayNumber, divisionDays, matchDayId } from "@/lib/event-days";
import { gearAtRingOf } from "@/lib/gear-at-ring";
import { readGuideState } from "@/lib/guide";
import { BUNDLED_RULESETS } from "@/lib/scoring/bundled";
import { formatOf, hasBracket } from "@/lib/tournament/formats";
import type { Db } from "./db";
import { loadDays } from "./days";
import { TOURNAMENT_ID } from "./desk";
import { describeBrowser } from "./devices";
import { HttpError } from "./http";
import { REAL_DIVISION, REAL_ENTRY, REAL_MATCH, REAL_PERSON } from "./rehearsal-filter";
import { recordingLevelFor, rulesFromConfig } from "./ring-state";
import { storageHealth, storageSinceStart } from "./storage-health";
import { listStations, updatesAvailable } from "./updates";
import { usageSnapshot } from "./usage-counts";
import { linkReady, loadLink } from "./website-link/settings";

// An entry that took longer than this to reach the server waited on the
// screen, as after a dropped connection (the same as "fresh" in receive.ts).
const WAITED_MS = 20_000;

// How the server runs, as far as the app can tell.
function runsOn(): string {
  if (updatesAvailable()) return "server stick";
  try {
    if (fs.existsSync("/.dockerenv")) return "Docker";
  } catch {
    // Not knowing is the same as not Docker.
  }
  return "Node.js";
}

const tenth = (value: number) => Math.round(value * 10) / 10;
const minutes = (ms: number) => Math.round(ms / 60_000);

// A bundled rule set by its name and version; anything else, including an
// imported file that shares a bundled one's name, is "custom".
function ruleSetWords(row: { builtIn: boolean; key: string; version: number }): string {
  const bundled = row.builtIn ? BUNDLED_RULESETS.find((rules) => rules.id === row.key) : undefined;
  return bundled ? `${bundled.name}, version ${row.version}` : "custom";
}

// From the first of some matches starting to the last finishing, in minutes.
function span(rows: readonly { startedAt: Date | null; finishedAt: Date | null }[]): number | null {
  const starts = rows.map((row) => row.startedAt?.getTime()).filter((value): value is number => value !== undefined);
  const ends = rows.map((row) => row.finishedAt?.getTime()).filter((value): value is number => value !== undefined);
  if (starts.length === 0 || ends.length === 0) return null;
  const length = Math.max(...ends) - Math.min(...starts);
  return length >= 0 ? minutes(length) : null;
}

const lengthOf = (row: { startedAt: Date | null; finishedAt: Date | null }) =>
  row.startedAt && row.finishedAt ? row.finishedAt.getTime() - row.startedAt.getTime() : null;

const counted = <T extends string>(values: readonly T[]) => {
  const counts = new Map<T, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
};

export async function loadEventReport(db: Db, now = Date.now()): Promise<EventReport> {
  const tournament = await db.tournament.findUnique({ where: { id: TOURNAMENT_ID } });
  if (!tournament) throw new HttpError(409, "The event has not been set up yet.");
  const [days, events, matches, entries, exchanges, gearFails, devices, link, peopleCount] = await Promise.all([
    loadDays(db, now),
    // The rehearsal is left out (see rehearsal-filter.ts): its practice
    // matches say nothing about how the event ran.
    db.event.findMany({
      where: { tournamentId: TOURNAMENT_ID, ...REAL_DIVISION },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        format: true,
        bracketType: true,
        bracketSize: true,
        bronzeMatch: true,
        recordingLevel: true,
        gearAtRing: true,
        dayId: true,
        bracketDayId: true,
        finalAt: true,
        isDemo: true,
        ruleSet: { select: { builtIn: true, key: true, version: true, config: true } },
      },
    }),
    db.match.findMany({ where: REAL_MATCH, select: { eventId: true, stage: true, status: true, startedAt: true, finishedAt: true, endReason: true, isDemo: true } }),
    db.entry.findMany({ where: REAL_ENTRY, select: { eventId: true, status: true, poolId: true } }),
    db.exchange.findMany({ where: { match: REAL_MATCH }, select: { kind: true, occurredAt: true, receivedAt: true } }),
    db.gearCheck.count({ where: { result: { in: ["noSticker", "ringFailed"] }, entry: REAL_ENTRY } }),
    db.device.findMany({ select: { role: true, userAgent: true } }),
    loadLink(db),
    db.person.count({ where: { tournamentId: TOURNAMENT_ID, ...REAL_PERSON, entries: { some: { status: "entered" } } } }),
  ]);

  const dayOf = (dayId: string) => Math.max(1, dayNumber(days, dayId));
  const ownDays = new Map(events.map((event) => [event.id, divisionDays(event, days)]));
  const staged = matches.filter((match) => match.stage !== null);
  const finished = staged.filter((match) => match.status === "finished");
  // Every finished match, those added by hand too (rehearsals and extras).
  const allFinished = matches.filter((match) => match.status === "finished");
  const timed = (rows: typeof matches) => rows.map(lengthOf).filter((value): value is number => value !== null && value > 0);

  const divisions: DivisionReport[] = events.map((event, index) => {
    const own = staged.filter((match) => match.eventId === event.id);
    const ownEntries = entries.filter((entry) => entry.eventId === event.id);
    const pools = new Map<string, number>();
    for (const entry of ownEntries) if (entry.poolId && entry.status === "entered") pools.set(entry.poolId, (pools.get(entry.poolId) ?? 0) + 1);
    const format = formatOf(event.format);
    const bracket = !hasBracket(format) ? "none" : event.bracketType === "double" ? "double" : "single";
    const gear = gearAtRingOf(event.gearAtRing);
    return {
      number: index + 1,
      day: dayOf((ownDays.get(event.id) ?? divisionDays(event, days)).dayId),
      format,
      bracket,
      bracketSize: bracket === "none" ? null : event.bracketSize,
      bronzeMatch: bracket === "single" && event.bronzeMatch,
      ruleSet: ruleSetWords(event.ruleSet),
      recordingLevel: recordingLevelFor(event.recordingLevel, rulesFromConfig(event.ruleSet.config)),
      gearCheck: gear === "none" ? "door" : gear,
      people: ownEntries.filter((entry) => entry.status === "entered").length,
      withdrawn: ownEntries.filter((entry) => entry.status !== "entered").length,
      pools: pools.size,
      poolSizes: [...pools.values()].sort((a, b) => b - a),
      matchesFinished: own.filter((match) => match.status === "finished").length,
      matchMinutes: minutesSpread(timed(own.filter((match) => match.status === "finished"))),
      poolMinutes: span(own.filter((match) => match.stage === "pool" || match.stage === "tiebreak")),
      bracketMinutes: span(own.filter((match) => match.stage === "bracket" || match.stage === "bronze")),
      finalPoolMinutes: span(own.filter((match) => match.stage === "finalPool" || match.stage === "finalTiebreak")),
      final: event.finalAt !== null,
    };
  });

  const byDay = new Map<number, typeof matches>();
  for (const match of finished) {
    const own = ownDays.get(match.eventId);
    if (!own) continue;
    const day = dayOf(matchDayId(match.stage, own));
    byDay.set(day, [...(byDay.get(day) ?? []), match]);
  }

  const fromScreens = exchanges.filter((row) => row.kind !== "reopen");
  const waits = fromScreens.map((row) => row.receivedAt.getTime() - row.occurredAt.getTime()).filter((wait) => wait > WAITED_MS);
  const kinds = (kind: string) => exchanges.filter((row) => row.kind === kind).length;

  const health = storageHealth();
  const since = storageSinceStart();
  const usage = usageSnapshot();
  const guide = readGuideState(tournament.guideState);
  const ownSteps = (ids: string[]) => ids.filter((id) => id in GUIDE_STEP_WORDS);
  const memory = process.memoryUsage();

  return {
    format: REPORT_FORMAT,
    version: APP_VERSION,
    server: {
      runsOn: runsOn(),
      system: `${os.platform()} ${os.arch()}`,
      processors: os.cpus().length,
      memoryGb: tenth(os.totalmem() / 1024 ** 3),
      appMemoryMb: Math.round(memory.rss / 1024 ** 2),
      upHours: tenth(process.uptime() / 3600),
    },
    storage: {
      now: health.writeMs === null ? "not measured" : health.storage,
      writeMs: health.writeMs,
      checks: since.checks,
      slowChecks: since.slowChecks,
      worstWriteMs: since.worstWriteMs,
      worstPauseMs: since.worstStallMs,
    },
    screens: {
      scorekeepers: devices.filter((device) => device.role === "ring").length,
      overviews: devices.filter((device) => device.role === "overview").length,
      notChosen: devices.filter((device) => device.role !== "ring" && device.role !== "overview").length,
      browsers: counted(devices.map((device) => describeBrowser(device.userAgent) || "unknown")).map(([kind, count]) => ({ kind, count })),
      ringStations: counted(listStations().map((station) => station.version)).map(([version, count]) => ({ version, count })),
    },
    event: {
      days: days.length,
      rings: tournament.ringCount,
      divisions: events.length,
      people: peopleCount,
      matchesFinished: finished.length,
      matchesByHand: allFinished.filter((match) => match.stage === null).length,
      madeUpData: events.some((event) => event.isDemo) || matches.some((match) => match.isDemo),
      restMinutes: tenth(tournament.restSeconds / 60),
      gearEachDay: tournament.gearEachDay,
      websiteLink: linkReady(link),
    },
    divisions,
    timing: {
      matchMinutes: minutesSpread(timed(allFinished)),
      days: [...byDay.entries()]
        .sort((a, b) => a[0] - b[0])
        .map(([day, rows]) => {
          const length = span(rows);
          return { day, matches: rows.length, firstToLastHours: length === null ? null : tenth(length / 60) };
        }),
    },
    endings: counted(allFinished.map((match) => match.endReason ?? "unknown"))
      .filter(([ending]) => /^[A-Za-z]{1,30}$/.test(ending))
      .map(([ending, count]) => ({ ending, count })),
    happenings: {
      penalties: kinds("penalty"),
      medicalHolds: kinds("hold_start"),
      finalCalls: kinds("call_start"),
      gearChecksFailedAtRing: gearFails,
    },
    connection: {
      entries: fromScreens.length,
      entriesWaited: waits.length,
      longestWaitSeconds: waits.length === 0 ? null : Math.round(Math.max(...waits) / 1000),
    },
    confusion: {
      undos: kinds("undo"),
      reopened: kinds("reopen"),
      clockCorrections: kinds("clock_set"),
      withdrawals: entries.filter((entry) => entry.status !== "entered").length,
      guideSkipped: ownSteps(guide.skipped),
      guideTicked: ownSteps(guide.ticked),
      helpOpens: usage.counts.helpOpens,
      wizardOpens: usage.counts.wizardOpens,
      wizardFinished: usage.counts.wizardFinished,
    },
    errors: usage.errors.slice(0, 20),
  };
}
