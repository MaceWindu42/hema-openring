// The overview screen: every ring at once, for a TV placed away from the
// rings. Read-only and open to anyone on the network. A screen that chooses
// "Overview screen" at start-up lands here.
import type { Metadata } from "next";
import { Overview } from "@/components/overview/Overview";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Overview screen" };

export default function OverviewPage() {
  return <Overview />;
}
