// Shared by the rule set pages: the event must be set up and the organiser
// signed in. Then a rule set version is read and explained.
import { notFound, redirect } from "next/navigation";
import type { RuleSetSummary } from "@/components/desk/RuleSetPage";
import { getTournament } from "@/lib/server/auth";
import { requireOrganiserPage } from "@/lib/server/auth-pages";
import { getDb } from "@/lib/server/db";
import { eventLook } from "@/lib/server/looks";
import { rulesFromConfig } from "@/lib/server/ring-state";
import type { RuleSet } from "@/lib/scoring/ruleset-schema";

export async function ruleSetFrame() {
  const db = await getDb();
  const tournament = await getTournament(db);
  if (!tournament) redirect("/setup");
  // Organisers only: a check-in helper is told they cannot open it.
  const organiser = await requireOrganiserPage();
  return { db, frame: { eventName: tournament.name, logo: eventLook(tournament).logo, organiser: organiser.name } };
}

export async function loadRuleSet(id: string | undefined): Promise<{ summary: RuleSetSummary; rules: RuleSet; divisions: { id: string; name: string }[] }> {
  const { db } = await ruleSetFrame();
  const row = id ? await db.ruleSet.findUnique({ where: { id }, include: { events: { select: { id: true, name: true }, orderBy: { createdAt: "asc" } } } }) : null;
  if (!row) notFound();
  const rules = rulesFromConfig(row.config);
  return {
    summary: { id: row.id, name: row.name, version: row.version, builtIn: row.builtIn, sourceUrl: rules.sourceUrl },
    rules,
    divisions: row.events,
  };
}

export async function otherRuleSets(id: string): Promise<RuleSetSummary[]> {
  const { db } = await ruleSetFrame();
  const rows = await db.ruleSet.findMany({ where: { id: { not: id } }, orderBy: [{ builtIn: "desc" }, { name: "asc" }, { version: "asc" }] });
  return rows.map((row) => ({ id: row.id, name: row.name, version: row.version, builtIn: row.builtIn, sourceUrl: "" }));
}
