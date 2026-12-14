// What the desk's Today page points out, worked out from the desk's data:
// the things that need attention now, and the menu's counts. The "Next
// step" guide is src/lib/guide.ts. Plain functions, so they can be tested.
//
// No server-only imports: used by pages in the browser as well.
import { formatClock } from "./scoring/describe";
import type { DeskData } from "./server/desk";

// "Ring 3", "Rings 1 and 2", "Rings 1, 2 and 5".
export function ringList(numbers: readonly number[]): string {
  if (numbers.length === 1) return `Ring ${numbers[0]}`;
  return `Rings ${numbers.slice(0, -1).join(", ")} and ${numbers[numbers.length - 1]}`;
}

// "Ana", "Ana and Bo", "Ana, Bo and Cy".
function listNames(names: readonly string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

export interface Alert {
  // "warn" needs doing now. "accent" is happening now. "info" is a state
  // to know about, such as a medical hold. "neutral" is worth knowing.
  tone: "warn" | "accent" | "info" | "neutral";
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
    // A fighter being seen by first aid: the organiser should know.
    const held = ring.matches.find((match) => match.status === "on now" && match.state === "medicalHold");
    if (held) {
      const since = held.holdSince ?? null;
      const forHow = since === null ? "" : ` On hold for ${formatClock(Math.max(0, data.serverNow - since))}.`;
      alerts.push({ tone: "info", text: `Ring ${ring.number}: medical hold. ${held.red} against ${held.blue} is paused.${forHow}`, href: `/desk/matches?ring=${ring.number}` });
    }
    for (const match of ring.matches) {
      if (match.call) alerts.push({ tone: "accent", text: `Ring ${ring.number}: ${match.call}.`, href: `/desk/matches?ring=${ring.number}` });
    }
    // The first match on the ring that is being passed over, and why.
    const passed = ring.matches.find((match) => match.status === "waiting" && match.waitingFor !== null);
    if (passed && !data.gearHolds.some((hold) => passed.waitingFor?.includes(hold.name))) {
      alerts.push({ tone: "neutral", text: `Ring ${ring.number}: ${passed.waitingFor}. ${passed.red} against ${passed.blue} keeps its place.`, href: `/desk/matches?ring=${ring.number}` });
    }
  }
  // People who checked in after their division's draw, so are not in it.
  for (const division of data.divisions) {
    const late = division.arrivedAfterDraw;
    if (late.names.length === 0) continue;
    const who = late.names.length === 1 ? `${late.names[0]} checked in` : `${listNames(late.names)} checked in`;
    const where = division.run.pooled ? "the pools" : "the bracket";
    alerts.push({
      tone: late.canRedraw ? "warn" : "neutral",
      text: late.canRedraw
        ? `Arrived after the draw: ${who} after ${division.name}'s draw, so ${late.names.length === 1 ? "is" : "are"} not in ${where}. ${division.run.pooled ? "Until the first pool match starts you can draw the pools again." : "Until the first bracket match starts you can take the bracket back and make it again."}`
        : `Arrived after the draw: ${who} after ${division.name}'s draw, so ${late.names.length === 1 ? "is" : "are"} not in ${where}, which ${division.run.pooled ? "are" : "is"} fixed now.`,
      href: `/desk/division/${division.id}`,
    });
  }
  const rehearsal = rehearsalAlert(data);
  if (rehearsal) alerts.push(rehearsal);
  const reminder = backupReminder(data);
  if (reminder) alerts.push(reminder);
  return alerts;
}

// The rehearsal division left behind (see src/lib/server/rehearsal.ts):
// once every ring has finished its practice match, a reminder to remove
// it; once a real division has started, a warning, as a practice match
// still waiting goes before the real ones on its ring.
export function rehearsalAlert(data: Pick<DeskData, "rehearsal" | "divisions">): Alert | null {
  const division = data.rehearsal.division;
  if (!division) return null;
  const href = `/desk/division/${division.id}`;
  const left = division.rings.filter((ring) => ring.status !== "finished").map((ring) => ring.number);
  if (left.length > 0 && data.divisions.some((item) => item.started)) {
    return {
      tone: "warn",
      text: `The rehearsal's practice match is still listed on ${left.length === 1 ? "ring" : "rings"} ${listNames(left.map(String))}, ahead of the real matches there. Remove the rehearsal.`,
      href,
    };
  }
  if (left.length === 0) return { tone: "neutral", text: "Every ring has finished its rehearsal match. Remove the rehearsal before the event: nothing real is touched.", href };
  return null;
}

// How long results may wait for a backup before Today mentions it.
export const BACKUP_REMINDER_MS = 60 * 60 * 1000;

// A gentle reminder to download a backup copy, once results have been
// confirmed since the last one (or with none yet) and the first of them is
// more than an hour old. Quiet otherwise: a backup at every break is
// enough, so this never nags straight after a result.
export function backupReminder(data: Pick<DeskData, "sinceBackup" | "serverNow" | "guide">): Alert | null {
  const since = data.sinceBackup;
  if (!since || data.serverNow - since.firstAt < BACKUP_REMINDER_MS) return null;
  const results = since.results === 1 ? "1 result has" : `${since.results} results have`;
  return {
    tone: "neutral",
    text:
      data.guide.backupAt === null
        ? `${results} been confirmed and no backup copy has been downloaded yet. Download one at the next break.`
        : `${results} been confirmed since the last backup copy, the first over an hour ago. Download a new one at the next break.`,
    href: "/desk/settings?tab=backup",
  };
}

// The counts beside the desk menu: things needing attention on Today, and
// people sent to the gear table on Check-in.
export function deskBadges(data: DeskData): { today: number; checkIn: number } {
  return { today: deskAlerts(data).filter((alert) => alert.tone === "warn").length, checkIn: data.gearHolds.filter((hold) => !hold.rehearsal).length };
}
