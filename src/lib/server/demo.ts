// Try-it mode: a made-up tournament so that someone can score a match within
// a minute of starting the app, with no hardware. Every name here is
// invented. Everything it adds is marked as demo data and can be cleared
// again without touching real fighters or matches.
import type { Db } from "./db";
import { TOURNAMENT_ID, defaultLevel, defaultRuleSetRow, ensureRings } from "./desk";
import { HttpError } from "./http";
import { getTournament } from "./auth";

const DEMO_EVENT_ID = "demo-division";
export const DEMO_DIVISION_NAME = "Try-it longsword";

const DEMO_FIGHTERS = [
  { id: "demo-fighter-1", name: "Aldous Venn", club: "Ironwood Fencing Guild" },
  { id: "demo-fighter-2", name: "Marit Solberg", club: "Harbour Lane Historical Fencing" },
  { id: "demo-fighter-3", name: "Tobias Achterberg", club: "Three Rivers Sword School" },
  { id: "demo-fighter-4", name: "Ines Carvalho", club: "Greywater Fencing Society" },
  { id: "demo-fighter-5", name: "Rowan Pike", club: "Ironwood Fencing Guild" },
  { id: "demo-fighter-6", name: "Kaveh Darzi", club: "Harbour Lane Historical Fencing" },
  { id: "demo-fighter-7", name: "Linnea Storm", club: "Three Rivers Sword School" },
  { id: "demo-fighter-8", name: "Oscar Whitlow", club: "Greywater Fencing Society" },
];

// Red and blue fighter for each match queued on ring 1.
const DEMO_MATCHES: [string, string, string][] = [
  ["demo-match-1", "demo-fighter-1", "demo-fighter-2"],
  ["demo-match-2", "demo-fighter-3", "demo-fighter-4"],
  ["demo-match-3", "demo-fighter-5", "demo-fighter-6"],
  ["demo-match-4", "demo-fighter-7", "demo-fighter-8"],
];

// Loads the made-up tournament. Loading it again adds nothing new: every row
// has a fixed id and is only created if it is missing.
export async function loadDemo(db: Db): Promise<void> {
  await db.$transaction(async (tx) => {
    if (!(await getTournament(tx))) throw new HttpError(409, "Set the event up first.");
    await ensureRings(tx, 1);
    const ring = await tx.ring.findUniqueOrThrow({
      where: { tournamentId_number: { tournamentId: TOURNAMENT_ID, number: 1 } },
    });
    const rules = await defaultRuleSetRow(tx);

    const event = await tx.event.findUnique({ where: { id: DEMO_EVENT_ID } });
    if (!event) {
      const clash = await tx.event.findUnique({
        where: { tournamentId_name: { tournamentId: TOURNAMENT_ID, name: DEMO_DIVISION_NAME } },
      });
      await tx.event.create({
        data: {
          id: DEMO_EVENT_ID,
          tournamentId: TOURNAMENT_ID,
          name: clash ? `${DEMO_DIVISION_NAME} (made up)` : DEMO_DIVISION_NAME,
          ruleSetId: rules.id,
          recordingLevel: defaultLevel(rules.config),
          isDemo: true,
        },
      });
    }

    for (const fighter of DEMO_FIGHTERS) {
      await tx.person.upsert({
        where: { id: fighter.id },
        create: { ...fighter, tournamentId: TOURNAMENT_ID, isDemo: true },
        update: {},
      });
      await tx.entry.upsert({
        where: { eventId_personId: { eventId: DEMO_EVENT_ID, personId: fighter.id } },
        create: { eventId: DEMO_EVENT_ID, personId: fighter.id },
        update: {},
      });
    }

    const last = await tx.match.findFirst({ where: { ringId: ring.id }, orderBy: { position: "desc" } });
    let position = last?.position ?? 0;
    for (const [id, redFighterId, blueFighterId] of DEMO_MATCHES) {
      if (await tx.match.findUnique({ where: { id } })) continue;
      position += 1;
      await tx.match.create({
        data: {
          id,
          eventId: DEMO_EVENT_ID,
          ringId: ring.id,
          ruleSetId: rules.id,
          redFighterId,
          blueFighterId,
          position,
          isDemo: true,
        },
      });
    }
  });
}

// Removes the made-up tournament, including any scores entered while trying
// it out, and any match a made-up fighter was put into by hand.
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
