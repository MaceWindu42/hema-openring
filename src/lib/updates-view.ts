// What the desk's Updates tab says, worked out from what the server's
// updater reports (see src/lib/server/updates.ts). Kept apart from the page
// so it can be tested.
import { PROJECT_URL } from "./app";
import { clockAt, localDate, shortDateText, shownTimeZone } from "./event-days";
import type { StationReport, UpdateStatus, UpdatesView } from "./server/updates";

export type StationState = "current" | "older" | "newer" | "unknown";

// The version order, the same as the server's and the ring stations' own
// scripts (the version order block in common.sh, openring-kiosk and
// openring-kiosk-update): numbers compare as numbers (0.10.0 is after
// 0.9.2), and a version with a pre-release part after "-" comes before the
// same version without one, as in semver: 0.4.0-test.3, 0.4.0-test.10,
// 0.4.0, 0.4.1. In that part, numbers come before words, and fewer parts
// first. Anything after "+" only counts when all else is equal. The cases
// in installer/version-order-cases.txt are checked against both.
const isNumber = (part: string) => /^[0-9]+$/.test(part);

function comparePart(x: string, y: string, wordsFirst: boolean): number {
  if (isNumber(x) && isNumber(y)) return Math.sign(Number(x) - Number(y));
  if (isNumber(x) !== isNumber(y)) return isNumber(x) === wordsFirst ? 1 : -1;
  return x < y ? -1 : x > y ? 1 : 0;
}

export function compareVersions(a: string, b: string): number {
  const split = (value: string) => {
    const plain = value.replace(/\+.*/, "");
    const dash = plain.indexOf("-");
    return dash < 0 ? { core: plain, pre: "" } : { core: plain.slice(0, dash), pre: plain.slice(dash + 1) };
  };
  const left = split(a);
  const right = split(b);
  const coreLeft = left.core === "" ? [] : left.core.split(".");
  const coreRight = right.core === "" ? [] : right.core.split(".");
  for (let index = 0; index < Math.max(coreLeft.length, coreRight.length); index++) {
    const order = comparePart(coreLeft[index] ?? "0", coreRight[index] ?? "0", true);
    if (order !== 0) return order;
  }
  if (left.pre !== right.pre) {
    if (left.pre === "") return 1;
    if (right.pre === "") return -1;
    const preLeft = left.pre.split(".");
    const preRight = right.pre.split(".");
    for (let index = 0; index < Math.min(preLeft.length, preRight.length); index++) {
      const order = comparePart(preLeft[index], preRight[index], false);
      if (order !== 0) return order;
    }
    if (preLeft.length !== preRight.length) return preLeft.length < preRight.length ? -1 : 1;
  }
  return a < b ? -1 : a > b ? 1 : 0;
}

// True for a test version, such as 0.4.0-test.12: one with a pre-release
// part. Test versions are built from main for trying new features, never
// for events.
export function isTestVersion(version: string): boolean {
  return /^[0-9]+\.[0-9]+\.[0-9]+-./.test(version);
}

// The address of the "Test version feedback" form on GitHub, with the
// version filled in (an issue form takes a field's id as a query
// parameter). Nothing else about the server goes in the address.
export function feedbackUrl(version: string): string {
  const clean = version.replace(/[^A-Za-z0-9.+-]/g, "").slice(0, 40);
  const query = [
    ["template", "test-feedback.yml"],
    ["title", `Test version ${clean}: `],
    ["version", clean],
  ]
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    .join("&");
  return `${PROJECT_URL}/issues/new?${query}`;
}

// A station against the ring station update the server holds.
export function stationState(station: StationReport, offered: string | null): StationState {
  if (!offered) return "unknown";
  const order = compareVersions(station.version, offered);
  return order === 0 ? "current" : order < 0 ? "older" : "newer";
}

export function stationSummary(stations: StationReport[], offered: string | null): string {
  if (stations.length === 0) return "No ring station has asked this server for its update yet. Stations ask when they start, and once an hour.";
  if (!offered) return "This server holds no ring station update, so the stations keep the version they have.";
  const older = stations.filter((station) => stationState(station, offered) === "older").length;
  if (older === 0) return `Every ring station that has asked has ${offered}.`;
  return `${older === 1 ? "1 ring station has" : `${older} ring stations have`} an older version. Stations from 0.4.0 on update themselves within a minute or two when no match is running on their ring; older ones when they next start, or within the hour.`;
}

// After the server itself has been updated (the last action was an
// install that finished), the desk says the ring stations follow.
export function stationsFollow(status: UpdateStatus | null): boolean {
  return status !== null && status.state === "done" && (status.action === "install" || status.action === "usb-install");
}

// What the last action is doing or did, in a sentence for the desk.
export function statusHeadline(status: UpdateStatus | null, waiting: boolean): { tone: "good" | "warn" | "neutral"; text: string } | null {
  if (waiting) return { tone: "neutral", text: "Passing the request to the server." };
  if (!status) return null;
  if (status.state === "working") return { tone: "neutral", text: status.step || "Working." };
  if (status.state === "failed") return { tone: "warn", text: status.step || "That did not work." };
  if (status.state === "done") return { tone: "good", text: status.step || "Done." };
  return null;
}

// True while the server is busy with a request the desk made or one made
// on the server itself.
export function busy(view: Pick<UpdatesView, "status" | "waiting">): boolean {
  return view.waiting || view.status?.state === "working";
}

// "today at 2:05 pm", or "Sat 21 Nov at 2:05 pm" (14:05 on the 24-hour
// clock): in the event's time zone and on its clock, like every other time
// on the desk (see clockAt).
export function whenText(iso: string, now = new Date(), zone: string | undefined = shownTimeZone()): string {
  const at = new Date(iso);
  if (!iso || Number.isNaN(at.getTime())) return "never";
  const time = clockAt(at.getTime(), zone);
  const day = localDate(at.getTime(), zone);
  return day === localDate(now.getTime(), zone) ? `today at ${time}` : `${shortDateText(day)} at ${time}`;
}
