// The look of the event and of each division (corner names and colours, and
// a logo), saved looks, and the logos themselves.
//
// The event has a look. A division can have its own corners, its own logo,
// both or neither: whatever it does not have comes from the event. The
// scoring record never changes: a side is always "red" or "blue" in the data.
import type { Event, Tournament } from "@/generated/prisma/client";
import { CORNER_NAME_MAX, DEFAULT_CORNERS, cornerWarnings, normaliseColour, type Corners, type Look } from "@/lib/look";
import type { CornerNames } from "@/lib/scoring/describe";
import type { Db, DbOrTx } from "./db";
import { HttpError } from "./http";
import { checkLogo } from "./logo-file";
import { REAL_DIVISION } from "./rehearsal-filter";

export const LOOK_NAME_MAX = 60;
export const LOOK_FILE_KIND = "openring-look";

// Where a look is put: the event as a whole, or one division.
export type LookTarget = { kind: "event" } | { kind: "division"; eventId: string };

type CornerColumns = Pick<Event, "redName" | "redColour" | "blueName" | "blueColour">;

export function logoAddress(logoId: string | null): string | null {
  return logoId ? `/api/logos/${logoId}` : null;
}

export function tournamentCorners(tournament: Pick<Tournament, "redName" | "redColour" | "blueName" | "blueColour">): Corners {
  return {
    red: { name: tournament.redName, colour: normaliseColour(tournament.redColour) ?? DEFAULT_CORNERS.red.colour },
    blue: { name: tournament.blueName, colour: normaliseColour(tournament.blueColour) ?? DEFAULT_CORNERS.blue.colour },
  };
}

// True when the division has corners of its own. The four columns are set
// together or not at all.
export function hasOwnCorners(event: CornerColumns): boolean {
  return event.redName !== null && event.redColour !== null && event.blueName !== null && event.blueColour !== null;
}

export function eventLook(tournament: Tournament): Look {
  return { ...tournamentCorners(tournament), logo: logoAddress(tournament.logoId) };
}

export function divisionLook(tournament: Tournament, event: CornerColumns & Pick<Event, "logoId">): Look {
  const corners = hasOwnCorners(event)
    ? {
        red: { name: event.redName as string, colour: normaliseColour(event.redColour as string) ?? DEFAULT_CORNERS.red.colour },
        blue: { name: event.blueName as string, colour: normaliseColour(event.blueColour as string) ?? DEFAULT_CORNERS.blue.colour },
      }
    : tournamentCorners(tournament);
  return { ...corners, logo: logoAddress(event.logoId ?? tournament.logoId) };
}

export function namesOf(look: Corners): CornerNames {
  return { red: look.red.name, blue: look.blue.name };
}

// ---------------------------------------------------------------------------
// Checking what the organiser typed
// ---------------------------------------------------------------------------

export function checkCorners(input: { red: { name: string; colour: string }; blue: { name: string; colour: string } }): Corners {
  const tidy = (corner: { name: string; colour: string }, which: string): { name: string; colour: string } => {
    const name = corner.name.trim().replace(/\s+/g, " ");
    if (!name) throw new HttpError(400, `Give the ${which} corner a name, such as Red or Gold.`);
    if (name.length > CORNER_NAME_MAX) throw new HttpError(400, `A corner name can be at most ${CORNER_NAME_MAX} letters long.`);
    const colour = normaliseColour(corner.colour);
    if (!colour) throw new HttpError(400, `The colour for ${name} is not one this app can read. Choose it with the colour picker.`);
    return { name, colour };
  };
  const red = tidy(input.red, "first");
  const blue = tidy(input.blue, "second");
  if (red.name.toLowerCase() === blue.name.toLowerCase()) {
    throw new HttpError(400, "The two corners need different names, or nobody can tell from the words which side is meant.");
  }
  return { red, blue };
}

function cornerData(corners: Corners) {
  return { redName: corners.red.name, redColour: corners.red.colour, blueName: corners.blue.name, blueColour: corners.blue.colour };
}

