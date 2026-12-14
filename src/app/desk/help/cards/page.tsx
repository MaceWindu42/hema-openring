import type { Metadata } from "next";
import { RoleCards } from "@/components/desk/RoleCards";
import { deskPageData } from "../../load-desk";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Role cards" };

export default async function Page() {
  // A check-in helper may read them too.
  return <RoleCards initial={await deskPageData({ helpers: true })} />;
}
