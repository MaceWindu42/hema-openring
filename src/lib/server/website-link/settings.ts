// The link's settings and how it stands, for the desk.
//
// The access code is kept in the data file like the organiser's other
// secrets and never leaves the server again once saved: the desk is only
// told whether one is saved.
import crypto from "node:crypto";
import type { WebsiteLink } from "@/generated/prisma/client";
import { SEND_SECONDS, isLocalAddress, scoringAddress } from "@/lib/website-link/contract";
import type { Db, DbOrTx } from "../db";
import { HttpError } from "../http";
import { loadCommitmentsStatus, type CommitmentsStatus } from "./commitments";

export const LINK_ID = "main";

export async function loadLink(db: DbOrTx): Promise<WebsiteLink | null> {
  return db.websiteLink.findUnique({ where: { id: LINK_ID } });
}

// What a link needs before it can be used.
export function linkReady(link: WebsiteLink | null): link is WebsiteLink {
  return link !== null && link.baseUrl !== "" && link.accessCode !== "";
}

export interface LinkSettingsInput {
  baseUrl?: string;
  accessCode?: string;
  enabled?: boolean;
  sendSeconds?: number;
}

// An access code is one line of printable characters, up to 200 (section 4
// of the agreement says to treat it as an opaque string that long).
export function checkAccessCode(code: string): string {
  const tidy = code.trim();
  if (!tidy) throw new HttpError(400, "Paste the access code the website showed you.");
  if (tidy.length > 200) throw new HttpError(400, "That access code is too long. Copy it again from the website.");
  if (!/^[\x21-\x7e]+$/.test(tidy)) throw new HttpError(400, "That access code has spaces or other characters a code never has. Copy it again from the website, on its own.");
  return tidy;
}

export async function saveLinkSettings(db: Db, input: LinkSettingsInput): Promise<string> {
  return db.$transaction(async (tx) => {
    const link = await loadLink(tx);
    const data: Partial<Omit<WebsiteLink, "id" | "createdAt" | "updatedAt">> = {};
    const notes: string[] = [];
    let target = false;
    if (input.baseUrl !== undefined) {
      let address: string;
      try {
        address = scoringAddress(input.baseUrl);
      } catch (problem) {
        throw new HttpError(400, problem instanceof Error ? problem.message : "That address could not be read.");
      }
      if (address !== link?.baseUrl) {
        data.baseUrl = address;
        target = true;
      }
      // Saving the address again is setting the link up again: a website
      // that had no class times, or refused the schedule, may have been
      // updated since, so both are tried afresh.
      if (link?.commitmentsMissing) data.commitmentsMissing = false;
      if (link?.scheduleRefused) data.scheduleRefused = false;
      if (address.startsWith("http:") && !isLocalAddress(address)) notes.push("The address starts with http, so the access code would cross the internet unprotected. Use the website's https address if it has one.");
    }
    if (input.accessCode !== undefined && input.accessCode.trim() !== "") {
      const code = checkAccessCode(input.accessCode);
      if (code !== link?.accessCode) {
        data.accessCode = code;
        target = true;
      }
    }
    if (input.sendSeconds !== undefined) {
      const seconds = input.sendSeconds;
      if (!Number.isInteger(seconds) || seconds < SEND_SECONDS.min || seconds > SEND_SECONDS.max) {
        throw new HttpError(400, `Send every ${SEND_SECONDS.min} to ${SEND_SECONDS.max} seconds.`);
      }
      data.sendSeconds = seconds;
    }
    if (input.enabled !== undefined) data.enabled = input.enabled;
    if (target) {
      // Another website, or another code: what the old one was sent says
      // nothing about this one, so the next send first asks what it holds.
      data.needsCatchUp = true;
      data.stoppedReason = null;
      data.failures = 0;
      data.retryAt = null;
      data.lastError = null;
      data.lastErrorAt = null;
      data.rejected = "";
      data.tournamentEtag = null;
      data.tournamentBody = null;
      data.entrantsEtag = null;
      data.entrantsBody = null;
      data.entrantsReadAt = null;
      // What the old website said about version 1.1 says nothing about
      // this one: its class times are asked for, and the schedule sent,
      // afresh.
      data.commitmentsEtag = null;
      data.commitmentsBody = null;
      data.commitmentsReadAt = null;
      data.commitmentsMissing = false;
      data.scheduleRefused = false;
      if (data.baseUrl !== undefined) data.websiteName = null;
    }
    const after = { baseUrl: data.baseUrl ?? link?.baseUrl ?? "", accessCode: data.accessCode ?? link?.accessCode ?? "", enabled: data.enabled ?? link?.enabled ?? false };
    if (after.enabled && (!after.baseUrl || !after.accessCode)) {
      throw new HttpError(400, "Save the website's address and the access code before turning the link on.");
    }
    if (input.enabled === true && link?.stoppedReason) data.stoppedReason = null;
    if (link) {
      if (Object.keys(data).length > 0) {
        if (target) await tx.linkObject.updateMany({ data: { sentSeq: 0, rejectedSeq: 0, rejectedWhy: null } });
        await tx.websiteLink.update({ where: { id: LINK_ID }, data });
      }
    } else {
      await tx.websiteLink.create({ data: { id: LINK_ID, ...data } });
    }
    const parts = ["Saved."];
    if (input.enabled === true) parts.push("Results are sent to the website from now on.");
    if (input.enabled === false) parts.push("The link is off. Nothing is sent to the website.");
    return [...parts, ...notes].join(" ");
  });
}

