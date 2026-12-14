import type { Metadata } from "next";
import { headers } from "next/headers";
import { RingsPage } from "@/components/desk/RingsPage";
import { knownPlainAddress } from "@/lib/server/plain-address";
import { deskPageData } from "../load-desk";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Rings and screens" };

export default async function Page() {
  const initial = await deskPageData();
  // The server's number address, for the poster: see plain-address.ts.
  return <RingsPage initial={initial} plainAddress={knownPlainAddress((await headers()).get("host"))} />;
}
