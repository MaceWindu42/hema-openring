import type { Metadata } from "next";
import { DivisionWizard, type WizardRuleSet } from "@/components/desk/DivisionWizard";
import { getDb } from "@/lib/server/db";
import { defaultRuleSetRow } from "@/lib/server/desk";
import { rulesFromConfig } from "@/lib/server/ring-state";
import { explainRuleSet } from "@/lib/scoring/explain";
import { recordingChoices } from "@/lib/scoring/recording-words";
import { noteUsage } from "@/lib/server/usage-counts";
import { deskPageData } from "../../load-desk";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Add a division" };

// The "Add a division" wizard: one question a screen, from the name to a
// summary, with the usual choice already made on each.
export default async function Page() {
  const data = await deskPageData();
  // Counted for the event report the organiser may send (Settings, Send a report).
  noteUsage("wizardOpens");
  const db = await getDb();
  const rows = await db.ruleSet.findMany({ orderBy: [{ builtIn: "desc" }, { name: "asc" }, { version: "asc" }] });
  // The bundled rule set a new event starts with is the usual choice.
  const usual = await defaultRuleSetRow(db).then((row) => row.id).catch(() => rows[0]?.id ?? "");
  const ruleSets: WizardRuleSet[] = rows.map((row) => {
    const rules = rulesFromConfig(row.config);
    const sections = explainRuleSet(rules);
    const lines = (id: string, count: number) => (sections.find((section) => section.id === id)?.lines ?? []).slice(0, count).map((line) => line.text);
    return {
      id: row.id,
      name: `${row.name} (version ${row.version})`,
      summary: [rules.description, ...lines("scoring", 3), ...lines("ending", 2)].filter(Boolean).join(" "),
      level: rules.recording.level,
      choices: recordingChoices(rules),
    };
  });
  return <DivisionWizard initial={data} ruleSets={ruleSets} usualRuleSetId={usual} />;
}
