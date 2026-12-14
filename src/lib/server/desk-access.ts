// The desk's picture for whoever is signed in. An organiser gets all of it.
// A check-in helper gets it for Today, read-only, without the event code:
// the code admits a screen as a scorekeeper, which a helper's phone must not
// be able to do.
import { ORGANISER_ROLE } from "@/lib/staff-roles";
import type { DeskUser } from "./auth";
import type { Db } from "./db";
import { loadDeskData, type DeskData } from "./desk";

export function deskDataFor(data: DeskData, user: DeskUser): DeskData {
  if (user.role === ORGANISER_ROLE) return data;
  return { ...data, helper: true, tournament: { ...data.tournament, eventCode: "" } };
}

export async function loadDeskDataFor(db: Db, user: DeskUser, now = Date.now()): Promise<DeskData> {
  return deskDataFor(await loadDeskData(db, user.name, now), user);
}
