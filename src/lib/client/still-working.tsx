"use client";

// What a page says while a heavy action takes more than a few seconds, so
// nobody presses again or gives up on a slow computer.
import { useEffect, useState } from "react";

export const STILL_WORKING = "Still working, this can take a minute on a slow computer";
export const STILL_WORKING_AFTER_MS = 4000;

// True once busy has lasted longer than afterMs, until it ends.
export function useStillWorking(busy: boolean, afterMs = STILL_WORKING_AFTER_MS): boolean {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!busy) return;
    const timer = setTimeout(() => setSlow(true), afterMs);
    return () => {
      clearTimeout(timer);
      setSlow(false);
    };
  }, [busy, afterMs]);
  return busy && slow;
}

// A line on the page, shown only while an action is slow. By default it
// stays at the top of the screen, so it is seen wherever the button was.
export function StillWorking({ busy, className = "notice sticky top-2 z-10 bg-panel" }: { busy: boolean; className?: string }) {
  const slow = useStillWorking(busy);
  if (!slow) return null;
  return (
    <p className={className} role="status">
      {STILL_WORKING}.
    </p>
  );
}
