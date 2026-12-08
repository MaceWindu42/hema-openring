// Who is busy at the club's classes: the class times a club website gives
// over version 1.1 of the link (GET /commitments, section 7a of
// docs/website-link/SCORING-LINK-v1.1.md), and what they mean for the rings.
//
// Each class an entrant teaches, assists at or volunteers for is a block of
// time in which they cannot fight, widened by a changeover gap either side:
// time to change, cool down and get to the room, or back to the ring. The
// website adds no gap of its own. People added at the desk have no website
// entry, so no classes, and are always free.
//
// Pure: no database or framework imports, so the desk pages can use it too.

const MINUTE = 60_000;

// The gap kept free either side of a class. The club website's own
// "scheduling conflicts" card uses the same 15 minutes, so the two sides
// warn about the same matches.
export const CLASS_CHANGEOVER_MS = 15 * MINUTE;

export interface ClassCommitment {
  personId: string;
  name: string;
  // "instructor", "assistant" or "volunteer" (another word from a later
  // version of the link is kept as it came).
  role: string;
  sessionId: string;
  title: string;
  start: number;
  end: number;
  location: string | null;
}

export interface BusyBlock {
  from: number;
  to: number;
}

// Each person's classes as blocks, widened by the gap either side, soonest
// first, with blocks that touch or overlap joined into one.
export function busyBlocks(commitments: readonly ClassCommitment[], gapMs: number = CLASS_CHANGEOVER_MS): Map<string, BusyBlock[]> {
  const byPerson = new Map<string, BusyBlock[]>();
  for (const item of commitments) {
    if (!(item.end > item.start)) continue;
    byPerson.set(item.personId, [...(byPerson.get(item.personId) ?? []), { from: item.start - gapMs, to: item.end + gapMs }]);
  }
  for (const [personId, list] of byPerson) {
    const sorted = [...list].sort((a, b) => a.from - b.from);
    const joined: BusyBlock[] = [];
    for (const block of sorted) {
      const last = joined[joined.length - 1];
      if (last && block.from <= last.to) last.to = Math.max(last.to, block.to);
      else joined.push({ ...block });
    }
    byPerson.set(personId, joined);
  }
  return byPerson;
}

// The earliest moment at or after "from" when a match of this length can
// start without running into any of the blocks.
export function freeFrom(from: number, lengthMs: number, blocks: readonly BusyBlock[] | undefined): number {
  if (!blocks || blocks.length === 0) return from;
  let at = from;
  for (let guard = 0; guard < 1000; guard++) {
    const hit = blocks.find((block) => at < block.to && at + lengthMs > block.from);
    if (!hit) return at;
    at = hit.to;
  }
  return at;
}

// "teaches", "assists at", "volunteers at".
export function roleWords(role: string): string {
  if (role === "instructor") return "teaches";
  if (role === "assistant") return "assists at";
  if (role === "volunteer") return "volunteers at";
  return "helps at";
}

// The start of a line in a list: "Teaching", "Assisting at".
export function roleLead(role: string): string {
  if (role === "instructor") return "Teaching";
  if (role === "assistant") return "Assisting at";
  if (role === "volunteer") return "Volunteering at";
  return "Helping at";
}

export interface ClashMatch {
  key: string;
  matchId: string | null;
  ringNumber: number;
  division: string;
  stage: string | null;
  red: { id: string | null };
  blue: { id: string | null };
  start: number | null;
  end: number | null;
  startedAt: number | null;
}

export interface ClassClash {
  personId: string;
  name: string;
  matchKey: string;
  matchId: string | null;
  ringNumber: number;
  division: string;
  stage: string | null;
  // When the match is expected to start and end.
  start: number;
  end: number;
  underWay: boolean;
  title: string;
  role: string;
  location: string | null;
  classStart: number;
  classEnd: number;
  // How far the match, with the gap either side, runs into the class.
  overlapMinutes: number;
}