// A line for the desk after the corners were saved, with any warnings.
function savedWords(corners: Corners, where: string): string {
  const warnings = cornerWarnings(corners);
  const saved = `${where} now uses ${corners.red.name} and ${corners.blue.name}.`;
  return warnings.length ? `${saved} Saved, but take a look: ${warnings.join(" ")}` : saved;
}

async function requireTournament(db: DbOrTx): Promise<Tournament> {
  const tournament = await db.tournament.findUnique({ where: { id: "main" } });
  if (!tournament) throw new HttpError(409, "The event has not been set up yet.");
  return tournament;
}

async function requireDivision(db: DbOrTx, eventId: string): Promise<Event> {
  const event = await db.event.findUnique({ where: { id: eventId } });
  if (!event) throw new HttpError(404, "That division no longer exists.");
  return event;
}

// Removes every logo that nothing uses any more.
export async function forgetUnusedLogos(db: DbOrTx): Promise<void> {
  const [tournaments, events, looks] = await Promise.all([
    db.tournament.findMany({ select: { logoId: true } }),
    db.event.findMany({ select: { logoId: true } }),
    db.look.findMany({ select: { logoId: true } }),
  ]);
  const used = [...tournaments, ...events, ...looks].map((row) => row.logoId).filter((id): id is string => id !== null);
  await db.logo.deleteMany({ where: { id: { notIn: used } } });
}

// ---------------------------------------------------------------------------
// Corners
// ---------------------------------------------------------------------------

// Sets the corners of the event, or of one division. For a division, null
// goes back to the event's corners. Returns a line for the desk.
export async function setCorners(db: Db, target: LookTarget, input: Corners | null): Promise<string> {
  if (target.kind === "event") {
    if (!input) throw new HttpError(400, "Choose the two corners.");
    const corners = checkCorners(input);
    await requireTournament(db);
    await db.tournament.update({ where: { id: "main" }, data: cornerData(corners) });
    return savedWords(corners, "The event");
  }
  const event = await requireDivision(db, target.eventId);
  if (!input) {
    await db.event.update({ where: { id: event.id }, data: { redName: null, redColour: null, blueName: null, blueColour: null } });
    return `${event.name} now uses the event's corners.`;
  }
  const corners = checkCorners(input);
  await db.event.update({ where: { id: event.id }, data: cornerData(corners) });
  return savedWords(corners, event.name);
}

// ---------------------------------------------------------------------------
// Logos
// ---------------------------------------------------------------------------

// Keeps a checked logo in the data file and returns its id. The same
// picture is kept once however often it is uploaded.
export async function keepLogo(db: DbOrTx, bytes: Uint8Array, fileName: string): Promise<string> {
  const logo = checkLogo(bytes);
  await db.logo.upsert({
    where: { id: logo.id },
    create: { id: logo.id, mime: logo.mime, data: logo.data, fileName: fileName.slice(0, 200) },
    update: {},
  });
  return logo.id;
}

// Puts a newly uploaded logo on the event or a division.
export async function setLogo(db: Db, target: LookTarget, bytes: Uint8Array, fileName: string): Promise<string> {
  return db.$transaction(async (tx) => {
    const logoId = await keepLogo(tx, bytes, fileName);
    let where: string;
    if (target.kind === "event") {
      await requireTournament(tx);
      await tx.tournament.update({ where: { id: "main" }, data: { logoId } });
      where = "the event";
    } else {
      const event = await requireDivision(tx, target.eventId);
      await tx.event.update({ where: { id: event.id }, data: { logoId } });
      where = event.name;
    }
    await forgetUnusedLogos(tx);
    return `The logo for ${where} is saved. It shows on the scoreboards, the overview, the live page and this desk.`;
  });
}

// Takes the logo off the event (no logo), or off a division (which then
// shows the event's logo).
export async function removeLogo(db: Db, target: LookTarget): Promise<string> {
  return db.$transaction(async (tx) => {
    let words: string;
    if (target.kind === "event") {
      await tx.tournament.update({ where: { id: "main" }, data: { logoId: null } });
      words = "The event has no logo now.";
    } else {
      const event = await requireDivision(tx, target.eventId);
      await tx.event.update({ where: { id: event.id }, data: { logoId: null } });
      words = `${event.name} now shows the event's logo, if it has one.`;
    }
    await forgetUnusedLogos(tx);
    return words;
  });
}

