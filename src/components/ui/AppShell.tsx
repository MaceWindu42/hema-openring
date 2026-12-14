"use client";

// The frame of the organiser's pages: a side menu on the left and the page
// on the right. On a wide screen the menu is always there. On a narrow one
// (a phone at the door) it hides behind a Menu button in the slim bar at
// the top and slides in over the page.
//
// On a wide screen the menu holds only the pages, so every item is in view
// on a 1280 by 720 laptop without scrolling: who is signed in, Help and
// Sign out sit at the right of the top bar instead ("account"). On a narrow
// screen they are at the foot of the slide-in menu ("footer").
import { useEffect, useState, type ReactNode } from "react";
import { Icon, type IconName } from "./icons";

export interface NavItem {
  href: string;
  label: string;
  icon: IconName;
  active?: boolean;
  // A small count beside the item, such as people sent to the gear table.
  badge?: number | string | null;
  // "warn" draws the count in the warning colour.
  badgeTone?: "warn" | "neutral";
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

export function AppShell({
  brand,
  groups,
  footer,
  breadcrumb,
  actions,
  account,
  children,
}: {
  // The top of the menu: the app and the event.
  brand: ReactNode;
  groups: NavGroup[];
  // The bottom of the slide-in menu on a narrow screen: who is signed in,
  // and signing out.
  footer?: ReactNode;
  // The same on a wide screen, at the right of the top bar.
  account?: ReactNode;
  // Where this page is, as "Desk" then the page's name.
  breadcrumb: string[];
  // Actions at the right of the top bar.
  actions?: ReactNode;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [open]);

  const menu = (
    <div className="flex h-full flex-col">
      <div className="border-b border-line p-4 pr-16 lg:p-3 lg:pr-3">{brand}</div>
      <nav className="flex-1 overflow-y-auto p-3 lg:py-2" aria-label="Desk pages">
        {groups.map((group, index) => (
          <div key={group.label} className={index > 0 ? "mt-5 lg:mt-3" : ""}>
            <p className="mb-1.5 px-3 text-sm font-semibold uppercase tracking-label text-faint lg:mb-1">{group.label}</p>
            <ul className="flex flex-col gap-0.5 lg:gap-0">
              {group.items.map((item) => (
                <li key={item.href}>
                  <a
                    href={item.href}
                    aria-current={item.active ? "page" : undefined}
                    className={`relative flex min-h-12 items-center gap-3 rounded-xl px-3 text-base font-semibold ${
                      item.active ? "bg-raised text-white" : "text-soft hover:bg-raised/60 hover:text-white"
                    }`}
                    onClick={() => setOpen(false)}
                  >
                    {item.active && <span className="absolute left-0 top-2.5 h-7 w-1 rounded-r-full bg-accent" aria-hidden="true" />}
                    <Icon name={item.icon} className={`h-5 w-5 ${item.active ? "text-accent" : ""}`} />
                    <span className="min-w-0 flex-1 truncate" title={item.label}>
                      {item.label}
                    </span>
                    {item.badge !== undefined && item.badge !== null && item.badge !== "" && item.badge !== 0 && (
                      <span
                        className={`digits rounded-full px-2 text-sm font-bold ${item.badgeTone === "warn" ? "bg-warn text-ink" : "bg-raised text-soft ring-1 ring-line"}`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
      {footer && <div className={`border-t border-line p-4 ${account ? "lg:hidden" : ""}`}>{footer}</div>}
    </div>
  );

  return (
    <div className="flex min-h-dvh w-full">
      <aside className="sticky top-0 hidden h-dvh w-72 shrink-0 border-r border-line bg-panel lg:block print:hidden">{menu}</aside>

      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button type="button" className="absolute inset-0 h-full w-full bg-black/60" aria-label="Close the menu" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-80 max-w-[85vw] border-r border-line bg-panel shadow-overlay" role="dialog" aria-modal="true" aria-label="Desk pages">
            <button type="button" className="btn btn-quiet absolute right-2 top-2 min-w-12 px-3" aria-label="Close the menu" onClick={() => setOpen(false)}>
              <Icon name="close" />
            </button>
            {menu}
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex min-h-16 items-center gap-2 border-b border-line bg-ink/95 px-3 py-2 backdrop-blur lg:px-8 print:hidden">
          <button type="button" className="btn btn-quiet px-3 lg:hidden" aria-label="Open the menu" aria-expanded={open} onClick={() => setOpen(true)}>
            <Icon name="menu" />
            <span>Menu</span>
          </button>
          <nav aria-label="You are here" className="min-w-0 flex-1">
            <ol className="flex min-w-0 items-center gap-2 text-base">
              {breadcrumb.map((part, index) => (
                <li key={`${part}-${index}`} className={`flex min-w-0 items-center gap-2 ${index < breadcrumb.length - 1 ? "hidden text-soft sm:flex" : "font-semibold"}`}>
                  {index > 0 && (
                    <span className="hidden text-faint sm:inline" aria-hidden="true">
                      /
                    </span>
                  )}
                  <span className="truncate" title={part}>
                    {part}
                  </span>
                </li>
              ))}
            </ol>
          </nav>
          {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
          {account && <div className="hidden shrink-0 items-center gap-2 lg:flex">{account}</div>}
        </header>
        <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-5 px-4 pb-20 pt-5 lg:px-8 lg:pt-8">{children}</main>
      </div>
    </div>
  );
}
