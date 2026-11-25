"use client";

// The organiser desk's frame: the side menu with every desk page, grouped
// the way an event runs, and the line saying who is signed in.
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { APP_NAME, APP_VERSION } from "@/lib/app";
import { api } from "@/lib/client/api";
import { Logo } from "../Logo";
import { AppShell, type NavGroup } from "../ui/AppShell";
import { Button } from "../ui/parts";

export type DeskPage = "today" | "rings" | "matches" | "checkIn" | "planner" | "brackets" | "divisions" | "fighters" | "settings";

export const DESK_PAGES: Record<DeskPage, { href: string; label: string }> = {
  today: { href: "/desk", label: "Today" },
  rings: { href: "/desk/rings", label: "Rings and screens" },
  matches: { href: "/desk/matches", label: "Matches" },
  checkIn: { href: "/desk/check-in", label: "Check-in" },
  planner: { href: "/desk/planner", label: "Day planner" },
  brackets: { href: "/desk/brackets", label: "Pools and brackets" },
  divisions: { href: "/desk/divisions", label: "Divisions" },
  fighters: { href: "/desk/fighters", label: "Fighters" },
  settings: { href: "/desk/settings", label: "Settings" },
};

export function DeskShell({
  page,
  eventName,
  logo,
  organiser,
  badges = {},
  crumb,
  children,
}: {
  page: DeskPage;
  eventName?: string;
  logo?: string | null;
  organiser?: string;
  // Counts beside menu items. "checkIn" is drawn as a warning.
  badges?: Partial<Record<DeskPage, number>>;
  // The last part of "Desk / ..." when it is not the page's name, such as
  // a division's name.
  crumb?: string;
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
  const groups: NavGroup[] = [
    { label: "During the event", items: [item("today", "home"), item("rings", "rings"), item("matches", "matches"), item("checkIn", "checkIn"), item("planner", "planner"), item("brackets", "bracket")] },
    { label: "Set up", items: [item("divisions", "divisions"), item("fighters", "fighters"), item("settings", "settings")] },
  ];
  const breadcrumb = page === "today" && !crumb ? ["Desk", "Today"] : ["Desk", ...(crumb ? [DESK_PAGES[page].label, crumb] : [DESK_PAGES[page].label])];

  return (
    <AppShell
      breadcrumb={breadcrumb}
      groups={groups}
      brand={
        <a href="/desk" className="flex min-h-12 items-center gap-3">
          {logo ? (
            <Logo src={logo} className="h-11 max-w-16" />
          ) : (
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-accent text-lg font-black text-black" aria-hidden="true">
              OR
            </span>
          )}
          <span className="min-w-0">
            <span className="block text-sm font-semibold uppercase tracking-[0.08em] text-faint">{APP_NAME} desk</span>
            <span className="block truncate text-lg font-bold">{eventName ?? "Organiser desk"}</span>
          </span>
        </a>
      }
      footer={
        <div className="flex flex-col gap-2">
          {organiser && <p className="truncate text-base text-soft">Signed in as {organiser}</p>}
          <Button small onClick={signOut}>
            Sign out
          </Button>
          <p className="text-sm text-faint">Version {APP_VERSION}</p>
        </div>
      }
    >
      {children}
    </AppShell>
  );
}
