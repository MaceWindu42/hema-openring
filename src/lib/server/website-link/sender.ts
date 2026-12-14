// Results out: the background sender, inside the server process.
//
// Every few seconds (the link's send interval) it builds the objects from
// OpenRing's state, gives each changed one a higher sequence number in the
// outbox (the LinkObject table), and sends what the website has not yet
// acknowledged, in batches within the website's limits. It also tells the
// website about check-ins at the door, and checks the website's entrant
// list and its class times (version 1.1) for changes about once a minute.
//
// A website on version 1.0 answers a division's schedule with "unknown
// kind": that is noted once, the schedule's objects are dropped from the
// outbox, and none is built again until the link is set up again.
//
// It never stands in the way of the rest of the app: with the link off it
// does nothing at all, a website that cannot be reached only makes it wait
// and try again later (longer each time, and as long as the website asks
// when it says "too many requests"), and nothing it does can make a scoring
// request fail.
import fs from "node:fs";
import type { WebsiteLink } from "@/generated/prisma/client";
import { LINK_LIMITS, SCHEDULE_KIND, objectsAnswer, putCheckinsAnswer, putObjectsAnswer, type ObjectKind } from "@/lib/website-link/contract";
import { batches, catchUp, dueRows, reconcile, toOutgoing, type OutboxRow } from "@/lib/website-link/outbox";
import { getDb, type Db } from "../db";
import { dbFile } from "../paths";
import { buildObjects, hashObject } from "./build";
import { LinkError, callWebsite, type FetchLike } from "./client";
import { readCommitments } from "./commitments";
import { refreshLinkedPeople } from "./entrants";
import { LINK_ID, linkReady, loadLink, refusedLine } from "./settings";

// How often the website's entrant list is checked for changes.
export const ENTRANTS_EVERY_MS = 60_000;
// The longest wait between tries after failures.
const LONGEST_WAIT_MS = 10 * 60_000;
// The most batches one round sends, so a long catch-up is spread out and
// keeps well inside the website's 120 writes a minute.
const BATCHES_PER_ROUND = 20;

interface Holder {
  timer: ReturnType<typeof setInterval> | null;
  running: Promise<unknown> | null;
  nextAt: number;
  restarted: boolean;
  batchSize: number;
}

const holder = globalThis as unknown as { __websiteLink?: Holder };
function state(): Holder {
  return (holder.__websiteLink ??= { timer: null, running: null, nextAt: 0, restarted: true, batchSize: LINK_LIMITS.objectsPerBatch });
}

export interface RoundReport {
  // False when the link is off or not set up, or is waiting to try again.
  ran: boolean;
  accepted: number;
  stale: number;
  rejected: number;
  checkIns: number;
  waiting: number;
  error: string | null;
}

// Takes the access code out of anything about to be written to the log.
export function redact(text: string, code: string | null | undefined): string {
  return code ? text.split(code).join("[access code]") : text;
}

const toRow = (row: { kind: string; objectId: string; divisionId: string | null; seq: number; hash: string; deleted: boolean; data: string; sentSeq: number; rejectedSeq: number }): OutboxRow => ({
  kind: row.kind as ObjectKind,
  objectId: row.objectId,
  divisionId: row.divisionId,
  seq: row.seq,
  hash: row.hash,
  deleted: row.deleted,
  data: row.data,
  sentSeq: row.sentSeq,
  rejectedSeq: row.rejectedSeq,
});

async function loadOutbox(db: Db): Promise<OutboxRow[]> {
  return (await db.linkObject.findMany()).map(toRow);
}

const key = (row: { kind: string; objectId: string }) => ({ kind_objectId: { kind: row.kind, objectId: row.objectId } });

// Brings the outbox up to date with OpenRing's state. Works with the link
// off as well, so the desk can count what is waiting. Returns the rows.
export async function refreshOutbox(db: Db, now = Date.now()): Promise<OutboxRow[]> {
  const built = await buildObjects(db, now);
  const stored = await loadOutbox(db);
  const { created, changed } = reconcile(stored, built, hashObject);
  if (created.length + changed.length > 0) {
    const at = new Date(now);
    await db.$transaction(async (tx) => {
      for (const row of created) {
        await tx.linkObject.create({ data: { ...row, changedAt: at } });
      }
      for (const row of changed) {
        await tx.linkObject.update({ where: key(row), data: { divisionId: row.divisionId, seq: row.seq, hash: row.hash, deleted: row.deleted, data: row.data, changedAt: at } });
      }
    });
    return loadOutbox(db);
  }
  return stored;
}

