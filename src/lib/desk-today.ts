// What the desk's Today page points out, worked out from the desk's data:
// the things that need attention now, and for a first-time organiser, how
// far getting ready has got. Plain functions, so they can be tested.
//
// No server-only imports: used by pages in the browser as well.
import type { DeskData } from "./server/desk";

// "Ring 3", "Rings 1 and 2", "Rings 1, 2 and 5".
export function ringList(numbers: readonly number[]): string {
  if (numbers.length === 1) return `Ring ${numbers[0]}`;
  return `Rings ${numbers.slice(0, -1).join(", ")} and ${numbers[numbers.length - 1]}`;
}

export interface Alert {
  // "warn" needs doing now. "accent" is happening now. "neutral" is worth
  // knowing.
  tone: "warn" | "accent" | "neutral";
  text: string;
  // The page that deals with it.
  href: string;
  // A person sent to the gear table, whose gear can be passed from here.
  gearHold?: { personId: string; divisionId: string; name: string };
}

export function deskAlerts(data: DeskData): Alert[] {
  const alerts: Alert[] = [];
  for (const clash of data.liveClashes) alerts.push({ tone: "warn", text: clash, href: "/desk/matches" });
  for (const hold of data.gearHolds) {
    alerts.push({
      tone: "warn",
      text: `${hold.name} was sent to the gear table (${hold.division}): ${hold.note || "gear to check again"}. Their matches in that division wait until their gear is passed.`,
      href: "/desk/check-in",
      gearHold: { personId: hold.personId, divisionId: hold.divisionId, name: hold.name },
    });
  }
  for (const number of data.ringClashes) {
    alerts.push({ tone: "warn", text: `Two screens are set as ring ${number}. Scores entered on either will count.`, href: "/desk/rings" });
  }
  // Rings with matches waiting and no screen, or a screen that has gone
  // quiet, each said once for all the rings it applies to, so twenty rings
  // do not make twenty lines.
  const busyRings = data.rings.filter((ring) => ring.status.waiting > 0 || ring.status.onNow !== null);
  const noScreen = busyRings.filter((ring) => ring.status.screens === 0).map((ring) => ring.number);
  const quiet = busyRings.filter((ring) => ring.status.screens > 0 && ring.status.connectedScreens === 0).map((ring) => ring.number);
  if (noScreen.length > 0) {
    alerts.push({
      tone: "warn",
      text: `${ringList(noScreen)} ${noScreen.length === 1 ? "has" : "have"} matches waiting and no screen. Open the start-up address on ${noScreen.length === 1 ? "its screen" : "their screens"}.`,
      href: "/desk/rings",
    });
  }
  if (quiet.length > 0) {
    alerts.push({ tone: "warn", text: `${ringList(quiet)}: the screen is not connected.`, href: "/desk/rings" });
  }
  for (const ring of data.rings) {
    for (const match of ring.matches) {
      if (match.call) alerts.push({ tone: "accent", text: `Ring ${ring.number}: ${match.call}.`, href: `/desk/matches?ring=${ring.number}` });
    }
    // The first match on the ring that is being passed over, and why.
    const held = ring.matches.find((match) => match.status === "waiting" && match.waitingFor !== null);
    if (held && !data.gearHolds.some((hold) => held.waitingFor?.includes(hold.name))) {
      alerts.push({ tone: "neutral", text: `Ring ${ring.number}: ${held.waitingFor}. ${held.red} against ${held.blue} keeps its place.`, href: `/desk/matches?ring=${ring.number}` });
    }
  }
  return alerts;
}

export interface ReadyStep {
  id: string;
  label: string;
  // How far it has got, in a few words.
  detail: string;
  done: boolean;
  href: string;
}

// The steps to get an event ready, in order. The list folds away once
// every step is done.
export function readySteps(data: DeskData): ReadyStep[] {
  // People, not entries: someone in two divisions checks in once.
  const entered = data.fighters.filter((fighter) => fighter.divisions.length > 0).length;
  const checkedIn = data.fighters.filter((fighter) => fighter.divisions.length > 0 && fighter.checkedIn).length;
  const touched = data.divisions.length > 1 || data.divisions.some((division) => division.name !== "Open" || division.fighters > 0);
  const withScreen = data.rings.filter((ring) => ring.status.screens > 0).length;
  const drawable = data.divisions.filter((division) => division.fighters >= 2);
  const drawn = drawable.filter((division) => division.started);
  const count = (value: number, what: string) => `${value} ${what}${value === 1 ? "" : "s"}`;
  return [
    { id: "event", label: "Event set up", detail: data.tournament.name, done: true, href: "/desk/settings" },
    { id: "divisions", label: "Divisions added", detail: count(data.divisions.length, "division"), done: touched, href: "/desk/divisions" },
    { id: "fighters", label: "Fighters added", detail: count(data.fighters.length, "fighter"), done: data.fighters.length >= 2, href: "/desk/fighters" },
    {
      id: "rings",
      label: "Rings set",
      detail: count(data.tournament.ringCount, "ring"),
      done: data.tournament.ringCount > 1 || withScreen > 0,
      href: "/desk/rings",
    },
    {
      id: "screens",
      label: "Ring screens joined",
      detail: `${withScreen} of ${data.tournament.ringCount}`,
      done: withScreen >= data.tournament.ringCount,
      href: "/desk/rings",
    },
    { id: "checkIn", label: "People checked in", detail: `${checkedIn} of ${entered}`, done: entered > 0 && checkedIn >= entered, href: "/desk/check-in" },
    {
      id: "pools",
      label: "Pools drawn",
      detail: drawable.length === 0 ? "No division has two people yet" : `${drawn.length} of ${count(drawable.length, "division")}`,
      done: drawable.length > 0 && drawn.length === drawable.length,
      href: "/desk/divisions",
    },
  ];
}

// The counts beside the desk menu: things needing attention on Today, and
// people sent to the gear table on Check-in.
export function deskBadges(data: DeskData): { today: number; checkIn: number } {
  return { today: deskAlerts(data).filter((alert) => alert.tone === "warn").length, checkIn: data.gearHolds.length };
}
