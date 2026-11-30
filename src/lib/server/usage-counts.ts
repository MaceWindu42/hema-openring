// A few counts kept in memory since the server last started, for the event
// report the organiser may choose to send to the developers (see
// src/lib/server/event-report.ts). Nothing here is written to the data
// file or sent anywhere: the report shows them, and only the organiser's
// own browser ever sends the report.
//
// They hold counts and nothing else: no names, no addresses, no words
// anyone typed. A server error is kept as the kind of address it happened
// on, with every part that is not a fixed word of the address replaced
// (so "/api/rings/3/board" is kept as "/api/rings/n/board"), and the kind
// of error ("TypeError", or a database code such as "P2002"). Its message
// is never kept, because a message can quote what was being saved.

export type UsageCount = "helpOpens" | "wizardOpens" | "wizardFinished";

interface Counts {
  startedAt: number;
  counts: Record<UsageCount, number>;
  errors: Map<string, number>;
}

const holder = globalThis as unknown as { __openringUsage?: Counts };

function store(): Counts {
  holder.__openringUsage ??= { startedAt: Date.now(), counts: { helpOpens: 0, wizardOpens: 0, wizardFinished: 0 }, errors: new Map() };
  return holder.__openringUsage;
}

export function noteUsage(what: UsageCount): void {
  store().counts[what] += 1;
}

// The fixed words of the app's addresses under /api. Anything else in an
// address (a ring number, an id) is kept as "n".
const ADDRESS_WORDS = new Set([
  "api",
  "auth",
  "sign-in",
  "sign-out",
  "desk",
  "backup",
  "check-in",
  "divisions",
  "results",
  "looks",
  "people",
  "planner",
  "rulesets",
  "updates",
  "website-link",
  "report",
  "device",
  "claim",
  "me",
  "register",
  "live",
  "match",
  "logos",
  "rings",
  "board",
  "exchanges",
  "score",
  "server-health",
  "setup",
  "station-update",
  "manifest",
]);

export function addressPattern(pathname: string): string {
  const parts = pathname.split("/").filter(Boolean).slice(0, 6);
  return `/${parts.map((part) => (ADDRESS_WORDS.has(part) ? part : "n")).join("/")}`;
}

// "TypeError", or a database code: never the message.
export function errorKind(error: unknown): string {
  const code = error && typeof error === "object" ? (error as { code?: unknown }).code : undefined;
  if (typeof code === "string" && /^(P\d{4}|SQLITE_[A-Z_]{1,40})$/.test(code)) return code;
  const name = error instanceof Error ? error.name : "";
  return /^[A-Za-z]{1,40}$/.test(name) ? name : "Error";
}

// A request the server could not answer (a 500).
export function noteServerError(method: string, pathname: string, error: unknown): void {
  const errors = store().errors;
  const key = `${/^[A-Z]{1,7}$/.test(method) ? method : "?"} ${addressPattern(pathname)}|${errorKind(error)}`;
  if (!errors.has(key) && errors.size >= 50) return;
  errors.set(key, (errors.get(key) ?? 0) + 1);
}

export interface UsageSnapshot {
  startedAt: number;
  counts: Record<UsageCount, number>;
  errors: { where: string; kind: string; count: number }[];
}

export function usageSnapshot(): UsageSnapshot {
  const held = store();
  return {
    startedAt: held.startedAt,
    counts: { ...held.counts },
    errors: [...held.errors.entries()]
      .map(([key, count]) => {
        const [where, kind] = key.split("|");
        return { where, kind, count };
      })
      .sort((a, b) => b.count - a.count || a.where.localeCompare(b.where)),
  };
}

// Forgets everything. For tests.
export function forgetUsage(): void {
  holder.__openringUsage = undefined;
}