function waitAfter(link: WebsiteLink, failures: number): number {
  return Math.min(LONGEST_WAIT_MS, link.sendSeconds * 1000 * 2 ** Math.max(0, failures - 1));
}

// One round: build, catch up if needed, send what is due, send check-ins,
// and now and then look at the entrant list. "force" is the desk's Send
// now: it tries even while waiting, or after the website refused the code.
export async function sendRound(db: Db, options: { now?: number; fetch?: FetchLike; force?: boolean; maxBatches?: number } = {}): Promise<RoundReport> {
  const now = options.now ?? Date.now();
  const report: RoundReport = { ran: false, accepted: 0, stale: 0, rejected: 0, checkIns: 0, waiting: 0, error: null };
  let link = await loadLink(db);
  if (!linkReady(link) || !link.enabled) return report;

  let rows = await refreshOutbox(db, now);
  report.waiting = dueRows(rows).length;
  if (!options.force && (link.stoppedReason || (link.retryAt && link.retryAt.getTime() > now))) return report;
  if (options.force && link.stoppedReason) link = await db.websiteLink.update({ where: { id: LINK_ID }, data: { stoppedReason: null } });

  report.ran = true;
  const target = { baseUrl: link.baseUrl, accessCode: link.accessCode, fetch: options.fetch };
  let sentSomething = false;
  try {
    // After a restart, a new address or code, or time offline: line the
    // outbox up with what the website holds (section 12).
    if (link.needsCatchUp) {
      const answer = await callWebsite(target, "GET", "/objects");
      const parsed = objectsAnswer.safeParse(answer.json);
      if (!parsed.success) throw new LinkError("version", "The website's list of what it holds was not in the shape the scoring link, version 1, describes.");
      const fixed = catchUp(
        rows,
        parsed.data.objects.map((item) => ({ kind: item.kind, id: item.id, seq: item.seq, deleted: item.deleted === true })),
      );
      await db.$transaction(async (tx) => {
        for (const row of fixed) await tx.linkObject.update({ where: key(row), data: { seq: row.seq, sentSeq: row.sentSeq } });
        await tx.websiteLink.update({ where: { id: LINK_ID }, data: { needsCatchUp: false } });
      });
      rows = await loadOutbox(db);
    }

    // What is due, in batches.
    const due = dueRows(rows);
    const sizes = state();
    const groups = batches(due, Math.min(sizes.batchSize, LINK_LIMITS.objectsPerBatch)).slice(0, options.maxBatches ?? BATCHES_PER_ROUND);
    let scheduleRefused = link.scheduleRefused;
    for (const whole of groups) {
      // Once the website has said it does not know the schedule, the rest
      // of this round's schedule objects stay at home.
      const group = scheduleRefused ? whole.filter((row) => row.kind !== SCHEDULE_KIND) : whole;
      if (group.length === 0) continue;
      let answer;
      try {
        answer = await callWebsite(target, "PUT", "/objects", { body: { objects: group.map(toOutgoing) } });
      } catch (problem) {
        if (problem instanceof LinkError && problem.kind === "invalid") {
          // The website could not read this one send. Its objects are put
          // aside until they change; the rest carry on.
          await db.$transaction(async (tx) => {
            for (const row of group) await tx.linkObject.update({ where: key(row), data: { rejectedSeq: row.seq, rejectedWhy: "The website could not read the send this was in." } });
          });
          report.rejected += group.length;
          continue;
        }
        throw problem;
      }
      const parsed = putObjectsAnswer.safeParse(answer.json);
      if (!parsed.success) throw new LinkError("version", "The website's answer to a send was not in the shape the scoring link, version 1, describes.");
      sentSomething = true;
      let refusedNow = false;
      await db.$transaction(async (tx) => {
        for (const [index, result] of parsed.data.results.entries()) {
          const row = group[index];
          if (!row || row.kind !== result.kind || row.objectId !== result.id) continue;
          if (result.result === "rejected" && result.reason === "unknown_kind" && row.kind === SCHEDULE_KIND) {
            // A website on version 1.0 (section 10): noted once, below.
            refusedNow = true;
            continue;
          }
          if (result.result === "accepted" || result.result === "stale") {
            await tx.linkObject.update({ where: key(row), data: { sentSeq: row.seq, rejectedWhy: null } });
            if (result.result === "accepted") report.accepted += 1;
            else report.stale += 1;
          } else if (result.result === "rejected") {
            const why = `${result.reason ?? "rejected"}${result.message ? `: ${result.message}` : ""}`.slice(0, 300);
            await tx.linkObject.update({ where: key(row), data: { rejectedSeq: row.seq, rejectedWhy: why } });
            report.rejected += 1;
          }
        }
        if (refusedNow) {
          // The website never stored one, so there is nothing to take
          // back: the schedule's rows simply go.
          await tx.linkObject.deleteMany({ where: { kind: SCHEDULE_KIND } });
          await tx.websiteLink.update({ where: { id: LINK_ID }, data: { scheduleRefused: true } });
        }
      });
      if (refusedNow) scheduleRefused = true;
    }

    // Check-ins at the door the website has not been told about
    // (section 13). People added at the desk have no website entrant.
    const people = await db.person.findMany({ where: { websiteEntrantId: { not: null } }, select: { id: true, websiteEntrantId: true, checkedIn: true, checkedInAt: true, websiteCheckedIn: true } });
    const changedAtDoor = people.filter((person) => person.websiteCheckedIn !== person.checkedIn);
    for (let start = 0; start < changedAtDoor.length; start += LINK_LIMITS.checkinsPerRequest) {
      const chunk = changedAtDoor.slice(start, start + LINK_LIMITS.checkinsPerRequest);
      const answer = await callWebsite(target, "PUT", "/checkins", {
        body: {
          checkins: chunk.map((person) => ({
            entrantId: person.websiteEntrantId as string,
            checkedIn: person.checkedIn,
            ...(person.checkedIn && person.checkedInAt ? { at: person.checkedInAt.toISOString() } : {}),
          })),
        },
      });
      sentSomething = true;
      const parsed = putCheckinsAnswer.safeParse(answer.json);
      const answered = new Set(parsed.success ? parsed.data.results.map((item) => item.entrantId) : chunk.map((person) => person.websiteEntrantId as string));
      await db.$transaction(async (tx) => {
        for (const person of chunk) {
          // Told, or refused for good (not an entrant of this tournament):
          // either way it is not sent again until the door changes it.
          if (!answered.has(person.websiteEntrantId as string)) continue;
          await tx.person.updateMany({ where: { id: person.id, checkedIn: person.checkedIn }, data: { websiteCheckedIn: person.checkedIn } });
          report.checkIns += 1;
        }
      });
    }

    // The entrant list and the class times, now and then: only fetched
    // when they changed. A website with no class times is not asked again.
    const fresh = (await loadLink(db)) as WebsiteLink;
    if (!fresh.entrantsReadAt || now - fresh.entrantsReadAt.getTime() >= ENTRANTS_EVERY_MS) {
      await refreshLinkedPeople(db, fresh, { fetch: options.fetch, now: new Date(now) });
      await readCommitments(db, (await loadLink(db)) as WebsiteLink, { fetch: options.fetch, now: new Date(now) });
    }

    const after = await loadOutbox(db);
    report.waiting = dueRows(after).length;
    const refused = after.filter((row) => row.rejectedSeq === row.seq && row.seq > row.sentSeq);
    const reasons = await db.linkObject.findMany({ where: { rejectedWhy: { not: null } }, select: { kind: true, objectId: true, rejectedWhy: true, data: true } });
    const refusedList = refused.slice(0, 20).map((row) => {
      const found = reasons.find((item) => item.kind === row.kind && item.objectId === row.objectId);
      let label = "";
      try {
        const data = JSON.parse(found?.data || "{}") as { label?: unknown; name?: unknown };
        label = typeof data.label === "string" ? data.label : typeof data.name === "string" ? data.name : "";
      } catch {
        label = "";
      }
      return refusedLine(row.kind, label, found?.rejectedWhy ?? "refused");
    });
    await db.websiteLink.update({
      where: { id: LINK_ID },
      data: {
        lastTryAt: new Date(now),
        ...(sentSomething ? { lastSendAt: new Date(now) } : {}),
        failures: 0,
        retryAt: null,
        lastError: null,
        stoppedReason: null,
        rejected: refusedList.length > 0 ? JSON.stringify(refusedList) : "",
      },
    });
    return report;
  } catch (problem) {
    const failures = link.failures + 1;
    const data: Partial<WebsiteLink> = { lastTryAt: new Date(now), failures, lastErrorAt: new Date(now) };
    if (problem instanceof LinkError) {
      data.lastError = problem.message;
      if (problem.kind === "unauthenticated" || problem.kind === "notFound" || problem.kind === "version" || problem.kind === "redirect") {
        data.stoppedReason = problem.message;
        data.retryAt = null;
      } else if (problem.kind === "rateLimited") {
        data.retryAt = new Date(now + (problem.retryAfterSeconds ?? 60) * 1000);
      } else if (problem.kind === "tooLarge") {
        const sizes = state();
        sizes.batchSize = Math.max(10, Math.floor(Math.min(sizes.batchSize, LINK_LIMITS.objectsPerBatch) / 2));
        data.retryAt = new Date(now + 1000);
      } else {
        data.retryAt = new Date(now + waitAfter(link, failures));
        // Back after time offline: ask the website what it holds first.
        data.needsCatchUp = true;
      }
    } else {
      data.lastError = "The results could not be prepared for the website. The rest of the app carries on as normal.";
      data.retryAt = new Date(now + waitAfter(link, failures));
      console.error("[website link] a round failed:", redact(problem instanceof Error ? `${problem.name}: ${problem.message}` : String(problem), link.accessCode));
    }
    await db.websiteLink.update({ where: { id: LINK_ID }, data });
    report.error = data.lastError ?? null;
    return report;
  }
}

