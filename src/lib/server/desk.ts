// What the organiser can do from the desk page: set the event up, manage
// fighters, divisions, matches and rule sets, and see the ring devices.
import { parseFighterCsv } from "@/lib/csv";
import { DEVICE_ONLINE_MS } from "@/lib/ring-types";
import { DEFAULT_RULESET } from "@/lib/scoring/bundled";
import { parseRuleSet, type RuleSet } from "@/lib/scoring/ruleset-schema";
import { computeMatchState } from "@/lib/scoring/score";
import { getTournament } from "./auth";
import type { Db, DbOrTx } from "./db";
import { HttpError } from "./http";
import { hashPassword } from "./password";
import { rulesFromConfig, toLogEntry } from "./ring-state";

export const MAX_RINGS = 12;
export const TOURNAMENT_ID = "main";

// Event codes are compared without regard to case or spaces.
export function normaliseCode(code: string): string {
  return code.replace(/\s+/g, "").toUpperCase();
}

export function checkCode(code: string): string {
  const tidy = normaliseCode(code);
  if (!/^[A-Z0-9]{4,12}$/.test(tidy)) {
    throw new HttpError(400, "The event code must be 4 to 12 letters or numbers.");
  }
  return tidy;
}

async function requireTournament(db: DbOrTx) {
  const tournament = await getTournament(db);
  if (!tournament) throw new HttpError(409, "The event has not been set up yet.");
  return tournament;
}

export async function defaultRuleSetRow(db: DbOrTx) {
  const row = await db.ruleSet.findUnique({
    where: { key_version: { key: DEFAULT_RULESET.id, version: DEFAULT_RULESET.version } },
  });
  if (!row) throw new Error("The bundled rule set is missing from the data file.");
  return row;
}

export async function ensureRings(db: DbOrTx, count: number): Promise<void> {
  for (let number = 1; number <= count; number++) {
    await db.ring.upsert({
      where: { tournamentId_number: { tournamentId: TOURNAMENT_ID, number } },
      create: { tournamentId: TOURNAMENT_ID, number },
      update: {},
    });
  }
}

// ---------------------------------------------------------------------------
// First-run setup
// ---------------------------------------------------------------------------

export interface SetupInput {
  eventName: string;
  organiserName: string;
  password: string;
  eventCode: string;
}

