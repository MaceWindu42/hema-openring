"use client";

// A small control that makes a screen fill the display it is on. It is only
// shown while the page is not already full screen, and the Esc key leaves
// full screen again. Nothing else on a scoreboard or overview needs a click.
//
// With "fadeAfterMs", the button also goes away by itself when the mouse has
// been still for that long, and comes back when it moves. That suits a TV
// that nobody is sitting at.
import { useEffect, useState } from "react";
import { Icon } from "./ui/icons";

export function FullScreenButton({ fadeAfterMs }: { fadeAfterMs?: number }) {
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
      className="btn btn-small fixed bottom-3 right-3 z-20 opacity-80"
      onClick={() => void document.documentElement.requestFullscreen().catch(() => undefined)}
    >
      <Icon name="fullScreen" className="h-4 w-4" />
      Full screen
    </button>
  );
}
