"use client";

// Tabs and the "More" menu, shared by the organiser's pages.
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Icon } from "./icons";

export interface TabItem {
  id: string;
  label: string;
  // A small count or word beside the label, such as how many are waiting.
  badge?: string | number;
  // A link instead of a button, so the choice is in the address and the
  // back button works.
  href?: string;
}

// A row of tabs that wraps onto more lines when there are many (20 rings
// fit at 375px wide), so the page never scrolls sideways. "pills" is the
// smaller outer choice that sits above a row of tabs, such as the day, so
// the two rows never look the same: rounded chips with their label before
// them, and no bar behind.
export function Tabs({
  items,
  value,
  onChange,
  label,
  variant = "bar",
  title,
}: {
  items: TabItem[];
  value: string;
  onChange?: (id: string) => void;
  label: string;
  variant?: "bar" | "pills";
  // Shown before the pills, such as "Day".
  title?: string;
}) {
  const pills = variant === "pills";
  return (
    <div className={pills ? "flex flex-wrap items-center gap-2" : "flex flex-wrap gap-1.5 rounded-2xl border border-line bg-panel p-1.5"} role="tablist" aria-label={label}>
      {pills && title && (
        <span className="mr-1 text-sm font-semibold uppercase tracking-label text-faint" aria-hidden="true">
          {title}
        </span>
      )}
      {items.map((item) => {
        const selected = item.id === value;
        const look = pills
          ? `inline-flex min-h-12 items-center gap-2 rounded-full border-2 px-4 text-base font-semibold ${
              selected ? "border-accent bg-accent-soft text-white" : "border-line text-soft hover:border-soft hover:text-white"
            }`
          : `inline-flex min-h-12 items-center gap-2 rounded-xl px-4 text-base font-semibold ${
              selected ? "bg-raised text-white shadow-tab" : "text-soft hover:bg-raised/60 hover:text-white"
            }`;
        const inner = (
          <>
            {item.label}
            {item.badge !== undefined && item.badge !== "" && (
              <span className={`digits rounded-full px-2 text-sm ${selected ? "bg-ink text-white" : "bg-raised text-soft"}`}>{item.badge}</span>
            )}
          </>
        );
        return item.href ? (
          <a key={item.id} href={item.href} role="tab" aria-selected={selected} className={look}>
            {inner}
          </a>
        ) : (
          <button key={item.id} type="button" role="tab" aria-selected={selected} className={look} onClick={() => onChange?.(item.id)}>
            {inner}
          </button>
        );
      })}
    </div>
  );
}

// A "More" button that opens a short list of actions, so a row shows one
// button instead of five. Closes on a choice, a tap outside or Escape.
// "button" replaces the words on the button ("More"), such as "Move".
export function MoreMenu({ label, children, disabled, button }: { label: string; children: (close: () => void) => ReactNode; disabled?: boolean; button?: string }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const away = (event: MouseEvent | TouchEvent) => {
      if (box.current && !box.current.contains(event.target as Node)) setOpen(false);
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", away);
    document.addEventListener("touchstart", away);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("touchstart", away);
      document.removeEventListener("keydown", key);
    };
  }, [open]);
  return (
    <div className="relative" ref={box}>
      <button
        type="button"
        className="btn btn-small min-w-12"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={id}
        aria-label={label}
        disabled={disabled}
        onClick={() => setOpen((now) => !now)}
      >
        {button ? (
          <span>{button}</span>
        ) : (
          <>
            <Icon name="more" />
            <span className="hidden sm:inline">More</span>
          </>
        )}
      </button>
      {open && (
        <div id={id} role="menu" className="absolute right-0 z-30 mt-1 flex w-64 max-w-[calc(100vw-2rem)] flex-col gap-1 rounded-xl border border-line bg-panel p-1.5 shadow-overlay">
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

// One action in a "More" menu.
export function MenuItem({ onSelect, disabled, danger, children }: { onSelect: () => void; disabled?: boolean; danger?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      onClick={onSelect}
      className={`flex min-h-12 w-full items-center rounded-lg px-3 text-left text-base font-semibold hover:bg-raised disabled:cursor-not-allowed disabled:text-faint disabled:hover:bg-transparent ${danger ? "text-danger" : "text-white"}`}
    >
      {children}
    </button>
  );
}
