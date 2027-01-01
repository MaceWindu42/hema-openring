// The event report: what the organiser may choose to send to the people who
// make OpenRing, after an event (Settings, Send a report). Counts, settings
// and timings only. The server works it out (src/lib/server/event-report.ts)
// and the desk shows all of it before anything leaves. Only the organiser's
// own browser ever sends it: as a file they download, or as a GitHub issue
// form it opens with the report filled in. The server never sends it
// anywhere.
//
// Never in it: anyone's name, a club, the event's or a division's name, a
// score of a person, a password, the event code, a sign-in name, a network
// address, a screen's name, anything typed by anyone but the organiser in
// the comments box, a logo, or a date or a time of day. Times are lengths
// ("the pools took 45 minutes"). A test lists every field it may hold
// (src/lib/server/event-report.test.ts).
//
// No server-only imports: the desk builds the text, the file and the
// GitHub address in the browser.
import { APP_SHORT_NAME, PROJECT_URL } from "./app";

// Goes up when the shape below changes, so the developers can read old
// reports.
export const REPORT_FORMAT = 1;

// GitHub refuses very long addresses. Under this, the whole report goes in
// the address; over it, a summary does, and the organiser attaches the file.
export const GITHUB_URL_MAX = 8000;

export interface MinutesSpread {
  matches: number;
  // In minutes, to one decimal place.
  median: number;
  // The middle half of the matches took between these two.
  middleFrom: number;
  middleTo: number;
  shortest: number;
  longest: number;
}

export interface DivisionReport {
  // "Division 1" is the first one added. Never its name.
  number: number;
  day: number;
  format: "poolsOnly" | "poolsThenElimination" | "eliminationOnly" | "roundRobin" | "poolsThenFinalPool";
  bracket: "none" | "single" | "double";
  bracketSize: number | null;
  bronzeMatch: boolean;
  // A bundled rule set by its name and version, anything else "custom".
  ruleSet: string;
  recordingLevel: string;
  // Where gear is checked: "door", "sticker" or "full" (at the ring).
  gearCheck: string;
  people: number;
  withdrawn: number;
  pools: number;
  poolSizes: number[];
  matchesFinished: number;
  matchMinutes: MinutesSpread | null;
  // From the first pool match starting to the last finishing, and the same
  // for the bracket, in minutes.
  poolMinutes: number | null;
  bracketMinutes: number | null;
  // The same for a final pool. Missing from a report made by an older
  // version.
  finalPoolMinutes?: number | null;
  final: boolean;
}

export interface EventReport {
  format: number;
  version: string;
  server: {
    // "server stick", "Docker" or "Node.js".
    runsOn: string;
    // "linux arm64".
    system: string;
    processors: number;
    memoryGb: number;
    appMemoryMb: number;
    upHours: number;
  };
  storage: {
    now: "fast" | "slow" | "not measured";
    writeMs: number | null;
    // Since the server started.
    checks: number;
    slowChecks: number;
    worstWriteMs: number | null;
    worstPauseMs: number | null;
  };
  screens: {
    scorekeepers: number;
    overviews: number;
    notChosen: number;
    // "Chrome on Linux": the kind of browser, never a screen's name.
    browsers: { kind: string; count: number }[];
    ringStations: { version: string; count: number }[];
  };
  event: {
    days: number;
    rings: number;
    divisions: number;
    people: number;
    matchesFinished: number;
    matchesByHand: number;
    madeUpData: boolean;
    restMinutes: number;
    gearEachDay: boolean;
    websiteLink: boolean;
  };
  divisions: DivisionReport[];
  timing: {
    matchMinutes: MinutesSpread | null;
    days: { day: number; matches: number; firstToLastHours: number | null }[];
  };
  // How every finished match ended, from the fixed list ("time", "lead",
  // "forfeit"). Match lengths and endings count matches added by hand too.
  endings: { ending: string; count: number }[];
  happenings: { penalties: number; medicalHolds: number; finalCalls: number; gearChecksFailedAtRing: number };
  connection: {
    // Everything the scorekeeper screens sent.
    entries: number;
    // Of those, how many waited on the screen before reaching the server,
    // as after a dropped connection, and the longest wait.
    entriesWaited: number;
    longestWaitSeconds: number | null;
  };
  confusion: {
    undos: number;
    reopened: number;
    clockCorrections: number;
    withdrawals: number;
    // Steps of the Next step guide skipped or ticked by hand, by their
    // fixed ids (never a division's).
    guideSkipped: string[];
    guideTicked: string[];
    // Since the server started.
    helpOpens: number;
    wizardOpens: number;
    wizardFinished: number;
  };
  // Requests the server could not answer, since it started.
  errors: { where: string; kind: string; count: number }[];
}

