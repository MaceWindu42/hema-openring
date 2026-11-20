// Small builders for the public picture of an event, for tests of the
// overview screen and the live page. Every name is invented.
import type { PublicCurrent, PublicDivision, PublicFighter, PublicResult, PublicRing, PublicState, PublicWaiting } from "@/lib/public-types";

export const person = (id: string, name: string, club = "Ironwood Fencing Guild"): PublicFighter => ({ id, name, club });

export const VENN = person("p1", "Aldous Venn");
export const SOLBERG = person("p2", "Marit Solberg", "Harbour Lane Historical Fencing");
export const ACHTERBERG = person("p3", "Tobias Achterberg", "Three Rivers Sword School");
export const CARVALHO = person("p4", "Ines Carvalho", "Greywater Fencing Society");
export const PIKE = person("p5", "Rowan Pike");
export const DARZI = person("p6", "Kaveh Darzi", "Harbour Lane Historical Fencing");

export function current(id: string, red: PublicFighter, blue: PublicFighter, extra: Partial<PublicCurrent> = {}): PublicCurrent {
  return {
    id,
    division: "Open longsword",
    stage: null,
    red,
    blue,
    started: true,
    score: { red: 0, blue: 0 },
    clock: { running: false, elapsedMs: 0, anchorAt: null },
    timeLimitMs: 120_000,
    phase: "regular",
    onHold: false,
    finishText: null,
    call: null,
    ...extra,
  };
}

export function waiting(id: string, red: PublicFighter, blue: PublicFighter, waitingFor: string | null = null): PublicWaiting {
  return { id, division: "Open longsword", stage: null, red, blue, waitingFor };
}

export function result(id: string, ringNumber: number, red: PublicFighter, blue: PublicFighter, extra: Partial<PublicResult> = {}): PublicResult {
  return {
    id,
    ringNumber,
    division: "Open longsword",
    stage: null,
    red,
    blue,
    score: { red: 7, blue: 3 },
    winner: "red",
    reason: "lead",
    text: `${red.name} (Red) wins by a 7 point lead`,
    finishedAt: 1_000_000,
    ...extra,
  };
}

export function ring(number: number, extra: Partial<PublicRing> = {}): PublicRing {
  return { number, connected: true, current: null, waiting: [], lastResult: null, ...extra };
}

// A ring with a match under way between two people made up for that ring.
export function busyRing(number: number): PublicRing {
  return ring(number, {
    current: current(`m${number}`, person(`r${number}`, `Red ${number}`), person(`b${number}`, `Blue ${number}`)),
  });
}

export function publicState(rings: PublicRing[], finished: PublicResult[] = [], pageSeconds = 12, divisions: PublicDivision[] = []): PublicState {
  return { serverNow: 2_000_000, tournamentName: "Test event", pageSeconds, rings, finished, divisions };
}
