// Keeping the desk's long lists short: a ring's day as a few blocks
// instead of hundreds of matches, the one line a ring tile shows when its
// matches are being passed over, and the people on Fighters in groups.
// Plain functions, so they can be tested.
//
// No server-only imports: used by pages in the browser as well.

// ---------------------------------------------------------------------------
// The planner: a ring's day as blocks
// ---------------------------------------------------------------------------

export interface BlockMatch {
  key: string;
  divisionId: string;
  division: string;
  // "Pool B", "Quarter-final", "Losers round 2", or null for a match added
  // by hand.
  stage: string | null;
  start: number | null;
  end: number | null;
  status: string;
  predicted: boolean;
}

export interface PlanBlock<T extends BlockMatch> {
  // Steady while the ring's list keeps its order, so an opened block stays
  // open as the page refreshes.
  key: string;
  divisionId: string;
  division: string;
  // "Pools", "Bracket", "Tie-breaks" or "Added by hand": what the block
  // is grouped by. Pools sharing a ring take turns round by round, so all
  // of a division's pools in a row are one block.
  part: string;
  // What the block is called: "Pools A, D and G", "Bracket".
  label: string;
  matches: T[];
  // When the first match is expected to start and the last to end. Null
  // when no time could be worked out.
  start: number | null;
  end: number | null;
  onNow: boolean;
  predicted: number;
}

// The part of a division a match belongs to: its pool, or the bracket.
export function blockPart(stage: string | null): string {
  if (stage === null || stage === "") return "Added by hand";
  if (/^Pool\b/.test(stage)) return "Pools";
  if (/^Tie-break/i.test(stage)) return "Tie-breaks";
  return "Bracket";
}

// One block for each run of matches in a row from the same division and
// the same part (a pool, or the bracket), in the ring's order.
export function planBlocks<T extends BlockMatch>(matches: readonly T[]): PlanBlock<T>[] {
  const blocks: PlanBlock<T>[] = [];
  for (const match of matches) {
    const part = blockPart(match.stage);
    const last = blocks[blocks.length - 1];
    if (last && last.divisionId === match.divisionId && last.part === part) {
      last.matches.push(match);
      continue;
    }
    const seen = blocks.filter((block) => block.divisionId === match.divisionId && block.part === part).length;
    blocks.push({ key: `${match.divisionId}:${part}:${seen}`, divisionId: match.divisionId, division: match.division, part, label: part, matches: [match], start: null, end: null, onNow: false, predicted: 0 });
  }
  for (const block of blocks) {
    const starts = block.matches.map((match) => match.start).filter((at): at is number => at !== null);
    const ends = block.matches.map((match) => match.end).filter((at): at is number => at !== null);
    block.start = starts.length > 0 ? Math.min(...starts) : null;
    block.end = ends.length > 0 ? Math.max(...ends) : null;
    block.onNow = block.matches.some((match) => match.status === "on now");
    block.predicted = block.matches.filter((match) => match.predicted).length;
    if (block.part === "Pools") {
      const letters = [...new Set(block.matches.map((match) => (match.stage ?? "").replace(/^Pool\s+/, "").replace(/[ ,].*$/, "")))].sort();
      block.label = letters.length === 1 ? `Pool ${letters[0]}` : `Pools ${letters.slice(0, -1).join(", ")} and ${letters[letters.length - 1]}`;
    }
  }
  return blocks;
}

// "12 matches", "1 match, predicted".
export function blockCount(block: Pick<PlanBlock<BlockMatch>, "matches" | "predicted">): string {
  const count = block.matches.length;
  const words = count === 1 ? "1 match" : `${count} matches`;
  if (block.predicted === 0) return words;
  return block.predicted === count ? `${words}, predicted` : `${words}, ${block.predicted} predicted`;
}

// ---------------------------------------------------------------------------
// A ring tile: who the ring is waiting for, and why
// ---------------------------------------------------------------------------

export interface WaitingMatch {
  status: string;
  waitingFor: string | null;
  restingUntil: number | null;
  // The rehearsal's practice match, which the ring's line leaves out.
  rehearsal?: boolean;
}

// The reasons a match is passed over are written on the server as whole
// sentences (see waitingForText, gearWaitText and restWaitText). A tile has
// room for a short line: "Waiting for Marit Solberg (gear check)".
export function shortWaitText(text: string, restingUntil: number | null, when: (at: number) => string): string {
  const busy = /^Waiting for (.+), fighting on ring (\d+)$/.exec(text);
  if (busy) return `Waiting for ${busy[1]} (on ring ${busy[2]})`;
  const check = /^Waiting for gear check: (.+)$/.exec(text);
  if (check) return `Waiting for ${check[1]} (gear check)`;
  const table = /^Waiting for (.+), sent to the gear table$/.exec(text);
  if (table) return `Waiting for ${table[1]} (sent to the gear table)`;
  const rest = /^Waiting for (.+), resting between fights$/.exec(text);
  if (rest) return `Waiting for ${rest[1]} (resting${restingUntil !== null ? ` until ${when(restingUntil)}` : ""})`;
  return text;
}

// What a ring with matches waiting and none it can start is waiting for:
// the first match it passes over. "Waiting for a fighter" only when no
// match says why.
export function ringWaitLine(matches: readonly WaitingMatch[], when: (at: number) => string): string {
  const passed = matches.find((match) => match.status === "waiting" && match.waitingFor && !match.rehearsal);
  return passed?.waitingFor ? shortWaitText(passed.waitingFor, passed.restingUntil, when) : "Waiting for a fighter";
}

// ---------------------------------------------------------------------------
// Fighters: who still needs something, and the rest by division
// ---------------------------------------------------------------------------

export interface GroupFighter {
  id: string;
  divisions: string[];
}

// People entered in no division come first, as they still need something.
// Everyone else is listed under each division they are entered in.
export function fighterGroups<T extends GroupFighter>(fighters: readonly T[], divisionNames: readonly string[]): { unentered: T[]; byDivision: { name: string; fighters: T[] }[] } {
  return {
    unentered: fighters.filter((fighter) => fighter.divisions.length === 0),
    byDivision: divisionNames.map((name) => ({ name, fighters: fighters.filter((fighter) => fighter.divisions.includes(name)) })).filter((group) => group.fighters.length > 0),
  };
}
