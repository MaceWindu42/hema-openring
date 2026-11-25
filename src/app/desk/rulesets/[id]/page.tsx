import type { Metadata } from "next";
import { RuleSetPage } from "@/components/desk/RuleSetPage";
import { explainRuleSet } from "@/lib/scoring/explain";
import { loadRuleSet, otherRuleSets, ruleSetFrame } from "../load";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Rule set" };

// One rule set version in plain words, with a printed copy for the ring.
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { frame } = await ruleSetFrame();
  const { summary, rules, divisions } = await loadRuleSet(id);
  return <RuleSetPage frame={frame} rules={summary} sections={explainRuleSet(rules)} divisions={divisions} others={await otherRuleSets(id)} />;
}