// The guide's own steps, which are the only ones a report may name.
export const GUIDE_STEP_WORDS: Record<string, string> = {
  event: "Set up the event",
  rules: "Choose or make your rules",
  divisions: "Add your divisions",
  fighters: "Add the fighters",
  days: "Put each division on its day",
  rings: "Set the number of rings",
  ringScreens: "Set up the rings",
  rehearsal: "Practise with a rehearsal",
  website: "Link your club website",
  overviewScreens: "Put up an overview screen",
  checkIn: "Check people in",
  gear: "Check their gear",
  results: "Download the results",
  backup: "Download a backup",
  report: "Send the developers a report",
};

// ---- Sums ------------------------------------------------------------------

const tenth = (value: number) => Math.round(value * 10) / 10;

function at(sorted: readonly number[], share: number): number {
  if (sorted.length === 1) return sorted[0];
  const place = (sorted.length - 1) * share;
  const low = Math.floor(place);
  const high = Math.ceil(place);
  return sorted[low] + (sorted[high] - sorted[low]) * (place - low);
}

// The spread of some lengths given in milliseconds, in minutes.
export function minutesSpread(lengthsMs: readonly number[]): MinutesSpread | null {
  const minutes = lengthsMs.filter((value) => Number.isFinite(value) && value >= 0).map((value) => value / 60_000).sort((a, b) => a - b);
  if (minutes.length === 0) return null;
  return {
    matches: minutes.length,
    median: tenth(at(minutes, 0.5)),
    middleFrom: tenth(at(minutes, 0.25)),
    middleTo: tenth(at(minutes, 0.75)),
    shortest: tenth(minutes[0]),
    longest: tenth(minutes[minutes.length - 1]),
  };
}

// ---- In words ----------------------------------------------------------------

const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;
const yesNo = (value: boolean) => (value ? "yes" : "no");

const FORMAT_WORDS: Record<DivisionReport["format"], string> = {
  poolsOnly: "pools only",
  poolsThenElimination: "pools, then a bracket",
  eliminationOnly: "a bracket only",
  roundRobin: "a round robin (one pool of everyone)",
  poolsThenFinalPool: "pools, then a final pool",
};

const GEAR_WORDS: Record<string, string> = { door: "at the door", sticker: "sticker checked at the ring", full: "full check at the ring" };

const ENDING_WORDS: Record<string, string> = {
  lead: "reached the lead",
  cap: "reached the points",
  time: "time ran out",
  overtime: "overtime",
  suddenDeath: "sudden death",
  doubleLimit: "too many doubles",
  disqualified: "disqualified",
  endedEarly: "ended early",
  forfeit: "forfeit",
  couldNotContinue: "could not continue",
  refereeDecision: "referee's decision",
};

function spreadText(spread: MinutesSpread | null): string {
  if (!spread) return "none timed";
  return `median ${spread.median} minutes, middle half ${spread.middleFrom} to ${spread.middleTo}, shortest ${spread.shortest}, longest ${spread.longest} (${plural(spread.matches, "match", "matches")})`;
}

function divisionLines(division: DivisionReport): string[] {
  const bracket =
    division.bracket === "none"
      ? ""
      : `, ${division.bracket === "double" ? "double" : "single"} elimination${division.bracketSize ? ` of ${division.bracketSize}` : ""}${
          division.bracket === "single" ? (division.bronzeMatch ? " with a bronze match" : " with no bronze match") : ""
        }`;
  const lines = [
    `Format: ${FORMAT_WORDS[division.format]}${bracket}`,
    `Rule set: ${division.ruleSet}. Hits recorded as: ${division.recordingLevel}. Gear: ${GEAR_WORDS[division.gearCheck] ?? division.gearCheck}`,
    `People: ${division.people}${division.withdrawn > 0 ? ` (${division.withdrawn} withdrew)` : ""}${
      division.pools > 0 ? `. ${plural(division.pools, "pool")}, of ${division.poolSizes.join(", ")}` : ""
    }`,
    `Matches finished: ${division.matchesFinished}. Match length: ${spreadText(division.matchMinutes)}`,
  ];
  const took: string[] = [];
  if (division.poolMinutes !== null) took.push(`the pools took ${division.poolMinutes} minutes`);
  if (division.bracketMinutes !== null) took.push(`the bracket took ${division.bracketMinutes} minutes`);
  if (division.finalPoolMinutes !== undefined && division.finalPoolMinutes !== null) took.push(`the final pool took ${division.finalPoolMinutes} minutes`);
  lines.push(`${took.length > 0 ? `${took.join(", ").replace(/^t/, "T")}. ` : ""}Marked final: ${yesNo(division.final)}`);
  return lines;
}

