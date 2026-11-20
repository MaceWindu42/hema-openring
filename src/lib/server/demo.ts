// Try-it mode: a made-up tournament so that someone can score a match within
// a minute of starting the app, with no hardware. Every name here is
// invented. Everything it adds is marked as demo data and can be cleared
// again without touching real fighters or matches.
//
// It is spread over three rings, and three of the invented fighters are
// entered in both divisions, so the rule that nobody fights on two rings at
// once can be seen: start ring 1's first match, and ring 2 passes over its
// own first match (it needs Marit Solberg, who is fighting on ring 1) and
// offers the next one instead.
import type { Db } from "./db";
import { TOURNAMENT_ID, defaultLevel, defaultRuleSetRow, ensureRings } from "./desk";
import { HttpError } from "./http";
import { getTournament } from "./auth";

export const DEMO_RINGS = 3;

const OPEN = "demo-division";
const WOMENS = "demo-division-2";
export const DEMO_DIVISION_NAME = "Try-it longsword";
export const DEMO_SECOND_DIVISION_NAME = "Try-it women's longsword";

const DEMO_DIVISIONS = [
  { id: OPEN, name: DEMO_DIVISION_NAME },
  { id: WOMENS, name: DEMO_SECOND_DIVISION_NAME },
];

const DEMO_FIGHTERS: { id: string; name: string; club: string; divisions: string[] }[] = [
  { id: "demo-fighter-1", name: "Aldous Venn", club: "Ironwood Fencing Guild", divisions: [OPEN] },
  { id: "demo-fighter-2", name: "Marit Solberg", club: "Harbour Lane Historical Fencing", divisions: [OPEN, WOMENS] },
  { id: "demo-fighter-3", name: "Tobias Achterberg", club: "Three Rivers Sword School", divisions: [OPEN] },
  { id: "demo-fighter-4", name: "Ines Carvalho", club: "Greywater Fencing Society", divisions: [OPEN, WOMENS] },
  { id: "demo-fighter-5", name: "Rowan Pike", club: "Ironwood Fencing Guild", divisions: [OPEN] },
  { id: "demo-fighter-6", name: "Kaveh Darzi", club: "Harbour Lane Historical Fencing", divisions: [OPEN] },
  { id: "demo-fighter-7", name: "Linnea Storm", club: "Three Rivers Sword School", divisions: [OPEN, WOMENS] },
  { id: "demo-fighter-8", name: "Oscar Whitlow", club: "Greywater Fencing Society", divisions: [OPEN] },
  { id: "demo-fighter-9", name: "Freya Lindqvist", club: "Ironwood Fencing Guild", divisions: [WOMENS] },
  { id: "demo-fighter-10", name: "Noor Haddad", club: "Harbour Lane Historical Fencing", divisions: [WOMENS] },
  { id: "demo-fighter-11", name: "Beatrix Thorne", club: "Three Rivers Sword School", divisions: [WOMENS] },
  { id: "demo-fighter-12", name: "Yuki Tanabe", club: "Greywater Fencing Society", divisions: [WOMENS] },
];

// Each match: its id, ring, division, then the red and blue fighter.
const DEMO_MATCHES: [string, number, string, string, string][] = [
  ["demo-match-1", 1, OPEN, "demo-fighter-1", "demo-fighter-2"],
  ["demo-match-2", 1, OPEN, "demo-fighter-3", "demo-fighter-4"],
  ["demo-match-3", 1, OPEN, "demo-fighter-5", "demo-fighter-6"],
  ["demo-match-4", 1, OPEN, "demo-fighter-7", "demo-fighter-8"],
  ["demo-match-5", 2, WOMENS, "demo-fighter-2", "demo-fighter-9"],
  ["demo-match-6", 2, WOMENS, "demo-fighter-10", "demo-fighter-11"],
  ["demo-match-7", 2, WOMENS, "demo-fighter-4", "demo-fighter-12"],
  ["demo-match-8", 2, WOMENS, "demo-fighter-7", "demo-fighter-9"],
  ["demo-match-9", 3, OPEN, "demo-fighter-6", "demo-fighter-8"],
  ["demo-match-10", 3, OPEN, "demo-fighter-1", "demo-fighter-3"],
  ["demo-match-11", 3, OPEN, "demo-fighter-5", "demo-fighter-7"],
];

// Loads the made-up tournament. Loading it again adds nothing new: every row
// has a fixed id and is only created if it is missing. The event is given
// three rings if it has fewer.
export async function loadDemo(db: Db): Promise<void> {
  await db.$transaction(async (tx) => {
    const tournament = await getTournament(tx);
    if (!tournament) throw new HttpError(409, "Set the event up first.");
    const ringCount = Math.max(tournament.ringCount, DEMO_RINGS);
    await ensureRings(tx, ringCount);
    if (ringCount !== tournament.ringCount) {
      await tx.tournament.update({ where: { id: TOURNAMENT_ID }, data: { ringCount } });
    }
    const rules = await defaultRuleSetRow(tx);

    for (const division of DEMO_DIVISIONS) {
      if (await tx.event.findUnique({ where: { id: division.id } })) continue;
      const clash = await tx.event.findUnique({
        where: { tournamentId_name: { tournamentId: TOURNAMENT_ID, name: division.name } },
      });
      await tx.event.create({
        data: {
          id: division.id,
          tournamentId: TOURNAMENT_ID,
          name: clash ? `${division.name} (made up)` : division.name,
          ruleSetId: rules.id,
          recordingLevel: defaultLevel(rules.config),
          isDemo: true,
        },
      });
    }

    for (const { divisions, ...fighter } of DEMO_FIGHTERS) {
      await tx.person.upsert({
        where: { id: fighter.id },
        create: { ...fighter, tournamentId: TOURNAMENT_ID, isDemo: true },
        update: {},
      });
      for (const eventId of divisions) {
        await tx.entry.upsert({
          where: { eventId_personId: { eventId, personId: fighter.id } },
          create: { eventId, personId: fighter.id },
          update: {},
        });
      }
    }

    for (const [id, ringNumber, eventId, redFighterId, blueFighterId] of DEMO_MATCHES) {
      if (await tx.match.findUnique({ where: { id } })) continue;
      const ring = await tx.ring.findUniqueOrThrow({
        where: { tournamentId_number: { tournamentId: TOURNAMENT_ID, number: ringNumber } },
      });
      const event = await tx.event.findUniqueOrThrow({ where: { id: eventId } });
      const last = await tx.match.findFirst({ where: { ringId: ring.id }, orderBy: { position: "desc" } });
      await tx.match.create({
        data: {
          id,
          eventId,
          ringId: ring.id,
          // A made-up division loaded by an earlier version keeps the rule
          // set it already has.
          ruleSetId: event.ruleSetId,
          redFighterId,
          blueFighterId,
          position: (last?.position ?? 0) + 1,
          isDemo: true,
        },
      });
    }
  });
}

// Removes the made-up tournament, including any scores entered while trying
// it out, and any match a made-up fighter was put into by hand. The number of
// rings is left as it is.
export async function clearDemo(db: Db): Promise<void> {
  await db.$transaction(async (tx) => {
    await tx.match.deleteMany({
      where: {
        OR: [{ isDemo: true }, { event: { isDemo: true } }, { red: { isDemo: true } }, { blue: { isDemo: true } }],
      },
    });
    await tx.person.deleteMany({ where: { isDemo: true } });
    await tx.event.deleteMany({ where: { isDemo: true } });
  });
}