// ---------------------------------------------------------------------------
// How it stands
// ---------------------------------------------------------------------------

export interface LinkStatus {
  baseUrl: string;
  hasCode: boolean;
  enabled: boolean;
  sendSeconds: number;
  // True for a plain http address that leaves the hall.
  unprotected: boolean;
  websiteName: string | null;
  // One line saying how it stands, in plain words.
  headline: string;
  tone: "good" | "warn" | "quiet";
  lastSendAt: number | null;
  lastTryAt: number | null;
  lastError: string | null;
  lastErrorAt: number | null;
  retryAt: number | null;
  stoppedReason: string | null;
  // Objects waiting to be sent, and objects the website holds from here.
  waiting: number;
  sent: number;
  refused: { what: string; why: string }[];
  // People checked in or out at the door that the website has not been told.
  checkInsWaiting: number;
  linkedDivisions: { id: string; name: string }[];
  entrantsReadAt: number | null;
  // True when the website's entrant list has changed since it was last
  // saved here.
  entrantsChanged: boolean;
  // Version 1.1: the club's class times, and whether the website refused
  // a division's schedule (a website on version 1.0), so it is not sent.
  classTimes: CommitmentsStatus;
  scheduleRefused: boolean;
}

const KIND_WORDS: Record<string, string> = {
  ring: "Ring",
  match: "Match",
  pool: "Pool table",
  bracket: "Bracket",
  placing: "Placing",
  desk_entrant: "Person added at the desk",
  division_state: "Division final mark",
  tournament_state: "Tournament final mark",
  division_schedule: "Division schedule",
};

export function readRefused(text: string): LinkStatus["refused"] {
  try {
    const list = JSON.parse(text) as unknown;
    return Array.isArray(list) ? (list as LinkStatus["refused"]).slice(0, 20) : [];
  } catch {
    return [];
  }
}

export function refusedLine(kind: string, label: string, why: string): { what: string; why: string } {
  return { what: `${KIND_WORDS[kind] ?? kind}${label ? `: ${label}` : ""}`.slice(0, 120), why: why.slice(0, 200) };
}

