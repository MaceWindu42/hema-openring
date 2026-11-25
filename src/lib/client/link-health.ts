// How a screen describes its connection to the server, from the facts of
// its last few requests. One slow or lost answer is not "offline": the
// server may simply be busy for a moment.
//
//   - "slow" once a request has waited more than SLOW_AFTER_MS, or the last
//     one took that long, or one or two in a row got no answer;
//   - "offline" after OFFLINE_AFTER_FAILURES requests in a row got no
//     answer, or nothing has been heard for offlineAfterMs (10 seconds
//     unless the screen asks less often than that allows).

export type LinkStatus = "connecting" | "online" | "slow" | "offline";

export const SLOW_AFTER_MS = 3000;
export const OFFLINE_AFTER_FAILURES = 3;
export const OFFLINE_AFTER_MS = 10_000;

export interface LinkFacts {
  // When the screen started asking.
  startedAt: number;
  // When the server last answered, or null before it has.
  heardAt: number | null;
  // Requests in a row that got no answer.
  failures: number;
  // When the request now waiting was sent, or null when none is waiting.
  waitingSince: number | null;
  // How long the last answered request took.
  lastTookMs: number;
}

export function freshLink(now: number): LinkFacts {
  return { startedAt: now, heardAt: null, failures: 0, waitingSince: null, lastTookMs: 0 };
}

export function linkSent(facts: LinkFacts, now: number): LinkFacts {
  return { ...facts, waitingSince: now };
}

export function linkAnswered(facts: LinkFacts, now: number): LinkFacts {
  const took = facts.waitingSince === null ? 0 : now - facts.waitingSince;
  return { ...facts, heardAt: now, failures: 0, waitingSince: null, lastTookMs: took };
}

export function linkFailed(facts: LinkFacts): LinkFacts {
  return { ...facts, failures: facts.failures + 1, waitingSince: null };
}

// How long a screen that asks every pollMs may hear nothing before it calls
// itself offline: 10 seconds, or two missed turns for a screen that asks
// less often.
export function offlineAfterMs(pollMs: number, requestTimeoutMs: number): number {
  return Math.max(OFFLINE_AFTER_MS, 2 * pollMs + requestTimeoutMs);
}

export function linkStatus(facts: LinkFacts, now: number, offlineAfter = OFFLINE_AFTER_MS): LinkStatus {
  if (facts.failures >= OFFLINE_AFTER_FAILURES) return "offline";
  const silence = now - (facts.heardAt ?? facts.startedAt);
  if (silence >= offlineAfter) return "offline";
  if (facts.heardAt === null) return "connecting";
  const waiting = facts.waitingSince === null ? 0 : now - facts.waitingSince;
  if (waiting > SLOW_AFTER_MS || facts.lastTookMs > SLOW_AFTER_MS || facts.failures > 0) return "slow";
  return "online";
}
