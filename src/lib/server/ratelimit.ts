// Slows down guessing of the event code and the organiser password.
// Counts failed tries per address in memory, which is enough for one small
// server on a private network.
const failures = new Map<string, number[]>();

const WINDOW_MS = 60_000;
const MAX_FAILURES = 8;

function recent(key: string, now: number): number[] {
  const list = (failures.get(key) ?? []).filter((time) => now - time < WINDOW_MS);
  if (list.length) failures.set(key, list);
  else failures.delete(key);
  return list;
}

// True when this address has failed too often and must wait.
export function isBlocked(key: string, now = Date.now()): boolean {
  return recent(key, now).length >= MAX_FAILURES;
}

export function recordFailure(key: string, now = Date.now()): void {
  const list = recent(key, now);
  list.push(now);
  failures.set(key, list);
}

export function clearFailures(key: string): void {
  failures.delete(key);
}