export async function loadLinkStatus(db: Db, now = Date.now()): Promise<LinkStatus> {
  const link = await loadLink(db);
  const [rows, linkedEvents, linkedPeople] = await Promise.all([
    db.linkObject.findMany({ select: { seq: true, sentSeq: true, rejectedSeq: true, deleted: true } }),
    db.event.findMany({ where: { websiteDivisionId: { not: null } }, orderBy: { createdAt: "asc" }, select: { id: true, name: true } }),
    db.person.findMany({ where: { websiteEntrantId: { not: null } }, select: { checkedIn: true, websiteCheckedIn: true } }),
  ]);
  const waiting = rows.filter((row) => row.seq > row.sentSeq && row.seq !== row.rejectedSeq).length;
  const sent = rows.filter((row) => row.sentSeq > 0 && !row.deleted).length;
  const checkInsWaiting = linkedPeople.filter((person) => person.websiteCheckedIn !== person.checkedIn).length;
  const enabled = link?.enabled ?? false;
  const ready = linkReady(link);

  let headline: string;
  let tone: LinkStatus["tone"] = "quiet";
  if (!ready) headline = "Not set up. The link is optional: nothing leaves the hall until it is set up and turned on.";
  else if (!enabled) headline = "The link is off. Nothing is sent to the website.";
  else if (link.stoppedReason) {
    headline = `Sending has stopped: ${link.stoppedReason}`;
    tone = "warn";
  } else if (link.lastError && link.failures > 0) {
    headline = `Waiting to try again: ${link.lastError}`;
    tone = "warn";
  } else if (linkedEvents.length === 0) {
    headline = "On, but no division is linked to the website yet. Fetch entrants to link them.";
  } else if (waiting > 0) {
    headline = waiting === 1 ? "On. 1 change is waiting to be sent." : `On. ${waiting} changes are waiting to be sent.`;
    tone = "good";
  } else {
    headline = link.lastSendAt ? "On. The website has everything." : "On. Nothing has been sent yet.";
    tone = "good";
  }

  return {
    baseUrl: link?.baseUrl ?? "",
    hasCode: (link?.accessCode ?? "") !== "",
    enabled,
    sendSeconds: link?.sendSeconds ?? SEND_SECONDS.standard,
    unprotected: (link?.baseUrl ?? "").startsWith("http:") && !isLocalAddress(link?.baseUrl ?? ""),
    websiteName: link?.websiteName ?? null,
    headline,
    tone,
    lastSendAt: link?.lastSendAt?.getTime() ?? null,
    lastTryAt: link?.lastTryAt?.getTime() ?? null,
    lastError: link?.lastError ?? null,
    lastErrorAt: link?.lastErrorAt?.getTime() ?? null,
    retryAt: link?.retryAt && link.retryAt.getTime() > now ? link.retryAt.getTime() : null,
    stoppedReason: link?.stoppedReason ?? null,
    waiting: ready && enabled ? waiting : 0,
    sent,
    refused: readRefused(link?.rejected ?? ""),
    checkInsWaiting: ready && enabled ? checkInsWaiting : 0,
    linkedDivisions: linkedEvents,
    entrantsReadAt: link?.entrantsReadAt?.getTime() ?? null,
    entrantsChanged: Boolean(link?.entrantsBody && link.entrantsSavedHash !== null && link.entrantsSavedHash !== listFingerprint(link.entrantsBody)),
    classTimes: await loadCommitmentsStatus(db, link),
    scheduleRefused: ready ? (link?.scheduleRefused ?? false) : false,
  };
}

// A short fingerprint of answers from the website.
export function fingerprintOf(...texts: (string | null | undefined)[]): string {
  const hash = crypto.createHash("sha256");
  for (const text of texts) hash.update(`${(text ?? "").length}:${text ?? ""}`);
  return hash.digest("hex").slice(0, 24);
}

// The entrant list's fingerprint, leaving out check-in marks: those are
// kept up to date by themselves (and many were sent from here), so they
// are no reason to ask the organiser to look at the list again.
export function listFingerprint(body: string | null | undefined): string {
  try {
    const parsed = JSON.parse(body ?? "null") as { divisions?: { entrants?: Record<string, unknown>[] }[] } | null;
    for (const division of parsed?.divisions ?? []) for (const entrant of division.entrants ?? []) delete entrant.checkedIn;
    return fingerprintOf(JSON.stringify(parsed));
  } catch {
    return fingerprintOf(body);
  }
}
