// The public live page, for spectators' and fighters' phones. Read-only and
// open to anyone on the network.
import type { Metadata } from "next";
import { LivePage } from "@/components/live/LivePage";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Live scores" };

export default function Live() {
  return <LivePage />;
}
