import type { Metadata } from "next";
import { DivisionWizard, type WizardRuleSet } from "@/components/desk/DivisionWizard";
import { getDb } from "@/lib/server/db";
import { rulesFromConfig } from "@/lib/server/ring-state";
import { explainRuleSet } from "@/lib/scoring/explain";
import { recordingChoices } from "@/lib/scoring/recording-words";
import { deskPageData } from "../../load-desk";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Add a division" };

// The "Add a division" wizard: one question a screen, from the name to a
// summary, with the usual choice already made on each.
export default async function Page() {
  const data = await deskPageData();
  const rows = await (await getDb()).ruleSet.findMany({ orderBy: [{ builtIn: "desc" }, { name: "asc" }, { version: "asc" }] });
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
  return <DivisionWizard initial={data} ruleSets={ruleSets} />;
}
