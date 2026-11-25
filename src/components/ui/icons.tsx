// A few small line icons for the organiser's pages, drawn here so nothing
// is fetched from outside the hall. Each is 24 by 24, stroked in the
// current text colour, and hidden from screen readers: the text beside it
// says what it is.
type IconName =
  | "home"
  | "rings"
  | "matches"
  | "checkIn"
  | "fighters"
  | "divisions"
  | "planner"
  | "settings"
  | "menu"
  | "close"
  | "more"
  | "screen"
  | "clock"
  | "alert"
  | "activity"
  | "flask"
  | "bracket";

const PATHS: Record<IconName, string> = {
  home: "M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z",
  rings: "M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8",
  matches: "M5 5l9 9M14 5l-9 9M15 15l4 4M19 15l-4 4M4 20h6M14 4h6",
  checkIn: "M4 12l5 5L20 6",
  fighters: "M9 11a4 4 0 1 0 0-8a4 4 0 1 0 0 8M2 21v-1a6 6 0 0 1 12 0v1M17 11a3 3 0 1 0 0-6M22 21v-1a5 5 0 0 0-4-4.9",
  divisions: "M4 5h16M4 12h16M4 19h10",
  planner: "M4 5h16v15H4zM4 10h16M9 3v4M15 3v4",
  settings: "M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6M19 12l2-1-1-3-2 .3-1.4-1.4L17 5l-3-1-1 2h-2l-1-2-3 1 .3 2L6 8.3 4 8 3 11l2 1v0l-2 1 1 3 2-.3 1.4 1.4L7 19l3 1 1-2h2l1 2 3-1-.3-2 1.4-1.4 2 .3 1-3z",
  menu: "M4 6h16M4 12h16M4 18h16",
  close: "M6 6l12 12M18 6L6 18",
  more: "M5 12h.01M12 12h.01M19 12h.01",
  screen: "M3 5h18v11H3zM8 20h8M12 16v4",
  clock: "M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M12 7v5l3 2",
  alert: "M12 3l10 18H2zM12 10v5M12 18h.01",
  activity: "M3 12h4l3-8 4 16 3-8h4",
  flask: "M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3M7 15h10",
  bracket: "M3 4h6v6M3 20h6v-6M9 7h3v10H9M12 12h4M16 9h5v6h-5z",
};

export type { IconName };

export function Icon({ name, className = "h-5 w-5" }: { name: IconName; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={`shrink-0 ${className}`} fill="none" stroke="currentColor" strokeWidth={name === "more" ? 3 : 1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}
