// How often each kind of screen asks the server for news, and how far the
// server may stretch that when its storage is slow.
//
// The server says how long it would like a screen to wait in the X-Poll-Ms
// header of its answers (see src/lib/server/storage-health.ts). A screen
// follows it, but never beyond its own bounds here, so an odd answer cannot
// make a scoreboard fall far behind. Score entries are never held back: a
// scorekeeper sends them at once whatever the hint says.

export type PollKind = "score" | "board" | "overview" | "live" | "desk" | "device";

export interface PollBounds {
  // The usual wait, used while the server's storage is fast.
  fastMs: number;
  // The longest wait the screen will accept, used while it is slow.
  slowMs: number;
}

export const POLL_BOUNDS: Record<PollKind, PollBounds> = {
  // A ring's scorekeeper page, when nothing is waiting to be sent.
  score: { fastMs: 2000, slowMs: 3000 },
  // A ring's scoreboard.
  board: { fastMs: 1000, slowMs: 3000 },
  // An overview screen.
  overview: { fastMs: 1000, slowMs: 3000 },
  // The live page on people's phones.
  live: { fastMs: 5000, slowMs: 15_000 },
  // The organiser desk.
  desk: { fastMs: 3000, slowMs: 12_000 },
  // A ring station's TV window asking which ring it shows.
  device: { fastMs: 1500, slowMs: 3000 },
};

export const POLL_HEADER = "X-Poll-Ms";

// How long to wait before asking again, given the server's hint (the
// header's text, or null), kept within the screen's bounds.
export function pollWaitMs(kind: PollKind, hint: string | null | undefined): number {
  const bounds = POLL_BOUNDS[kind];
  const asked = Number(hint);
  if (!hint || !Number.isFinite(asked) || asked <= 0) return bounds.fastMs;
  return Math.min(bounds.slowMs, Math.max(bounds.fastMs, Math.round(asked)));
}

export function pollKindFrom(value: string | null | undefined, fallback: PollKind): PollKind {
  return value && value in POLL_BOUNDS ? (value as PollKind) : fallback;
}
