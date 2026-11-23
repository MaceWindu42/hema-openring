// The scoring link, version 1: the agreement with a club website, written
// down in docs/website-link/SCORING-LINK-v1.md. This file holds what both
// the server and the desk page need to know about it: the limits, the kinds
// of object, the shapes of the website's answers, and how to tidy the
// address an organiser types.
//
// The website owns the agreement. Nothing here adds to it.
//
// No server-only imports: used by the desk page in the browser as well.
import { z } from "zod";

// Every address of the link sits under this path on the website.
export const LINK_PATH = "/api/scoring/v1";

// The limits the agreement gives (section 5). A website may choose smaller
// numbers; these are the ones it documents.
export const LINK_LIMITS = {
  bodyBytes: 1_000_000,
  objectsPerBatch: 200,
  objectBytes: 32_000,
  checkinsPerRequest: 500,
  seqMax: 2_147_483_647,
  readsPerMinute: 120,
  writesPerMinute: 120,
};

// How often results are sent, in seconds: what a new link starts with, and
// the range the desk allows.
export const SEND_SECONDS = { standard: 15, min: 5, max: 600 };

export const OBJECT_KINDS = ["ring", "match", "pool", "bracket", "placing", "desk_entrant", "division_state", "tournament_state"] as const;
export type ObjectKind = (typeof OBJECT_KINDS)[number];

// The order objects are sent in, so a match arrives before the pool or
// bracket that points at it (section 16 advises it; nothing needs it).
export const SEND_ORDER: readonly ObjectKind[] = ["desk_entrant", "match", "pool", "bracket", "placing", "ring", "division_state", "tournament_state"];

// Which kinds take a divisionId (section 9).
export const DIVISION_RULE: Record<ObjectKind, "required" | "optional" | "never"> = {
  ring: "never",
  match: "optional",
  pool: "required",
  bracket: "required",
  placing: "required",
  desk_entrant: "never",
  division_state: "required",
  tournament_state: "never",
};

// A scoring id: what this app calls its own objects (section 5).
export const SCORING_ID = /^[A-Za-z0-9._:~-]{1,100}$/;

// One object as it is sent in PUT /objects.
export interface OutgoingObject {
  kind: ObjectKind;
  id: string;
  seq: number;
  divisionId?: string;
  deleted?: true;
  data?: Record<string, unknown>;
}

// An object as this app builds it, before it has a sequence number.
export interface BuiltObject {
  kind: ObjectKind;
  id: string;
  divisionId: string | null;
  data: Record<string, unknown>;
}

// A pointer at a person (section 10): a website entrant, somebody added at
// the desk, or a label where nobody is in the place yet.
export type EntrantRef = { entrantId: string } | { deskId: string } | { label: string };

// ---------------------------------------------------------------------------
// The website's answers. Fields the agreement adds later are ignored.
// ---------------------------------------------------------------------------

const text = (max: number) => z.string().max(max);

export const tournamentAnswer = z.object({
  tournament: z.object({
    id: text(100),
    name: text(300),
    startsAt: z.string().nullish(),
    endsAt: z.string().nullish(),
    venue: z.string().nullish(),
    timeZone: z.string().nullish(),
    clubName: z.string().nullish(),
    logoUrl: z.string().nullish(),
    cancelled: z.boolean().nullish(),
  }),
  divisions: z
    .array(
      z.object({
        id: text(100),
        name: text(300),
        weapon: z.string().nullish(),
        tierLabel: z.string().nullish(),
        cap: z.number().nullish(),
      }),
    )
    .max(500),
});
export type TournamentAnswer = z.infer<typeof tournamentAnswer>;

export const ENTRANT_STATUSES = ["confirmed", "awaiting_payment", "withdrawn"] as const;
export type EntrantStatus = (typeof ENTRANT_STATUSES)[number];
export const RATINGS_CONSENT = ["granted", "anonymous", "not_asked"] as const;

export const websiteEntrant = z.object({
  entrantId: text(100).min(1),
  displayName: text(300),
  club: text(300).nullish(),
  // Kept as text, so a status a later version adds is reported, not a
  // reason to refuse the whole list.
  status: text(60),
  checkedIn: z.boolean().nullish(),
  hemaRatingsId: z.string().max(100).nullish(),
  ratingsConsent: z.string().max(60).nullish(),
  noPhotos: z.boolean().nullish(),
});
export type WebsiteEntrant = z.infer<typeof websiteEntrant>;

export const entrantsAnswer = z.object({
  divisions: z
    .array(
      z.object({
        divisionId: text(100),
        entrants: z.array(websiteEntrant).max(5000),
      }),
    )
    .max(500),
});
export type EntrantsAnswer = z.infer<typeof entrantsAnswer>;

export const objectsAnswer = z.object({
  objects: z.array(
    z.object({
      kind: z.string(),
      id: z.string(),
      seq: z.number(),
      deleted: z.boolean().nullish(),
    }),
  ),
});
export type ObjectsAnswer = z.infer<typeof objectsAnswer>;

export const putObjectsAnswer = z.object({
  results: z.array(
    z.object({
      kind: z.string(),
      id: z.string(),
      seq: z.number().nullish(),
      result: z.string(),
      reason: z.string().nullish(),
      message: z.string().nullish(),
      warnings: z.array(z.string()).nullish(),
    }),
  ),
});
export type PutObjectsAnswer = z.infer<typeof putObjectsAnswer>;

export const putCheckinsAnswer = z.object({
  results: z.array(
    z.object({
      entrantId: z.string(),
      result: z.string(),
      reason: z.string().nullish(),
    }),
  ),
});

export const errorAnswer = z.object({
  error: z.object({
    code: z.string(),
    message: z.string().nullish(),
    details: z.object({ retryAfterSeconds: z.number().nullish() }).passthrough().nullish(),
  }),
});

// The website's three ways of saying where somebody stands on HEMA Ratings,
// as this app stores it: true for yes, false for no, null for not asked.
// "not_asked" is treated as "anonymous" when results are sent to HEMA
// Ratings (section 7), which a null already means here.
export function consentFromWebsite(value: string | null | undefined): boolean | null {
  if (value === "granted") return true;
  if (value === "anonymous") return false;
  return null;
}

// ---------------------------------------------------------------------------
// The address an organiser types
// ---------------------------------------------------------------------------

// Takes the site address ("https://club.example") or the full scoring
// address ("https://club.example/api/scoring/v1/") and gives the scoring
// address with no slash at the end. Throws a message in plain words.
export function scoringAddress(typed: string): string {
  const value = typed.trim();
  if (!value) throw new Error("Type the website's address.");
  if (value.length > 300) throw new Error("That address is too long.");
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("That is not a web address. It should start with https://");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("The address should start with https://");
  if (url.username || url.password) throw new Error("Leave any name or password out of the address. The access code goes in its own box.");
  if (url.search || url.hash) throw new Error("Leave anything after a ? or # out of the address.");
  let path = url.pathname.replace(/\/+$/, "");
  if (!path.endsWith(LINK_PATH)) path = `${path}${LINK_PATH}`;
  return `${url.origin}${path}`;
}

// True for an address that only reaches this computer or one beside it in
// the hall, where plain http is not a risk to the code.
export function isLocalAddress(address: string): boolean {
  try {
    const host = new URL(address).hostname;
    return host === "localhost" || host === "127.0.0.1" || host === "[::1]" || host.endsWith(".localhost") || host.endsWith(".test");
  } catch {
    return false;
  }
}
