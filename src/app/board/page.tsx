// The scoreboard for whichever ring this device has claimed. See FollowBoard.
import type { Metadata } from "next";
import { FollowBoard } from "@/components/board/FollowBoard";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Scoreboard" };

export default function FollowBoardPage() {
  return <FollowBoard />;
}
