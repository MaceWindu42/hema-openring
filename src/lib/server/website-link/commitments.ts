// Who is busy, in: the club's class times from a website on version 1.1 of
// the link (GET /commitments, section 7a of the agreement).
//
// Read with the same access code and the same "only if something changed"
// tag as the entrant list, at the same pace. A website on version 1.0 has
// no such address and answers "not found": that means there are no class
// times to keep clear of, which the desk says once, in plain words, and the
// website is not asked again until the link is set up again. It is never a
// reason to stop sending results.
//
// Only people linked to a website entrant can have classes. People added at
// the desk are always free.
import type { WebsiteLink } from "@/generated/prisma/client";
import type { ClassCommitment } from "@/lib/commitments";
import { commitmentsAnswer, type CommitmentsAnswer } from "@/lib/website-link/contract";
import type { Db, DbOrTx } from "../db";
import { LinkError, callWebsite, type FetchLike } from "./client";
import { LINK_ID, linkReady, loadLink } from "./settings";

export interface CommitmentsRead {
  // "read": a list, new or unchanged. "missing": the website has none to
  // give (version 1.0). "skipped": it said so before, so it was not asked.
  outcome: "read" | "missing" | "skipped";
  changed: boolean;
}

// GET /commitments. Keeps the answer and its tag. A website that answers
// "not found" (or anything else that is not the link's answer) is marked
// as having no class times, and not asked again until the link is set up
// again. Other problems (no connection, too many requests) are thrown, as
// for every other read.
export async function readCommitments(db: DbOrTx, link: WebsiteLink, options: { fetch?: FetchLike; now?: Date } = {}): Promise<CommitmentsRead> {
  if (link.commitmentsMissing) return { outcome: "skipped", changed: false };
  const now = options.now ?? new Date();
  let answer;
  try {
    answer = await callWebsite({ baseUrl: link.baseUrl, accessCode: link.accessCode, fetch: options.fetch }, "GET", "/commitments", { etag: link.commitmentsBody ? link.commitmentsEtag : null });
  } catch (problem) {
    if (problem instanceof LinkError && problem.kind === "version") {
      await markMissing(db, now);
      return { outcome: "missing", changed: link.commitmentsBody !== null };
    }
    throw problem;
  }
  const body = answer.status === 304 ? (link.commitmentsBody ?? "") : answer.text;
  let parsed: CommitmentsAnswer | null = null;
  try {
    const result = commitmentsAnswer.safeParse(JSON.parse(body || "null"));
    parsed = result.success ? result.data : null;
  } catch {
    parsed = null;
  }
  if (!parsed) {
    await markMissing(db, now);
    return { outcome: "missing", changed: link.commitmentsBody !== null };
  }
  const changed = answer.status !== 304 && answer.text !== link.commitmentsBody;
  await db.websiteLink.update({
    where: { id: LINK_ID },
    data: { commitmentsBody: body, commitmentsEtag: answer.status === 304 ? link.commitmentsEtag : answer.etag, commitmentsReadAt: now },
  });
  return { outcome: "read", changed };
}

async function markMissing(db: DbOrTx, now: Date): Promise<void> {
  await db.websiteLink.update({
    where: { id: LINK_ID },
    data: { commitmentsMissing: true, commitmentsBody: null, commitmentsEtag: null, commitmentsReadAt: now },
  });
}

// The class times kept from the website's last answer, for the people
// linked to its entrants. Empty with no link, no answer, or nobody busy.
// A class with a time that cannot be read is left out.
export async function loadCommitments(db: Db): Promise<ClassCommitment[]> {
  const link = await loadLink(db);
  if (!linkReady(link) || !link.commitmentsBody) return [];
  return commitmentsFrom(db, link.commitmentsBody);
}

export async function commitmentsFrom(db: Db, body: string): Promise<ClassCommitment[]> {
  let answer: CommitmentsAnswer;
  try {
    const parsed = commitmentsAnswer.safeParse(JSON.parse(body));
    if (!parsed.success) return [];
    answer = parsed.data;
  } catch {
    return [];
  }
  if (answer.commitments.length === 0) return [];
  const ids = [...new Set(answer.commitments.map((item) => item.entrantId))];
  const people = await db.person.findMany({ where: { websiteEntrantId: { in: ids } }, select: { id: true, name: true, websiteEntrantId: true } });
  const byEntrant = new Map(people.map((person) => [person.websiteEntrantId as string, person]));
  const out: ClassCommitment[] = [];
  for (const item of answer.commitments) {
    const person = byEntrant.get(item.entrantId);
    const start = Date.parse(item.startsAt);
    const end = Date.parse(item.endsAt);
    if (!person || !Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
    out.push({
      personId: person.id,
      name: person.name,
      role: item.role,
      sessionId: item.sessionId,
      title: item.title.trim().slice(0, 120) || "A class",
      start,
      end,
      location: item.location?.trim() ? item.location.trim().slice(0, 120) : null,
    });
  }
  return out.sort((a, b) => a.start - b.start || a.name.localeCompare(b.name));
}

// What the desk says about the class times, in plain words.
export interface CommitmentsStatus {
  // "none yet": not read. "missing": the website has none to give.
  state: "none yet" | "missing" | "read";
  readAt: number | null;
  classesRunning: boolean | null;
  // The classes of people linked here, soonest first.
  list: ClassCommitment[];
  // Classes of website entrants not linked to anyone here.
  unlinked: number;
}

export async function loadCommitmentsStatus(db: Db, link: WebsiteLink | null): Promise<CommitmentsStatus> {
  if (!link || !linkReady(link)) return { state: "none yet", readAt: null, classesRunning: null, list: [], unlinked: 0 };
  if (link.commitmentsMissing) return { state: "missing", readAt: link.commitmentsReadAt?.getTime() ?? null, classesRunning: null, list: [], unlinked: 0 };
  if (!link.commitmentsBody) return { state: "none yet", readAt: null, classesRunning: null, list: [], unlinked: 0 };
  let total = 0;
  let classesRunning: boolean | null = null;
  try {
    const parsed = commitmentsAnswer.safeParse(JSON.parse(link.commitmentsBody));
    if (parsed.success) {
      total = parsed.data.commitments.length;
      classesRunning = parsed.data.classesRunning ?? null;
    }
  } catch {
    total = 0;
  }
  const list = await commitmentsFrom(db, link.commitmentsBody);
  return { state: "read", readAt: link.commitmentsReadAt?.getTime() ?? null, classesRunning, list: list.slice(0, 200), unlinked: Math.max(0, total - list.length) };
}
