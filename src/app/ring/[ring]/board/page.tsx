// The scoreboard for a ring. Read-only and open to anyone on the network.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Board } from "@/components/board/Board";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ ring: string }> }): Promise<Metadata> {
  return { title: `Ring ${(await params).ring} scoreboard` };
}

export default async function BoardPage({ params }: { params: Promise<{ ring: string }> }) {
  const { ring } = await params;
  if (!/^[1-9][0-9]?$/.test(ring)) notFound();
  return <Board ringNumber={Number(ring)} />;
}
