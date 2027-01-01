import type { Metadata } from "next";
import { RuleSetEditor } from "@/components/desk/RuleSetEditor";
import { loadEditable } from "../../load";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Change rules" };

// The editor, starting from one rule set version.
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <RuleSetEditor key={id} {...await loadEditable(id)} />;
}