export async function setUpTournament(db: Db, input: SetupInput): Promise<{ staffId: string }> {
  const eventCode = checkCode(input.eventCode);
  const passwordHash = await hashPassword(input.password);
  return db.$transaction(async (tx) => {
    if (await getTournament(tx)) throw new HttpError(409, "This server has already been set up. Sign in instead.");
    await tx.tournament.create({
      data: { id: TOURNAMENT_ID, name: input.eventName, eventCode, ringCount: 1 },
    });
    await ensureRings(tx, 1);
    const rules = await defaultRuleSetRow(tx);
    await tx.event.create({ data: { tournamentId: TOURNAMENT_ID, name: "Open", ruleSetId: rules.id } });
    const staff = await tx.staff.create({ data: { name: input.organiserName, passwordHash } });
    return { staffId: staff.id };
  });
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

export async function updateSettings(
  db: Db,
  input: { name?: string; eventCode?: string; ringCount?: number },
): Promise<void> {
  await db.$transaction(async (tx) => {
    const tournament = await requireTournament(tx);
    const data: { name?: string; eventCode?: string; codeEpoch?: number; ringCount?: number } = {};
    if (input.name !== undefined) data.name = input.name;
    if (input.eventCode !== undefined) {
      const code = checkCode(input.eventCode);
      if (code !== tournament.eventCode) {
        data.eventCode = code;
        // Every device has to enter the new code.
        data.codeEpoch = tournament.codeEpoch + 1;
      }
    }
    if (input.ringCount !== undefined && input.ringCount !== tournament.ringCount) {
      if (input.ringCount < tournament.ringCount) {
        const waiting = await tx.match.findFirst({
          where: { status: "queued", ring: { number: { gt: input.ringCount } } },
          include: { ring: true },
        });
        if (waiting) {
          throw new HttpError(
            409,
            `Ring ${waiting.ring.number} still has matches waiting. Remove them or let them finish before taking the ring away.`,
          );
        }
      }
      await ensureRings(tx, input.ringCount);
      data.ringCount = input.ringCount;
    }
    if (Object.keys(data).length) await tx.tournament.update({ where: { id: TOURNAMENT_ID }, data });
  });
}

// ---------------------------------------------------------------------------
// Divisions (the Event model)
// ---------------------------------------------------------------------------

export async function addDivision(db: Db, input: { name: string; ruleSetId: string }): Promise<void> {
  await requireTournament(db);
  const rules = await db.ruleSet.findUnique({ where: { id: input.ruleSetId } });
  if (!rules) throw new HttpError(400, "Choose a rule set for the division.");
  const all = await db.event.findMany({ where: { tournamentId: TOURNAMENT_ID } });
  if (all.some((event) => event.name.toLowerCase() === input.name.toLowerCase())) {
    throw new HttpError(409, "There is already a division with that name.");
  }
  await db.event.create({ data: { tournamentId: TOURNAMENT_ID, name: input.name, ruleSetId: rules.id } });
}

// Changes a division's rule set. Matches that have not started follow the
// change. Matches that have started or finished keep the rules they used.
export async function setDivisionRuleSet(db: Db, eventId: string, ruleSetId: string): Promise<void> {
  await db.$transaction(async (tx) => {
    const [event, rules] = await Promise.all([
      tx.event.findUnique({ where: { id: eventId } }),
      tx.ruleSet.findUnique({ where: { id: ruleSetId } }),
    ]);
    if (!event) throw new HttpError(404, "That division no longer exists.");
    if (!rules) throw new HttpError(400, "That rule set no longer exists.");
    await tx.event.update({ where: { id: eventId }, data: { ruleSetId } });
    await tx.match.updateMany({
      where: { eventId, status: "queued", startedAt: null, exchanges: { none: {} } },
      data: { ruleSetId },
    });
  });
}

export async function removeDivision(db: Db, eventId: string): Promise<void> {
  const event = await db.event.findUnique({ where: { id: eventId }, include: { _count: { select: { matches: true } } } });
  if (!event) return;
  if (event._count.matches > 0) {
    throw new HttpError(409, "This division has matches, so it cannot be removed.");
  }
  await db.event.delete({ where: { id: eventId } });
}

// ---------------------------------------------------------------------------
// Fighters
// ---------------------------------------------------------------------------

const sameText = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export async function addFighter(db: Db, input: { name: string; club: string; eventId?: string | null }): Promise<void> {
  await requireTournament(db);
  const all = await db.fighter.findMany({ where: { tournamentId: TOURNAMENT_ID } });
  let fighter = all.find((row) => sameText(row.name, input.name) && sameText(row.club, input.club));
  if (fighter && !input.eventId) {
    throw new HttpError(409, "That fighter is already on the list.");
  }
  if (!fighter) {
    fighter = await db.fighter.create({ data: { tournamentId: TOURNAMENT_ID, name: input.name, club: input.club } });
  }
  if (input.eventId) {
    const event = await db.event.findUnique({ where: { id: input.eventId } });
    if (!event) throw new HttpError(400, "That division no longer exists.");
    await db.entry.upsert({
      where: { eventId_fighterId: { eventId: event.id, fighterId: fighter.id } },
      create: { eventId: event.id, fighterId: fighter.id },
      update: {},
    });
  }
}

export async function removeFighter(db: Db, fighterId: string): Promise<void> {
  const used = await db.match.count({ where: { OR: [{ redFighterId: fighterId }, { blueFighterId: fighterId }] } });
  if (used > 0) throw new HttpError(409, "This fighter is in a match, so they cannot be removed.");
  await db.fighter.deleteMany({ where: { id: fighterId } });
}

export interface ImportReport {
  added: number;
  alreadyThere: number;
  divisionsAdded: string[];
  problems: string[];
}

export async function importFighters(db: Db, csvText: string): Promise<ImportReport> {
  await requireTournament(db);
  const { rows, problems } = parseFighterCsv(csvText);
  const report: ImportReport = { added: 0, alreadyThere: 0, divisionsAdded: [], problems };
  if (rows.length === 0) return report;

  await db.$transaction(
    async (tx) => {
      const fighters = await tx.fighter.findMany({ where: { tournamentId: TOURNAMENT_ID } });
      const events = await tx.event.findMany({ where: { tournamentId: TOURNAMENT_ID } });
      const rules = await defaultRuleSetRow(tx);
      const key = (name: string, club: string) => `${name.trim().toLowerCase()}|${club.trim().toLowerCase()}`;
      const byKey = new Map(fighters.map((row) => [key(row.name, row.club), row.id]));
      const eventByName = new Map(events.map((row) => [row.name.trim().toLowerCase(), row.id]));

      for (const row of rows) {
        let fighterId = byKey.get(key(row.name, row.club));
        if (fighterId) {
          report.alreadyThere += 1;
        } else {
          const created = await tx.fighter.create({
            data: { tournamentId: TOURNAMENT_ID, name: row.name, club: row.club },
          });
          fighterId = created.id;
          byKey.set(key(row.name, row.club), fighterId);
          report.added += 1;
        }
        if (row.division) {
          let eventId = eventByName.get(row.division.toLowerCase());
          if (!eventId) {
            const created = await tx.event.create({
              data: { tournamentId: TOURNAMENT_ID, name: row.division, ruleSetId: rules.id },
            });
            eventId = created.id;
            eventByName.set(row.division.toLowerCase(), eventId);
            report.divisionsAdded.push(row.division);
          }
          await tx.entry.upsert({
            where: { eventId_fighterId: { eventId, fighterId } },
            create: { eventId, fighterId },
            update: {},
          });
        }
      }
    },
    { timeout: 60_000 },
  );
  return report;
}

// ---------------------------------------------------------------------------
// Matches
// ---------------------------------------------------------------------------

export async function addMatch(
  db: Db,
  input: { ringNumber: number; eventId: string; redFighterId: string; blueFighterId: string },
): Promise<void> {
  await db.$transaction(async (tx) => {
    const tournament = await requireTournament(tx);
    if (input.ringNumber < 1 || input.ringNumber > tournament.ringCount) {
      throw new HttpError(400, "There is no ring with that number.");
    }
    if (input.redFighterId === input.blueFighterId) {
      throw new HttpError(400, "Choose two different fighters.");
    }
    const [ring, event, red, blue] = await Promise.all([
      tx.ring.findUnique({ where: { tournamentId_number: { tournamentId: TOURNAMENT_ID, number: input.ringNumber } } }),
      tx.event.findUnique({ where: { id: input.eventId } }),
      tx.fighter.findUnique({ where: { id: input.redFighterId } }),
      tx.fighter.findUnique({ where: { id: input.blueFighterId } }),
    ]);
    if (!ring) throw new HttpError(400, "There is no ring with that number.");
    if (!event) throw new HttpError(400, "Choose a division for the match.");
    if (!red || !blue) throw new HttpError(400, "Choose both fighters for the match.");
    const last = await tx.match.findFirst({ where: { ringId: ring.id }, orderBy: { position: "desc" } });
    await tx.match.create({
      data: {
        eventId: event.id,
        ringId: ring.id,
        ruleSetId: event.ruleSetId,
        redFighterId: red.id,
        blueFighterId: blue.id,
        position: (last?.position ?? 0) + 1,
      },
    });
  });
}

export async function removeMatch(db: Db, matchId: string): Promise<void> {
  const match = await db.match.findUnique({ where: { id: matchId }, include: { _count: { select: { exchanges: true } } } });
  if (!match) return;
  if (match.status !== "queued" || match._count.exchanges > 0) {
    throw new HttpError(409, "This match has already started, so it stays in the record.");
  }
  await db.match.delete({ where: { id: matchId } });
}

// ---------------------------------------------------------------------------
// Rule sets
// ---------------------------------------------------------------------------

export async function importRuleSet(db: Db, fileText: string): Promise<{ name: string; version: number; alreadyThere: boolean }> {
  let json: unknown;
  try {
    json = JSON.parse(fileText.replace(/^﻿/, ""));
  } catch {
    throw new HttpError(400, "That file could not be read. A rule set file is a .json file exported from this app.");
  }
  const parsed = parseRuleSet(json);
  if (!parsed.ok) {
    throw new HttpError(400, `This rule set cannot be used yet. ${parsed.problems.join(" ")}`);
  }
  const rules: RuleSet = parsed.ruleSet;
  const config = JSON.stringify(rules);
  const existing = await db.ruleSet.findUnique({ where: { key_version: { key: rules.id, version: rules.version } } });
  if (existing) {
    if (JSON.stringify(rulesFromConfig(existing.config)) === config) {
      return { name: existing.name, version: existing.version, alreadyThere: true };
    }
    throw new HttpError(
      409,
      `A different rule set with the id "${rules.id}" and version ${rules.version} is already here. Raise the version number in the file and import it again.`,
    );
  }
  await db.ruleSet.create({
    data: { key: rules.id, version: rules.version, name: rules.name, formatVersion: rules.formatVersion, config },
  });
  return { name: rules.name, version: rules.version, alreadyThere: false };
}

export async function exportRuleSet(db: Db, ruleSetId: string): Promise<{ fileName: string; text: string }> {
  const row = await db.ruleSet.findUnique({ where: { id: ruleSetId } });
  if (!row) throw new HttpError(404, "That rule set no longer exists.");
  const rules = rulesFromConfig(row.config);
  return { fileName: `${row.key}-v${row.version}.ruleset.json`, text: JSON.stringify(rules, null, 2) + "\n" };
}

export async function removeRuleSet(db: Db, ruleSetId: string): Promise<void> {
  const row = await db.ruleSet.findUnique({
    where: { id: ruleSetId },
    include: { _count: { select: { events: true, matches: true } } },
  });
  if (!row) return;
  if (row.builtIn) throw new HttpError(409, "The rule sets that come with the app cannot be removed.");
  if (row._count.events > 0 || row._count.matches > 0) {
    throw new HttpError(409, "This rule set is in use by a division or a match, so it cannot be removed.");
  }
  await db.ruleSet.delete({ where: { id: ruleSetId } });
}

// ---------------------------------------------------------------------------
// Devices
// ---------------------------------------------------------------------------

export async function removeDevice(db: Db, deviceId: string): Promise<void> {
  await db.device.deleteMany({ where: { id: deviceId } });
}

// ---------------------------------------------------------------------------
// Everything the desk page shows
// ---------------------------------------------------------------------------

export interface DeskData {
  serverNow: number;
  organiser: string;
  tournament: { name: string; eventCode: string; ringCount: number };
  demoLoaded: boolean;
  devices: {
    id: string;
    label: string;
    role: string;
    ringNumber: number | null;
    connected: boolean;
    lastSeenAt: number;
  }[];
  // Rings that more than one device claims.
  ringClashes: number[];
  divisions: { id: string; name: string; ruleSetId: string; ruleSetName: string; fighters: number; matches: number; isDemo: boolean }[];
  ruleSets: { id: string; key: string; version: number; name: string; description: string; builtIn: boolean; inUse: boolean }[];
  fighters: { id: string; name: string; club: string; divisions: string[]; isDemo: boolean; inMatches: boolean }[];
  rings: {
    number: number;
    matches: {
      id: string;
      division: string;
      red: string;
      blue: string;
      status: "waiting" | "on now" | "finished";
      score: { red: number; blue: number } | null;
      winner: string | null;
      canRemove: boolean;
    }[];
  }[];
}

export async function loadDeskData(db: Db, organiser: string, now = Date.now()): Promise<DeskData> {
  const tournament = await requireTournament(db);
  const [devices, events, ruleSets, fighters, matches] = await Promise.all([
    db.device.findMany({ where: { codeEpoch: tournament.codeEpoch }, orderBy: { createdAt: "asc" } }),
    db.event.findMany({
      where: { tournamentId: TOURNAMENT_ID },
      orderBy: { createdAt: "asc" },
      include: { ruleSet: true, _count: { select: { entries: true, matches: true } } },
    }),
    db.ruleSet.findMany({
      orderBy: [{ builtIn: "desc" }, { name: "asc" }, { version: "asc" }],
      include: { _count: { select: { events: true, matches: true } } },
    }),
    db.fighter.findMany({
      where: { tournamentId: TOURNAMENT_ID },
      orderBy: [{ name: "asc" }],
      include: { entries: { include: { event: true } }, _count: { select: { redMatches: true, blueMatches: true } } },
    }),
    db.match.findMany({
      where: { ring: { number: { lte: tournament.ringCount } } },
      orderBy: [{ position: "asc" }, { createdAt: "asc" }],
      include: { ring: true, event: true, red: true, blue: true, ruleSet: true, exchanges: { orderBy: { seq: "asc" } } },
    }),
  ]);

  const deviceRows = devices.map((device) => ({
    id: device.id,
    label: device.label,
    role: device.role,
    ringNumber: device.ringNumber,
    connected: now - device.lastSeenAt.getTime() < DEVICE_ONLINE_MS,
    lastSeenAt: device.lastSeenAt.getTime(),
  }));
  const claims = new Map<number, number>();
  for (const device of deviceRows) {
    if (device.role === "ring" && device.ringNumber !== null) {
      claims.set(device.ringNumber, (claims.get(device.ringNumber) ?? 0) + 1);
    }
  }

  const rings: DeskData["rings"] = [];
  for (let number = 1; number <= tournament.ringCount; number++) {
    let foundCurrent = false;
    const rows = matches
      .filter((match) => match.ring.number === number)
      .map((match) => {
        const finished = match.status === "finished";
        let status: "waiting" | "on now" | "finished" = finished ? "finished" : "waiting";
        let score: { red: number; blue: number } | null = null;
        if (finished) {
          score = { red: match.redScore ?? 0, blue: match.blueScore ?? 0 };
        } else if (!foundCurrent) {
          foundCurrent = true;
          status = "on now";
          if (match.exchanges.length > 0) {
            score = computeMatchState(rulesFromConfig(match.ruleSet.config), match.exchanges.map(toLogEntry)).score;
          }
        }
        return {
          id: match.id,
          division: match.event.name,
          red: match.red.name,
          blue: match.blue.name,
          status,
          score,
          winner: match.winner,
          canRemove: !finished && match.exchanges.length === 0,
        };
      });
    rings.push({ number, matches: rows });
  }

  return {
    serverNow: now,
    organiser,
    tournament: { name: tournament.name, eventCode: tournament.eventCode, ringCount: tournament.ringCount },
    demoLoaded: events.some((event) => event.isDemo) || fighters.some((row) => row.isDemo),
    devices: deviceRows,
    ringClashes: [...claims.entries()].filter(([, count]) => count > 1).map(([number]) => number),
    divisions: events.map((event) => ({
      id: event.id,
      name: event.name,
      ruleSetId: event.ruleSetId,
      ruleSetName: `${event.ruleSet.name} (version ${event.ruleSet.version})`,
      fighters: event._count.entries,
      matches: event._count.matches,
      isDemo: event.isDemo,
    })),
    ruleSets: ruleSets.map((row) => ({
      id: row.id,
      key: row.key,
      version: row.version,
      name: row.name,
      description: rulesFromConfig(row.config).description,
      builtIn: row.builtIn,
      inUse: row._count.events > 0 || row._count.matches > 0,
    })),
    fighters: fighters.map((row) => ({
      id: row.id,
      name: row.name,
      club: row.club,
      divisions: row.entries.map((entry) => entry.event.name),
      isDemo: row.isDemo,
      inMatches: row._count.redMatches + row._count.blueMatches > 0,
    })),
    rings,
  };
}
