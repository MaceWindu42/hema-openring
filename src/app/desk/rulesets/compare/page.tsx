import type { Metadata } from "next";
import { RuleSetComparePage } from "@/components/desk/RuleSetPage";
import { compareRuleSets } from "@/lib/scoring/explain";
import { loadRuleSet, ruleSetFrame } from "../load";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Compare rule sets" };

// Two rule sets side by side: "?a=<id>&b=<id>".
export default async function Page({ searchParams }: { searchParams: Promise<{ a?: string; b?: string }> }) {
  const { a, b } = await searchParams;
  const { frame } = await ruleSetFrame();
  const left = await loadRuleSet(a);
  const right = await loadRuleSet(b);
  return <RuleSetComparePage frame={frame} left={left.summary} right={right.summary} sections={compareRuleSets(left.rules, right.rules)} />;
}