// ---------------------------------------------------------------------------
// Running it in the background
// ---------------------------------------------------------------------------

// Runs one thing at a time: a round from the timer and a Send now from the
// desk never overlap.
export async function exclusive<T>(work: () => Promise<T>): Promise<T> {
  const held = state();
  while (held.running) await held.running.catch(() => undefined);
  const running = work();
  held.running = running;
  try {
    return await running;
  } finally {
    if (held.running === running) held.running = null;
  }
}

async function timerRound(): Promise<void> {
  const held = state();
  // Nothing is created by the sender: before the first start there is no
  // data file, and nothing to send.
  if (!fs.existsSync(dbFile())) {
    held.nextAt = Date.now() + 15_000;
    return;
  }
  const db = await getDb();
  if (held.restarted) {
    await afterRestart(db);
    held.restarted = false;
  }
  let link: WebsiteLink | null = null;
  try {
    link = await loadLink(db);
    if (linkReady(link) && link.enabled) await sendRound(db);
  } catch (problem) {
    console.error("[website link] a round failed:", redact(problem instanceof Error ? `${problem.name}: ${problem.message}` : String(problem), link?.accessCode));
  }
  const after = await loadLink(db).catch(() => null);
  const interval = (after?.sendSeconds ?? 15) * 1000;
  const retry = after?.retryAt ? after.retryAt.getTime() - Date.now() : interval;
  held.nextAt = Date.now() + Math.max(1000, Math.min(interval, retry));
}