export async function readLogo(db: Db, id: string): Promise<{ mime: string; data: Uint8Array } | null> {
  if (!/^[0-9a-f]{32}$/.test(id)) return null;
  return db.logo.findUnique({ where: { id }, select: { mime: true, data: true } });
}

// ---------------------------------------------------------------------------
// Saved looks
// ---------------------------------------------------------------------------

function checkLookName(name: string): string {
  const tidy = name.trim().replace(/\s+/g, " ");
  if (!tidy) throw new HttpError(400, "Give the look a name, such as Club open look.");
  if (tidy.length > LOOK_NAME_MAX) throw new HttpError(400, `A look's name can be at most ${LOOK_NAME_MAX} letters long.`);
  return tidy;
}

async function refuseTakenName(db: DbOrTx, name: string, exceptId?: string): Promise<void> {
  const all = await db.look.findMany({ select: { id: true, name: true } });
  if (all.some((look) => look.id !== exceptId && look.name.toLowerCase() === name.toLowerCase())) {
    throw new HttpError(409, `There is already a saved look called ${name}. Choose another name, or delete that one first.`);
  }
}

// Saves the look the event or a division has now (as it shows, with
// anything it takes from the event filled in) under a name.
export async function saveLook(db: Db, name: string, from: LookTarget): Promise<string> {
  const tidy = checkLookName(name);
  return db.$transaction(async (tx) => {
    await refuseTakenName(tx, tidy);
    const tournament = await requireTournament(tx);
    let corners = tournamentCorners(tournament);
    let logoId = tournament.logoId;
    if (from.kind === "division") {
      const event = await requireDivision(tx, from.eventId);
      const look = divisionLook(tournament, event);
      corners = { red: look.red, blue: look.blue };
      logoId = event.logoId ?? tournament.logoId;
    }
    await tx.look.create({ data: { name: tidy, ...cornerData(corners), logoId } });
    return `Saved as ${tidy}. Use it for the event or any division under Saved looks.`;
  });
}

// Puts a saved look's corners and logo on the event or a division. A look
// saved with no logo takes the logo away (for a division: back to the
// event's).
export async function applyLook(db: Db, lookId: string, target: LookTarget): Promise<string> {
  return db.$transaction(async (tx) => {
    const look = await tx.look.findUnique({ where: { id: lookId } });
    if (!look) throw new HttpError(404, "That saved look no longer exists.");
    const corners = checkCorners({ red: { name: look.redName, colour: look.redColour }, blue: { name: look.blueName, colour: look.blueColour } });
    let where: string;
    if (target.kind === "event") {
      await requireTournament(tx);
      await tx.tournament.update({ where: { id: "main" }, data: { ...cornerData(corners), logoId: look.logoId } });
      where = "The event";
    } else {
      const event = await requireDivision(tx, target.eventId);
      await tx.event.update({ where: { id: event.id }, data: { ...cornerData(corners), logoId: look.logoId } });
      where = event.name;
    }
    await forgetUnusedLogos(tx);
    return `${where} now has the look ${look.name}.`;
  });
}

export async function renameLook(db: Db, lookId: string, name: string): Promise<string> {
  const tidy = checkLookName(name);
  return db.$transaction(async (tx) => {
    const look = await tx.look.findUnique({ where: { id: lookId } });
    if (!look) throw new HttpError(404, "That saved look no longer exists.");
    await refuseTakenName(tx, tidy, look.id);
    await tx.look.update({ where: { id: look.id }, data: { name: tidy } });
    return `${look.name} is now called ${tidy}.`;
  });
}

// Deleting a saved look changes nothing that already uses it.
export async function deleteLook(db: Db, lookId: string): Promise<string> {
  return db.$transaction(async (tx) => {
    const look = await tx.look.findUnique({ where: { id: lookId } });
    if (!look) return "That saved look was already deleted.";
    await tx.look.delete({ where: { id: look.id } });
    await forgetUnusedLogos(tx);
    return `${look.name} is deleted. The event and divisions keep the look they have.`;
  });
}

