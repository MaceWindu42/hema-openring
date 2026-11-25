"use client";

// A small control that makes a screen fill the display it is on. It is only
// shown while the page is not already full screen, and the Esc key leaves
// full screen again. Nothing else on a scoreboard or overview needs a click.
//
// It goes away by itself when the mouse has been still for "fadeAfterMs"
// (6 seconds unless told otherwise), and comes back when it moves. That
// suits a TV that nobody is sitting at. It is only on the TV pages, so its
// words are the TV's caption size.
import { useEffect, useState } from "react";
import { Icon } from "./ui/icons";

export function FullScreenButton({ fadeAfterMs = 6000 }: { fadeAfterMs?: number }) {
  const [available, setAvailable] = useState(false);
  const [full, setFull] = useState(false);
  const [awake, setAwake] = useState(true);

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
    window.addEventListener("pointermove", stir);
    window.addEventListener("pointerdown", stir);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pointermove", stir);
      window.removeEventListener("pointerdown", stir);
    };
  }, [fadeAfterMs]);

  if (!available || full || !awake) return null;
  return (
    <button
      type="button"
      className="btn fixed bottom-[1.4vh] right-[1.4vh] z-20 min-h-[min(3.4vw,6vh)] gap-[0.5vw] px-[1vw] py-[0.4vh] text-tv-caption"
      onClick={() => void document.documentElement.requestFullscreen().catch(() => undefined)}
    >
      <Icon name="fullScreen" className="h-[1em] w-[1em]" />
      Full screen
    </button>
  );
}