// The whole report in plain words, as the organiser reads it on the desk
// and as it goes into the file and the GitHub form.
export function reportSections(report: EventReport): { title: string; lines: string[] }[] {
  const { server, storage, screens, event, timing, connection, confusion } = report;
  const sections: { title: string; lines: string[] }[] = [];
  sections.push({
    title: "Software and server",
    lines: [
      `${APP_SHORT_NAME} version: ${report.version}`,
      `Runs on: ${server.runsOn} (${server.system}), ${plural(server.processors, "processor")}, ${server.memoryGb} GB of memory`,
      `${APP_SHORT_NAME}'s own memory use: ${server.appMemoryMb} MB, ${server.upHours} hours since it last started`,
      storage.now === "not measured"
        ? "Storage: not measured yet"
        : `Storage: ${storage.now} now, small writes about ${storage.writeMs ?? "?"} ms. Since it started: slow in ${storage.slowChecks} of ${plural(storage.checks, "check")}, worst write ${storage.worstWriteMs ?? "?"} ms, longest pause ${storage.worstPauseMs ?? "?"} ms`,
    ],
  });
  sections.push({
    title: "Screens",
    lines: [
      `Scorekeeper screens: ${screens.scorekeepers}. Overview screens: ${screens.overviews}. Joined but not given a job: ${screens.notChosen}`,
      `Browsers: ${screens.browsers.length === 0 ? "none" : screens.browsers.map((item) => `${item.kind} ${item.count}`).join(", ")}`,
      `Ring stations: ${screens.ringStations.length === 0 ? "none reported" : screens.ringStations.map((item) => `version ${item.version} on ${item.count}`).join(", ")}`,
    ],
  });
  sections.push({
    title: "The event",
    lines: [
      `${plural(event.days, "day")}, ${plural(event.rings, "ring")}, ${plural(event.divisions, "division")}, ${plural(event.people, "person", "people")}`,
      `Matches finished in pools and brackets: ${event.matchesFinished}, and ${event.matchesByHand} more added by hand (rehearsals and extras)`,
      `Rest between fights: ${event.restMinutes} minutes. Gear checked again each day: ${yesNo(event.gearEachDay)}. Website link: ${yesNo(event.websiteLink)}. Made-up tournament loaded: ${yesNo(event.madeUpData)}`,
    ],
  });
  for (const division of report.divisions) sections.push({ title: `Division ${division.number} (day ${division.day})`, lines: divisionLines(division) });
  sections.push({
    title: "Timing",
    lines: [
      `Match length, every match: ${spreadText(timing.matchMinutes)}`,
      ...timing.days.map((day) => `Day ${day.day}: ${plural(day.matches, "match", "matches")}${day.firstToLastHours === null ? "" : `, ${day.firstToLastHours} hours from the first start to the last finish`}`),
    ],
  });
  sections.push({
    title: "How matches ended",
    lines: [
      report.endings.length === 0 ? "No results yet" : report.endings.map((item) => `${ENDING_WORDS[item.ending] ?? item.ending} ${item.count}`).join(", "),
      `Penalties: ${report.happenings.penalties}. Medical holds: ${report.happenings.medicalHolds}. Final calls: ${report.happenings.finalCalls}. Gear checks failed at a ring: ${report.happenings.gearChecksFailedAtRing}`,
    ],
  });
  sections.push({
    title: "Connection",
    lines: [
      `Entries sent by the scorekeeper screens: ${connection.entries}. Of those, ${connection.entriesWaited} waited on the screen before reaching the server${
        connection.longestWaitSeconds === null ? "" : ` (the longest for ${connection.longestWaitSeconds} seconds)`
      }`,
    ],
  });
  const words = (ids: string[]) => (ids.length === 0 ? "none" : ids.map((id) => GUIDE_STEP_WORDS[id] ?? id).join(", "));
  sections.push({
    title: "Signs of confusion",
    lines: [
      `Undos: ${confusion.undos}. Results reopened: ${confusion.reopened}. Clock corrections: ${confusion.clockCorrections}. Withdrawals: ${confusion.withdrawals}`,
      `Guide steps skipped: ${words(confusion.guideSkipped)}. Ticked by hand: ${words(confusion.guideTicked)}`,
      `Since the server last started: Help opened ${plural(confusion.helpOpens, "time")}, Add a division opened ${plural(confusion.wizardOpens, "time")} and finished ${plural(confusion.wizardFinished, "time")}`,
    ],
  });
  sections.push({
    title: "Server errors since it last started",
    lines: report.errors.length === 0 ? ["None"] : report.errors.map((item) => `${item.where}: ${item.kind}, ${plural(item.count, "time")}`),
  });
  return sections;
}

