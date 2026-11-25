"use client";

// The scoreboard for "whichever ring this device has claimed". A ring
// station opens this on its TV. It waits until the touchscreen beside it has
// entered the event code and picked a ring, then shows that ring's board.
// It works when the TV's browser shares its sign-in with the touchscreen's
// (two windows of the same browser on one device).
import { useEffect, useState } from "react";
import { APP_NAME } from "@/lib/app";
import { POLL_HEADER, pollWaitMs } from "@/lib/poll-hint";
import type { DeviceInfo } from "@/lib/ring-types";
import { Board } from "./Board";

export function FollowBoard() {
  const [info, setInfo] = useState<DeviceInfo | null>(null);

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    // One request at a time; the server may ask for a longer wait while
    // its storage is slow.
    const poll = async () => {
      let waitMs = pollWaitMs("device", null);
      try {
        const response = await fetch("/api/device/me", { cache: "no-store", credentials: "same-origin" });
        waitMs = pollWaitMs("device", response.headers.get(POLL_HEADER));
        if (response.ok && !stopped) setInfo((await response.json()) as DeviceInfo);
      } catch {
        // Try again shortly.
      }
      if (!stopped) timer = setTimeout(poll, waitMs);
    };
    void poll();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
    };
  }, []);

  const ringNumber = info?.device?.role === "ring" ? info.device.ringNumber : null;
  if (ringNumber) return <Board key={ringNumber} ringNumber={ringNumber} />;

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center p-8 text-center">
      <p className="text-[clamp(1.5rem,4vw,4rem)] font-bold">{APP_NAME}</p>
      <p className="mt-6 text-[clamp(1.5rem,5vw,5rem)] font-bold text-accent">
        {info?.device?.role === "overview" ? "This station is set as an overview screen" : "Waiting for this station to choose its ring"}
      </p>
      <p className="mt-6 max-w-4xl text-[clamp(1rem,2.2vw,2.2rem)] text-soft">
        {info && !info.setUp
          ? "The server has not been set up yet. The organiser does that first."
          : "On the touchscreen, enter the event code from the tournament desk, then tap the ring. The scoreboard appears here by itself."}
      </p>
    </div>
  );
}
