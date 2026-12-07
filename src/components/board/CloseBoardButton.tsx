"use client";

// "Back to scorekeeping", on a scoreboard that the scorekeeper page opened
// in a window of its own (its Scoreboard button). On a touchscreen with no
// keyboard that window would otherwise cover the scorekeeper page with no
// way back. It only shows in such a window (one with an opener), never on
// a TV that opened the scoreboard itself, and it closes the window, which
// a page may do to a window it was opened in by another page.
import { useEffect, useState } from "react";
import { Icon } from "../ui/icons";

export function CloseBoardButton() {
  const [opened, setOpened] = useState(false);
  useEffect(() => {
    // Only known once the page is in a browser.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOpened(window.opener !== null);
  }, []);
  if (!opened) return null;
  return (
    <button
      type="button"
      className="btn fixed left-[1.4vh] top-[1.4vh] z-30 min-h-12 gap-2 px-4 text-base"
      onClick={() => window.close()}
      data-close-board
    >
      <Icon name="close" className="h-5 w-5" />
      Back to scorekeeping
    </button>
  );
}
