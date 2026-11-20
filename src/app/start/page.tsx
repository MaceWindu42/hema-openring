import type { Metadata } from "next";
import { StartScreen } from "@/components/start/StartScreen";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Ring screen start-up" };

// /start            go back to the ring this screen already has, or ask.
// /start?change=1   always ask which ring.
// /start?ring=2     set this screen as ring 2 (after the event code).
export default async function StartPage({
  searchParams,
}: {
  searchParams: Promise<{ change?: string; ring?: string }>;
}) {
  const query = await searchParams;
  const wanted = query.ring && /^[1-9][0-9]?$/.test(query.ring) ? Number(query.ring) : null;
  return <StartScreen change={query.change === "1"} wantedRing={wanted} />;
}