// Starts the background sender once per server process. Called when the
// server starts (src/instrumentation.ts).
export function startWebsiteLink(): void {
  const held = state();
  if (held.timer) return;
  held.restarted = true;
  held.nextAt = Date.now() + 5_000;
  held.timer = setInterval(() => {
    if (held.running || Date.now() < held.nextAt) return;
    void exclusive(timerRound).catch(() => undefined);
  }, 1_000);
  held.timer.unref?.();
}

// After a backup is put back in place of the data file: the next round
// starts as after a restart, asking the website what it holds first.
export function websiteLinkAfterRestore(): void {
  const held = state();
  held.restarted = true;
  held.nextAt = Date.now() + 5_000;
}

// Sends at the next tick, for example after the settings changed.
export function wakeWebsiteLink(): void {
  state().nextAt = 0;
}

// Stops the timer. Used by tests.
export async function stopWebsiteLink(): Promise<void> {
  const held = state();
  if (held.timer) clearInterval(held.timer);
  held.timer = null;
  await held.running?.catch(() => undefined);
}

// What a restart means for the link: the website may hold things this
// copy does not know about (it may have been put back from a backup), so
// the next round asks the website what it holds first.
export async function afterRestart(db: Db): Promise<void> {
  await db.websiteLink.updateMany({ data: { needsCatchUp: true } });
  state().batchSize = LINK_LIMITS.objectsPerBatch;
}