// The matches still to come (or under way) that now run into a class of
// one of their fighters, counting the gap either side (only after, for a
// match already under way: its fighters are at the ring). One warning for
// each person and class: the first match that runs into it. Classes that
// are over by "now" are left out.
export function classClashes(matches: readonly ClashMatch[], commitments: readonly ClassCommitment[], options: { now?: number; gapMs?: number } = {}): ClassClash[] {
  const gapMs = options.gapMs ?? CLASS_CHANGEOVER_MS;
  const now = options.now ?? -Infinity;
  const byPerson = new Map<string, ClassCommitment[]>();
  for (const item of commitments) {
    if (item.end <= now || !(item.end > item.start)) continue;
    byPerson.set(item.personId, [...(byPerson.get(item.personId) ?? []), item]);
  }
  if (byPerson.size === 0) return [];
  const ordered = matches
    .filter((match): match is ClashMatch & { start: number; end: number } => match.start !== null && match.end !== null)
    .sort((a, b) => a.start - b.start);
  const out: ClassClash[] = [];
  const said = new Set<string>();
  for (const match of ordered) {
    const underWay = match.startedAt !== null;
    const busyFrom = match.start - (underWay ? 0 : gapMs);
    const busyTo = match.end + gapMs;
    for (const side of [match.red, match.blue]) {
      if (!side.id) continue;
      for (const item of byPerson.get(side.id) ?? []) {
        const key = `${item.personId}|${item.sessionId}|${item.role}`;
        if (said.has(key)) continue;
        const overlap = Math.min(busyTo, item.end) - Math.max(busyFrom, item.start);
        if (overlap <= 0) continue;
        said.add(key);
        out.push({
          personId: item.personId,
          name: item.name,
          matchKey: match.key,
          matchId: match.matchId,
          ringNumber: match.ringNumber,
          division: match.division,
          stage: match.stage,
          start: match.start,
          end: match.end,
          underWay,
          title: item.title,
          role: item.role,
          location: item.location,
          classStart: item.start,
          classEnd: item.end,
          overlapMinutes: Math.max(1, Math.ceil(overlap / MINUTE)),
        });
      }
    }
  }
  return out.sort((a, b) => a.start - b.start || a.name.localeCompare(b.name));
}

const minutesText = (count: number) => (count === 1 ? "1 minute" : `${count} minutes`);

// "Ada Example teaches Longsword basics (Studio B) from 10:15 to 11:45.
// Their match on ring 2 (Example rapier, Pool A) is expected at about
// 10:40, which runs into the class by 25 minutes, counting 15 minutes
// either side to change and get there. Move the match, or ask the club to
// move the class." "when" writes a moment in the page's own clock.
export function classClashText(clash: ClassClash, when: (at: number) => string, gapMs: number = CLASS_CHANGEOVER_MS): string {
  const where = clash.location ? ` (${clash.location})` : "";
  const what = [clash.division, clash.stage].filter(Boolean).join(", ");
  const match = clash.underWay ? `Their match on ring ${clash.ringNumber} (${what}) is on now and expected to end at about ${when(clash.end)}` : `Their match on ring ${clash.ringNumber} (${what}) is expected at about ${when(clash.start)}`;
  return `${clash.name} ${roleWords(clash.role)} ${clash.title}${where} from ${when(clash.classStart)} to ${when(clash.classEnd)}. ${match}, which runs into the class by ${minutesText(clash.overlapMinutes)}, counting ${minutesText(Math.round(gapMs / MINUTE))} either side to change and get there. Move the match, or ask the club to move the class.`;
}

// "Teaching Longsword basics, 18:00 to 19:30, Studio B": one class of a
// person, for a list.
export function commitmentLine(item: ClassCommitment, when: (at: number) => string): string {
  return `${roleLead(item.role)} ${item.title}, ${when(item.start)} to ${when(item.end)}${item.location ? `, ${item.location}` : ""}`;
}

// A ring's waiting matches in a new order that keeps the busy fighters'
// matches clear of their classes. "list" is the ring's list in its present
// order, each with its start from a plan that held the busy fighters'
// matches clear of their classes ("held" marks the matches that may move).
// The other matches keep their order; each match that may move goes just
// before the first match planned to start after it. Returns the ids in
// the new order.
export function clearOrder(list: readonly { id: string; start: number | null; held: boolean }[]): string[] {
  const startOf = (item: { start: number | null }) => item.start ?? Infinity;
  const out = list.filter((item) => !item.held);
  for (const item of list) {
    if (!item.held) continue;
    const at = out.findIndex((other) => startOf(other) > startOf(item));
    if (at === -1) out.push(item);
    else out.splice(at, 0, item);
  }
  return out.map((item) => item.id);
}
