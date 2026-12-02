"use client";

// The on-screen keypad for the event code, so a ring station's touchscreen
// needs no keyboard plugged in. It is open by itself on a touchscreen,
// closed where there is a mouse, and either can be changed with Show or
// Hide the keypad (remembered in this browser). A real keyboard keeps
// working in the box whether it is open or not. The keys and what they do
// are in src/lib/keypad.ts.
import { useCallback, useSyncExternalStore } from "react";
import { CODE_KEY_ROWS, KEYPAD_STORAGE_KEY, keypadOpen, pressKey, readSaved } from "@/lib/keypad";
import { Icon } from "../ui/icons";

const COARSE = "(any-pointer: coarse)";
// Tailwind's sm: phones are narrower, and bring their own keyboard.
const WIDE = "(min-width: 640px)";

// Showing or hiding the keypad on this page tells the other listeners too.
const listeners = new Set<() => void>();

function subscribe(callback: () => void) {
  const queries = [window.matchMedia(COARSE), window.matchMedia(WIDE)];
  for (const query of queries) query.addEventListener("change", callback);
  window.addEventListener("storage", callback);
  listeners.add(callback);
  return () => {
    for (const query of queries) query.removeEventListener("change", callback);
    window.removeEventListener("storage", callback);
    listeners.delete(callback);
  };
}

function savedChoice(): "shown" | "hidden" | null {
  try {
    return readSaved(window.localStorage.getItem(KEYPAD_STORAGE_KEY));
  } catch {
    return null;
  }
}

// "open", "closed", or "none" on a narrow screen, where it is not offered.
type KeypadState = "open" | "closed" | "none";

function snapshot(): KeypadState {
  const wide = window.matchMedia(WIDE).matches;
  if (!wide) return "none";
  return keypadOpen({ coarse: window.matchMedia(COARSE).matches, wide, saved: savedChoice() }) ? "open" : "closed";
}

export function useKeypad(): [KeypadState, (open: boolean) => void] {
  const state = useSyncExternalStore(subscribe, snapshot, () => "none" as KeypadState);
  const choose = useCallback((open: boolean) => {
    try {
      window.localStorage.setItem(KEYPAD_STORAGE_KEY, open ? "shown" : "hidden");
    } catch {
      // A browser that keeps nothing still opens and closes it for now.
    }
    for (const listener of listeners) listener();
  }, []);
  return [state, choose];
}

// The keys. Pressing one never takes the cursor out of the box, so a
// keyboard plugged in later still types there.
export function CodeKeypad({ code, onChange, canContinue }: { code: string; onChange: (code: string) => void; canContinue: boolean }) {
  const keep = (event: React.MouseEvent) => event.preventDefault();
  const key = "btn digits min-h-[4.5rem] px-0 text-3xl font-bold";
  return (
    <div className="grid w-full grid-cols-10 gap-2" role="group" aria-label="Keypad for the event code" data-keypad>
      {CODE_KEY_ROWS.map((row, index) => (
        <div key={index} className="contents">
          {row.map((character) => (
            <button key={character} type="button" className={key} onMouseDown={keep} onClick={() => onChange(pressKey(code, character))} data-key={character}>
              {character}
            </button>
          ))}
          {index === 2 && (
            <button type="button" className="btn min-h-[4.5rem] flex-col gap-0 px-0 text-base" onMouseDown={keep} onClick={() => onChange(pressKey(code, "delete"))} disabled={code.length === 0} data-key="delete">
              <Icon name="backspace" className="h-7 w-7" />
              Delete
            </button>
          )}
          {index === 3 && (
            <button type="submit" className="btn btn-primary col-span-3 min-h-[4.5rem] text-2xl font-bold" onMouseDown={keep} disabled={!canContinue} data-key="continue">
              <Icon name="key" className="h-6 w-6" />
              Continue
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
