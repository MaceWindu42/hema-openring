"use client";

// A small control that makes a screen fill the display it is on. It is only
// shown while the page is not already full screen, and the Esc key leaves
// full screen again. Nothing else on a scoreboard or overview needs a click.
//
// It sits in the bottom corner, over whatever the page shows there, so it
// only shows for a short while: it goes away by itself when the mouse has
// been still for "fadeAfterMs" (4 seconds unless told otherwise), and comes
// back when the mouse moves, the screen is touched or a key is pressed. It
// stays on the page while hidden, so the Tab key still reaches it, and it
// shows as soon as it has the focus. It appears and goes with a plain cut,
// never a fade (see docs/DESIGN.md), so "reduce motion" has nothing to
// stop. It is only on the TV pages, so its words are the TV's caption size.
import { useEffect, useState } from "react";
import { Icon } from "./ui/icons";

export function FullScreenButton({ fadeAfterMs = 4000 }: { fadeAfterMs?: number }) {
  const [available, setAvailable] = useState(false);
  const [full, setFull] = useState(false);
  const [awake, setAwake] = useState(true);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    const update = () => setFull(document.fullscreenElement !== null);
    // Whether full screen is on offer is only known once the page is in a browser.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setAvailable(document.fullscreenEnabled === true);
    update();
    document.addEventListener("fullscreenchange", update);
    return () => document.removeEventListener("fullscreenchange", update);
  }, []);

  useEffect(() => {
    if (!fadeAfterMs) return;
    let timer = setTimeout(() => setAwake(false), fadeAfterMs);
    const stir = () => {
      setAwake(true);
      clearTimeout(timer);
      timer = setTimeout(() => setAwake(false), fadeAfterMs);
    };
    const events = ["pointermove", "pointerdown", "keydown"] as const;
    for (const name of events) window.addEventListener(name, stir);
    return () => {
      clearTimeout(timer);
      for (const name of events) window.removeEventListener(name, stir);
    };
  }, [fadeAfterMs]);

  if (!available || full) return null;
  const shown = awake || focused;
  return (
    <button
      type="button"
      className={`btn fixed bottom-[1.4vh] right-[1.4vh] z-20 min-h-[min(3.4vw,6vh)] gap-[0.5vw] px-[1vw] py-[0.4vh] text-tv-caption ${shown ? "" : "pointer-events-none opacity-0"}`}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onClick={() => void document.documentElement.requestFullscreen().catch(() => undefined)}
      data-full-screen={shown ? "shown" : "hidden"}
    >
      <Icon name="fullScreen" className="h-[1em] w-[1em]" />
      Full screen
    </button>
  );
}