// A saved look as a small file, with its logo inside, to take to another
// event's server.
export async function exportLook(db: Db, lookId: string): Promise<{ fileName: string; text: string }> {
  const look = await db.look.findUnique({ where: { id: lookId } });
  if (!look) throw new HttpError(404, "That saved look no longer exists.");
  const logo = look.logoId ? await db.logo.findUnique({ where: { id: look.logoId } }) : null;
  const file = {
    kind: LOOK_FILE_KIND,
    version: 1,
    name: look.name,
    red: { name: look.redName, colour: look.redColour },
    blue: { name: look.blueName, colour: look.blueColour },
    logo: logo ? { type: logo.mime, data: Buffer.from(logo.data).toString("base64") } : null,
  };
  const slug = look.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 50) || "look";
  return { fileName: `${slug}.look.json`, text: JSON.stringify(file, null, 2) + "\n" };
}

export async function importLook(db: Db, text: string): Promise<string> {
  let file: unknown;
  try {
    file = JSON.parse(text.replace(/^﻿/, ""));
  } catch {
    throw new HttpError(400, "That file could not be read. A look file is a .json file exported from this app.");
  }
  const data = file as { kind?: unknown; name?: unknown; red?: { name?: unknown; colour?: unknown }; blue?: { name?: unknown; colour?: unknown }; logo?: { data?: unknown } | null };
  if (!data || typeof data !== "object" || data.kind !== LOOK_FILE_KIND) {
    throw new HttpError(400, "That is not a look file. A look file is a .json file exported from this app under Saved looks.");
  }
  const text2 = (value: unknown) => (typeof value === "string" ? value : "");
  const corners = checkCorners({
    red: { name: text2(data.red?.name), colour: text2(data.red?.colour) },
    blue: { name: text2(data.blue?.name), colour: text2(data.blue?.colour) },
  });
  let name = checkLookName(text2(data.name) || "Imported look");
  return db.$transaction(async (tx) => {
    const taken = new Set((await tx.look.findMany({ select: { name: true } })).map((look) => look.name.toLowerCase()));
    if (taken.has(name.toLowerCase())) {
      let number = 2;
      while (taken.has(`${name} (${number})`.toLowerCase())) number += 1;
      name = `${name} (${number})`;
    }
    let logoId: string | null = null;
    if (data.logo && typeof data.logo.data === "string") {
      logoId = await keepLogo(tx, Buffer.from(data.logo.data, "base64"), `${name} logo`);
    }
    await tx.look.create({ data: { name, ...cornerData(corners), logoId } });
    return `${name} was added to the saved looks. Use it for the event or a division.`;
  });
}

// ---------------------------------------------------------------------------
// What the desk shows
// ---------------------------------------------------------------------------

export interface DeskLooks {
  event: Look & { warnings: string[] };
  divisions: {
    id: string;
    name: string;
    look: Look;
    ownCorners: boolean;
    ownLogo: boolean;
    warnings: string[];
  }[];
  saved: { id: string; name: string; look: Look }[];
}

export async function loadDeskLooks(db: Db, tournament: Tournament): Promise<DeskLooks> {
  const [events, saved] = await Promise.all([
    db.event.findMany({ where: { tournamentId: tournament.id, ...REAL_DIVISION }, orderBy: { createdAt: "asc" } }),
    db.look.findMany({ orderBy: { name: "asc" } }),
  ]);
  const event = eventLook(tournament);
  return {
    event: { ...event, warnings: cornerWarnings(event) },
    divisions: events.map((row) => {
      const look = divisionLook(tournament, row);
      return { id: row.id, name: row.name, look, ownCorners: hasOwnCorners(row), ownLogo: row.logoId !== null, warnings: hasOwnCorners(row) ? cornerWarnings(look) : [] };
    }),
    saved: saved.map((row) => ({
      id: row.id,
      name: row.name,
      look: {
        red: { name: row.redName, colour: row.redColour },
        blue: { name: row.blueName, colour: row.blueColour },
        logo: logoAddress(row.logoId),
      },
    })),
  };
}
