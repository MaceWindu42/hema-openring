"use client";

// The organiser desk's frame: the side menu with every desk page, grouped
// as set up (in the order it is done), on the day and the rest, and the line
// saying who is signed in. A check-in
// helper's menu has only Check-in and Today: the server refuses them the
// rest (see src/lib/staff-roles.ts).
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { APP_NAME, APP_VERSION } from "@/lib/app";
import { api } from "@/lib/client/api";
import { LogoOrMark } from "../OpenRingMark";
import { AppShell, type NavGroup } from "../ui/AppShell";
import { Button, ButtonLink } from "../ui/parts";

export type DeskPage = "today" | "rings" | "stations" | "matches" | "checkIn" | "planner" | "brackets" | "divisions" | "schedule" | "fighters" | "settings" | "help";

export const DESK_PAGES: Record<DeskPage, { href: string; label: string }> = {
  today: { href: "/desk", label: "Today" },
  rings: { href: "/desk/rings", label: "Rings and screens" },
  stations: { href: "/desk/stations", label: "Ring stations" },
  matches: { href: "/desk/matches", label: "Matches" },
  checkIn: { href: "/desk/check-in", label: "Check-in" },
  planner: { href: "/desk/planner", label: "Day planner" },
  brackets: { href: "/desk/brackets", label: "Pools and brackets" },
  divisions: { href: "/desk/divisions", label: "Divisions" },
  schedule: { href: "/desk/schedule", label: "Schedule" },
  fighters: { href: "/desk/fighters", label: "Fighters" },
  settings: { href: "/desk/settings", label: "Settings" },
  help: { href: "/desk/help", label: "Help" },
};

export function DeskShell({
  page,
  eventName,
  logo,
  organiser,
  badges = {},
  crumb,
  dayTitle,
  helper = false,
  children,
}: {
  // Null for a page that is not in the menu.
  page: DeskPage | null;
  eventName?: string;
  logo?: string | null;
  organiser?: string;
  // Counts beside menu items. "checkIn" is drawn as a warning.
  badges?: Partial<Record<DeskPage, number>>;
  // The last part of "Desk / ..." when it is not the page's name, such as
  // a division's name.
  crumb?: string;
  // On an event of several days, the running day as "Day 2 of 3,
  // Saturday", shown at the top of every page.
  dayTitle?: string;
  // A check-in helper is signed in.
  helper?: boolean;
  children: ReactNode;
}) {
  const router = useRouter();
  const signOut = async () => {
    await api("/api/auth/sign-out", { method: "POST", body: {} }).catch(() => null);
    router.replace("/sign-in");
  };
  const item = (id: DeskPage, icon: NavGroup["items"][number]["icon"]) => ({
    href: DESK_PAGES[id].href,
    label: DESK_PAGES[id].label,
    icon,
    active: id === page,
    badge: badges[id] ?? null,
    badgeTone: id === "checkIn" || id === "today" ? ("warn" as const) : ("neutral" as const),
  });
  const groups: NavGroup[] = helper
    ? [{ label: "At the door", items: [item("checkIn", "checkIn"), item("today", "home")] }]
    : [
        // Today stands alone, with no heading over it.
        { label: "", items: [item("today", "home")] },
        { label: "Set up", items: [item("divisions", "divisions"), item("fighters", "fighters"), item("rings", "rings"), item("schedule", "schedule")] },
        { label: "On the day", items: [item("checkIn", "checkIn"), item("matches", "matches"), item("brackets", "bracket"), item("planner", "planner")] },
        { label: "More", items: [item("stations", "station"), item("settings", "settings"), item("help", "help")] },
      ];
  const breadcrumb =
    page === null
      ? ["Desk", ...(crumb ? [crumb] : [])]
      : page === "today" && !crumb
        ? ["Desk", "Today"]
        : ["Desk", ...(crumb ? [DESK_PAGES[page].label, crumb] : [DESK_PAGES[page].label])];

  return (
    <AppShell
      breadcrumb={breadcrumb}
      groups={groups}
      actions={
        dayTitle ? (
          <a href="/desk#running-day" className="inline-flex min-h-12 items-center rounded-full border border-accent px-3 text-sm font-semibold text-white hover:bg-raised" data-desk-day>
            <span className="sm:hidden">{dayTitle.split(",")[0]}</span>
            <span className="hidden sm:inline">{dayTitle}</span>
          </a>
        ) : undefined
      }
      brand={
        <a href="/desk" className="flex min-h-12 items-center gap-3">
          <LogoOrMark src={logo} className="h-11 max-w-16 rounded-xl" />
          <span className="min-w-0">
            <span className="block text-sm font-semibold uppercase tracking-label text-faint">{APP_NAME} desk</span>
            <span className="line-clamp-2 break-words text-lg font-bold leading-snug" title={eventName ?? undefined}>
              {eventName ?? "Organiser desk"}
            </span>
          </span>
        </a>
      }
      account={
        <>
          <p className="hidden text-right text-sm leading-tight text-faint xl:block" data-signed-in>
            {organiser && (
              <span className="block max-w-48 truncate" title={`Signed in as ${organiser}`}>
                Signed in as {organiser}
              </span>
            )}
            <span className="block">Version {APP_VERSION}</span>
          </p>
          <ButtonLink
            small
            icon="help"
            href={DESK_PAGES.help.href}
            variant={page === "help" ? "primary" : "secondary"}
            aria-current={page === "help" ? "page" : undefined}
            title={DESK_PAGES.help.label}
          >
            Help
          </ButtonLink>
          <Button small icon="signOut" onClick={signOut} title={organiser ? `Sign out ${organiser}, version ${APP_VERSION}` : undefined}>
            Sign out
          </Button>
        </>
      }
      footer={
        <div className="flex flex-col gap-2">
          {/* Help sits here, not in the menu, so it is in view however long
              the menu is. On a wide screen it is in the top bar. */}
          <div className="grid grid-cols-2 gap-2">
            <ButtonLink
              small
              icon="help"
              href={DESK_PAGES.help.href}
              variant={page === "help" ? "primary" : "secondary"}
              aria-current={page === "help" ? "page" : undefined}
              title={DESK_PAGES.help.label}
            >
              Help
            </ButtonLink>
            <Button small icon="signOut" onClick={signOut}>
              Sign out
            </Button>
          </div>
          <p className="truncate text-sm text-faint" title={organiser ? `Signed in as ${organiser}` : undefined}>
            {organiser ? `Signed in as ${organiser}, version ${APP_VERSION}` : `Version ${APP_VERSION}`}
          </p>
        </div>
      }
    >
      {children}
    </AppShell>
  );
}