function sectionsText(sections: { title: string; lines: string[] }[]): string {
  return sections.map((section) => `### ${section.title}\n${section.lines.map((line) => `- ${line}`).join("\n")}`).join("\n\n");
}

const tidyComment = (comment: string) => comment.replace(/\r\n?/g, "\n").trim();

// A one-line title for the GitHub issue.
export function reportTitle(report: EventReport): string {
  return `Event report: ${APP_SHORT_NAME} ${report.version}, ${plural(report.event.divisions, "division")}, ${plural(report.event.people, "person", "people")}, ${plural(report.event.rings, "ring")}`;
}

// The whole report as text, without the comments.
export function reportText(report: EventReport): string {
  return sectionsText(reportSections(report));
}

// A short version for the GitHub address when the whole report is too
// long for it.
export function reportSummary(report: EventReport): string {
  const keep = new Set(["Software and server", "The event", "Timing"]);
  return `${sectionsText(reportSections(report).filter((section) => keep.has(section.title)))}\n\nThe full report was too long to fill in here. It is in the file downloaded from the desk: please drag that file into this box.`;
}

// The file the organiser downloads: the report in plain words, their
// comments, and the same report for the developers' tools.
export function reportFile(report: EventReport, comment: string): { name: string; text: string } {
  const own = tidyComment(comment);
  const text = [
    `# ${APP_SHORT_NAME} event report`,
    "",
    "Counts, settings and timings from one event. No names of people, clubs or the event, and no dates.",
    `To send it, open ${PROJECT_URL}/issues/new?template=event-report.yml and drag this file into the form. A free GitHub account is needed.`,
    "",
    reportText(report),
    "",
    "### The organiser's comments",
    own || "None",
    "",
    "### The same report for the developers' tools",
    "```json",
    JSON.stringify(report, null, 2),
    "```",
    "",
  ].join("\n");
  return { name: `${APP_SHORT_NAME.toLowerCase()}-event-report-${report.version.replace(/[^A-Za-z0-9.-]/g, "")}.txt`, text };
}

function issueUrl(fields: Record<string, string>): string {
  const query = Object.entries(fields)
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    .join("&");
  return `${PROJECT_URL}/issues/new?${query}`;
}

// The address of the project's "Event report" issue form with the report
// filled in (the form's field ids are in
// .github/ISSUE_TEMPLATE/event-report.yml). "full" is false when only a
// summary fitted, so the desk asks for the file to be attached.
export function githubReportUrl(report: EventReport, comment: string, max = GITHUB_URL_MAX): { url: string; full: boolean } {
  const own = tidyComment(comment);
  const fields = (text: string, comments: string) => ({
    template: "event-report.yml",
    title: reportTitle(report),
    version: report.version,
    report: text,
    comments,
  });
  const whole = issueUrl(fields(reportText(report), own));
  if (whole.length <= max) return { url: whole, full: true };
  const summary = reportSummary(report);
  const short = issueUrl(fields(summary, own));
  if (short.length <= max) return { url: short, full: false };
  // The comments are long too: as much of them as fits, a word at a time.
  const note = " (cut short here: the rest is in the downloaded file)";
  let words = own.split(/\s+/);
  let url = issueUrl(fields(summary, note.trim()));
  while (words.length > 0) {
    words = words.slice(0, Math.max(0, Math.floor(words.length * 0.8)));
    const tried = issueUrl(fields(summary, `${words.join(" ")}${note}`));
    if (tried.length <= max) {
      url = tried;
      break;
    }
  }
  return { url, full: false };
}

// Names the organiser's comments seem to mention, from the names the desk
// knows, so the desk can warn before anything is sent. A person is found by
// their whole name or by any part of it of four letters or more (a short
// part such as "Al" would match too many ordinary words); a club or the
// event only by its whole name, because "Fencing" alone is in every
// comment. Whole words only.
export function namesInComment(comment: string, people: readonly string[], whole: readonly string[]): string[] {
  const plain = (value: string) => value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const text = ` ${plain(comment)} `;
  const found = new Set<string>();
  const look = (name: string, parts: boolean) => {
    const full = plain(name);
    if (full.length < 3) return;
    const words = [full, ...(parts ? full.split(" ").filter((word) => word.length >= 4) : [])];
    if (words.some((word) => text.includes(` ${word} `))) found.add(name);
  };
  for (const name of people) look(name, true);
  for (const name of whole) look(name, false);
  return [...found].slice(0, 5);
}
