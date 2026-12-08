// A made-up club website that speaks the scoring link, version 1.1
// (docs/website-link/SCORING-LINK-v1.1.md), for tests and for trying the
// link out with no real website. It keeps everything in memory.
//
// It does what the agreement says a website does: one access code for one
// tournament, the reads with ETags, objects stored by kind and id only
// when the sequence number is higher, tombstones, per-object answers, the
// shapes of section 10 checked strictly, the size and batch limits, "too
// many requests" with Retry-After, the list of what it holds, and
// check-ins. From version 1.1: who is busy at the club's classes
// (GET /commitments), the "division_schedule" kind and a match's
// "estimatedAt". With { version: "1.0" } it behaves as a website from
// before 1.1: a plain "not found" page for /commitments, and
// "unknown_kind" for a division's schedule. It never contacts anything.
//
// Run on its own (for the scripted pass, or to try the desk by hand):
//
//   node scripts/fake-website.mjs          (listens on http://localhost:3401)
//   node scripts/fake-website.mjs 3402
//
//   node scripts/fake-website.mjs 3402 1.0   (as a website on version 1.0)
//
// The scoring address to type on the desk is then
// http://localhost:3401/api/scoring/v1 and the access code is FAKE_CODE
// below. Two extra addresses, outside the agreement, are for tests:
// GET /__fake/state shows everything stored, and POST /__fake/control can
// make the site go offline or answer "too many requests", set the class
// times ({ commitments: [...] }) or the version ({ version: "1.0" }).
import crypto from "node:crypto";
import http from "node:http";
import { fileURLToPath } from "node:url";

export const FAKE_CODE = "hsl_fake-website-code-for-tests-only-0000000000";
export const FAKE_PORT = 3401;
const BASE = "/api/scoring/v1";

const KINDS_V1 = ["ring", "match", "pool", "bracket", "placing", "desk_entrant", "division_state", "tournament_state"];
const KINDS = [...KINDS_V1, "division_schedule"];
const DIVISION_RULE = {
  ring: "never",
  match: "optional",
  pool: "required",
  bracket: "required",
  placing: "required",
  desk_entrant: "never",
  division_state: "required",
  tournament_state: "never",
  division_schedule: "required",
};
const PART_KINDS = ["pools", "roundRobin", "bracket", "finalPool"];
const DATE = /^\d{4}-\d{2}-\d{2}$/;
// How far either side of the tournament the class times reach.
const MARGIN_HOURS = 3;
const SCORING_ID = /^[A-Za-z0-9._:~-]{1,100}$/;
const COLUMN_KEY = /^[A-Za-z0-9_]{1,30}$/;
const SEQ_MAX = 2_147_483_647;
const TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;

// A small made-up tournament: two divisions, and people whose names match
// some of OpenRing's made-up tournament, so they are found by name.
export function exampleTournament() {
  return {
    tournament: {
      id: "fake-tournament-1",
      name: "Example Autumn Open",
      startsAt: "2026-12-05T16:00:00.000Z",
      endsAt: "2026-12-06T01:00:00.000Z",
      venue: "Example Sports Hall",
      timeZone: "America/Denver",
      clubName: "Example Historical Fencing",
      logoUrl: null,
      cancelled: false,
    },
    divisions: [
      { id: "fake-div-longsword", name: "Try-it longsword", weapon: "Longsword", tierLabel: null, cap: 32 },
      { id: "fake-div-rapier", name: "Example rapier", weapon: "Rapier", tierLabel: null, cap: null },
    ],
    entrants: {
      "fake-div-longsword": [
        entrant("fake-ent-aldous", "Aldous Venn", "Ironwood Fencing Guild", "confirmed", { checkedIn: true, hemaRatingsId: "1001", ratingsConsent: "granted" }),
        entrant("fake-ent-marit", "Marit Solberg", "Harbour Lane Historical Fencing", "confirmed", { ratingsConsent: "not_asked", noPhotos: true }),
        entrant("fake-ent-ada", "Ada Example", "Example Historical Fencing", "confirmed", { ratingsConsent: "granted" }),
        entrant("fake-ent-held", "Bea Pending", "Example Historical Fencing", "awaiting_payment"),
        entrant("fake-ent-gone", "Cal Gone", "Example Historical Fencing", "withdrawn"),
      ],
      "fake-div-rapier": [entrant("fake-ent-ada", "Ada Example", "Example Historical Fencing", "confirmed", { ratingsConsent: "granted" })],
    },
  };
}

// One class someone entered teaches, assists at or volunteers for.
export function commitment(entrantId, role, sessionId, title, startsAt, endsAt, extra = {}) {
  return { entrantId, role, sessionId, title, startsAt, endsAt, location: null, status: "scheduled", ...extra };
}

export function entrant(entrantId, displayName, club, status, extra = {}) {
  return { entrantId, displayName, club, status, checkedIn: false, hemaRatingsId: null, ratingsConsent: "granted", noPhotos: false, ...extra };
}

const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const isText = (value, max) => typeof value === "string" && value.trim().length >= 1 && value.trim().length <= max;
const optText = (value, max) => value === undefined || value === null || (typeof value === "string" && value.length <= max);
const optId = (value) => value === undefined || value === null || (typeof value === "string" && SCORING_ID.test(value));
const isTime = (value) => typeof value === "string" && TIME.test(value) && !Number.isNaN(Date.parse(value));
const optTime = (value) => value === undefined || value === null || isTime(value);
const optInt = (value) => value === undefined || value === null || Number.isInteger(value);
const isFigure = (value) => (typeof value === "number" && Number.isFinite(value)) || (typeof value === "string" && value.length <= 20);
const optFigure = (value) => value === undefined || value === null || isFigure(value);
const idList = (value, max) => value === undefined || value === null || (Array.isArray(value) && value.length <= max && value.every((item) => typeof item === "string" && SCORING_ID.test(item)));

// Checks one object's data against section 10. Returns the problems, and
// the entrant ids it points at.
export function checkData(kind, data) {
  const problems = [];
  const entrants = [];
  const ref = (value, path, person) => {
    if (!isObject(value)) return problems.push(`${path} must be an object`);
    const hasEntrant = value.entrantId !== undefined && value.entrantId !== null;
    const hasDesk = value.deskId !== undefined && value.deskId !== null;
    if (hasEntrant && hasDesk) problems.push(`${path} has both entrantId and deskId`);
    if (hasEntrant && !(typeof value.entrantId === "string" && value.entrantId.length >= 1 && value.entrantId.length <= 100)) problems.push(`${path}.entrantId`);
    if (hasEntrant) entrants.push(value.entrantId);
    if (hasDesk && !(typeof value.deskId === "string" && SCORING_ID.test(value.deskId))) problems.push(`${path}.deskId`);
    if (!optText(value.label, 80)) problems.push(`${path}.label`);
    if (person && !hasEntrant && !hasDesk) problems.push(`${path} must be a person`);
    if (!person && !hasEntrant && !hasDesk && !isText(value.label, 80)) problems.push(`${path} needs an entrantId, a deskId or a label`);
  };
  if (!isObject(data)) return { problems: ["data must be an object"], entrants };
  if ("__deleted" in data) problems.push("__deleted is reserved");
  switch (kind) {
    case "ring":
      if (!isText(data.name, 80)) problems.push("name");
      if (!optId(data.currentMatchId)) problems.push("currentMatchId");
      if (!idList(data.nextMatchIds, 10)) problems.push("nextMatchIds");
      if (!optText(data.note, 200)) problems.push("note");
      if (!optInt(data.sortOrder)) problems.push("sortOrder");
      break;
    case "match":
      for (const side of ["a", "b"]) {
        ref(data[side], side, false);
        if (isObject(data[side]) && !(data[side].score === undefined || data[side].score === null || (typeof data[side].score === "number" && Number.isFinite(data[side].score) && Math.abs(data[side].score) <= 9999))) problems.push(`${side}.score`);
      }
      if (!["scheduled", "live", "complete"].includes(data.status)) problems.push("status");
      if (!(data.winner === undefined || data.winner === null || ["a", "b", "draw"].includes(data.winner))) problems.push("winner");
      if (!optText(data.label, 80)) problems.push("label");
      if (!optText(data.round, 80)) problems.push("round");
      if (!optId(data.poolId)) problems.push("poolId");
      if (!optId(data.ringId)) problems.push("ringId");
      for (const time of ["scheduledAt", "startedAt", "finishedAt", "estimatedAt"]) if (!optTime(data[time])) problems.push(time);
      if (!optText(data.note, 200)) problems.push("note");
      if (!(data.stats === undefined || data.stats === null || (Array.isArray(data.stats) && data.stats.length <= 12 && data.stats.every((item) => isObject(item) && isText(item.label, 40) && optFigure(item.a) && optFigure(item.b) && optFigure(item.value))))) problems.push("stats");
      break;
    case "pool":
      if (!isText(data.name, 80)) problems.push("name");
      if (!(Array.isArray(data.columns) && data.columns.length <= 12 && data.columns.every((column) => isObject(column) && typeof column.key === "string" && COLUMN_KEY.test(column.key) && isText(column.label, 30)))) problems.push("columns");
      if (!(Array.isArray(data.rows) && data.rows.length <= 100)) problems.push("rows");
      else
        data.rows.forEach((row, index) => {
          if (!isObject(row)) return problems.push(`rows[${index}]`);
          ref(row.entrant, `rows[${index}].entrant`, true);
          if (!optFigure(row.rank)) problems.push(`rows[${index}].rank`);
          if (!(row.values === undefined || row.values === null || (isObject(row.values) && Object.values(row.values).every(isFigure)))) problems.push(`rows[${index}].values`);
        });
      if (!idList(data.matchIds, 500)) problems.push("matchIds");
      if (!optInt(data.sortOrder)) problems.push("sortOrder");
      break;
    case "bracket":
      if (!(Array.isArray(data.rounds) && data.rounds.length >= 1 && data.rounds.length <= 12 && data.rounds.every((round) => isObject(round) && isText(round.label, 60) && Array.isArray(round.matchIds) && idList(round.matchIds, 64)))) problems.push("rounds");
      if (!optText(data.name, 80)) problems.push("name");
      if (!optInt(data.sortOrder)) problems.push("sortOrder");
      break;
    case "placing":
      if (!(Number.isInteger(data.place) && data.place >= 1 && data.place <= 9999)) problems.push("place");
      ref(data.entrant, "entrant", true);
      if (!optText(data.placeLabel, 12)) problems.push("placeLabel");
      if (!optText(data.note, 120)) problems.push("note");
      break;
    case "desk_entrant":
      if (!isText(data.name, 120)) problems.push("name");
      if (!optText(data.club, 120)) problems.push("club");
      break;
    case "division_state":
    case "tournament_state":
      if (!["live", "final"].includes(data.status)) problems.push("status");
      if (!isTime(data.at)) problems.push("at");
      break;
    case "division_schedule":
      if (!(typeof data.date === "string" && DATE.test(data.date))) problems.push("date");
      if (!optText(data.dayName, 40)) problems.push("dayName");
      if (!isTime(data.plannedStart)) problems.push("plannedStart");
      if (!optTime(data.estimatedFinish)) problems.push("estimatedFinish");
      if (!(data.parts === undefined || data.parts === null || (Array.isArray(data.parts) && data.parts.length <= 4 && data.parts.every((part) => isObject(part) && PART_KINDS.includes(part.kind) && optTime(part.estimatedStart) && optTime(part.estimatedFinish))))) problems.push("parts");
      if (!idList(data.ringIds, 20)) problems.push("ringIds");
      if (!(data.ringNames === undefined || data.ringNames === null || (Array.isArray(data.ringNames) && data.ringNames.length <= 20 && data.ringNames.every((name) => isText(name, 80))))) problems.push("ringNames");
      if (typeof data.tentative !== "boolean") problems.push("tentative");
      if (!optText(data.note, 200)) problems.push("note");
      if (!optInt(data.sortOrder)) problems.push("sortOrder");
      if (!(data.minutesPerMatch === undefined || data.minutesPerMatch === null || (Number.isInteger(data.minutesPerMatch) && data.minutesPerMatch >= 1 && data.minutesPerMatch <= 240))) problems.push("minutesPerMatch");
      break;
  }
  return { problems, entrants };
}

export function createFakeWebsite(options = {}) {
  const example = exampleTournament();
  const site = {
    code: options.code ?? FAKE_CODE,
    tournament: options.tournament ?? example.tournament,
    divisions: options.divisions ?? example.divisions,
    entrants: options.entrants ?? example.entrants,
    // "1.1", or "1.0" for a website from before the class times and the
    // schedule.
    version: options.version ?? "1.1",
    // The classes people entered teach, assist at or volunteer for.
    commitments: options.commitments ?? [],
    classesRunning: options.classesRunning ?? false,
    limits: { body: 1_000_000, batch: 200, objectBytes: 32_000, objectsKept: 20_000, checkins: 500, reads: 120, writes: 120, ...options.limits },
    // Stored objects by "kind|id".
    objects: new Map(),
    // Check-in marks by entrantId: { checkedIn, at }.
    checkins: new Map(),
    // Every request: method, path and status. Never the code.
    /** @type {{ method: string | undefined, path: string, status: number }[]} */
    requests: [],
    // Everything that arrived on the wire, for tests that look for the code.
    /** @type {string[]} */
    received: [],
    offline: false,
    deleted: false,
    // Answers to give instead of the real one, in turn.
    /** @type {{ status: number, retryAfterSeconds?: number }[]} */
    forced: [],
    /** @type {{ reads: number[], writes: number[] }} */
    window: { reads: [], writes: [] },
    /** @type {string | null} */
    lastAcceptedAt: null,
  };

  const allEntrants = () => new Set(Object.values(site.entrants).flat().map((item) => item.entrantId));
  const kinds = () => (site.version === "1.0" ? KINDS_V1 : KINDS);

  // GET /commitments: the classes of people entered (not withdrawn) that
  // overlap the tournament's times widened by the margin, soonest first.
  function commitmentsBody() {
    const hour = 3_600_000;
    const from = new Date(Date.parse(site.tournament.startsAt) - MARGIN_HOURS * hour);
    const to = new Date(Date.parse(site.tournament.endsAt) + MARGIN_HOURS * hour);
    const entered = new Set(Object.values(site.entrants).flat().filter((item) => item.status !== "withdrawn").map((item) => item.entrantId));
    const commitments = site.commitments
      .filter((item) => entered.has(item.entrantId) && Date.parse(item.endsAt) > from.getTime() && Date.parse(item.startsAt) < to.getTime())
      .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))
      .map((item) => ({ entrantId: item.entrantId, role: item.role, sessionId: item.sessionId, title: item.title, startsAt: item.startsAt, endsAt: item.endsAt, location: item.location ?? null, status: item.status ?? "scheduled" }));
    return { classesRunning: site.classesRunning, window: { from: from.toISOString(), to: to.toISOString() }, commitments };
  }

  function send(response, status, body, headers = {}) {
    const text = body === undefined ? "" : JSON.stringify(body);
    response.writeHead(status, { "Content-Type": "application/json", ...headers });
    response.end(text);
    return status;
  }
  const fail = (response, status, code, message, details, headers) => send(response, status, { error: { code, message, ...(details ? { details } : {}) } }, headers);

  function withTag(request, response, body) {
    const text = JSON.stringify(body);
    const tag = `"${crypto.createHash("sha1").update(text).digest("base64url")}"`;
    if (request.headers["if-none-match"] === tag) {
      response.writeHead(304, { ETag: tag });
      response.end();
      return 304;
    }
    response.writeHead(200, { "Content-Type": "application/json", ETag: tag });
    response.end(text);
    return 200;
  }

  function entrantsBody() {
    return {
      divisions: site.divisions.map((division) => ({
        divisionId: division.id,
        entrants: (site.entrants[division.id] ?? []).map((item) => {
          const mark = site.checkins.get(item.entrantId);
          return mark ? { ...item, checkedIn: mark.checkedIn } : { ...item };
        }),
      })),
    };
  }

  function limited(kind) {
    const now = Date.now();
    const list = site.window[kind].filter((at) => now - at < 60_000);
    site.window[kind] = list;
    const limit = kind === "reads" ? site.limits.reads : site.limits.writes;
    if (list.length >= limit) return Math.max(1, Math.ceil((60_000 - (now - list[0])) / 1000));
    list.push(now);
    return 0;
  }

  function putObjects(body, response) {
    if (!isObject(body) || !Array.isArray(body.objects)) return fail(response, 400, "invalid_body", "Send { objects: [...] }.");
    if (body.objects.length > site.limits.batch) return fail(response, 413, "batch_too_large", `At most ${site.limits.batch} objects in one request.`);
    const divisionIds = new Set(site.divisions.map((division) => division.id));
    const known = allEntrants();
    const results = [];
    let accepted = 0;
    let stale = 0;
    let rejected = 0;
    for (const item of body.objects) {
      const head = isObject(item) ? { kind: item.kind, id: item.id, seq: item.seq } : { kind: null, id: null, seq: null };
      const reject = (reason, message) => {
        rejected += 1;
        results.push({ ...head, result: "rejected", reason, message });
      };
      if (!isObject(item) || typeof item.id !== "string" || !SCORING_ID.test(item.id) || !Number.isInteger(item.seq) || item.seq < 0 || item.seq > SEQ_MAX) {
        reject("invalid_item", "The envelope is wrong: id, seq, or not an object.");
        continue;
      }
      if (!kinds().includes(item.kind)) {
        reject("unknown_kind", "This website does not know that kind.");
        continue;
      }
      const rule = DIVISION_RULE[item.kind];
      const hasDivision = item.divisionId !== undefined && item.divisionId !== null;
      if (rule === "required" && !hasDivision) {
        reject("division_required", "This kind needs a divisionId.");
        continue;
      }
      if (rule === "never" && hasDivision) {
        reject("division_not_allowed", "This kind does not take a divisionId.");
        continue;
      }
      if (hasDivision && !divisionIds.has(item.divisionId)) {
        reject("unknown_division", "That divisionId is not a division of this tournament.");
        continue;
      }
      if ((item.kind === "tournament_state" && item.id !== "tournament") || (item.kind === "division_state" && item.id !== item.divisionId)) {
        reject("invalid_id", "A state object has a fixed id.");
        continue;
      }
      const deleted = item.deleted === true;
      let warnings = [];
      if (!deleted) {
        const size = Buffer.byteLength(JSON.stringify(item.data ?? null), "utf8");
        if (size > site.limits.objectBytes) {
          reject("item_too_large", "data is over the size limit.");
          continue;
        }
        const checked = checkData(item.kind, item.data);
        if (checked.problems.length > 0) {
          reject("invalid_data", `Wrong or missing: ${checked.problems.join(", ")}`);
          continue;
        }
        warnings = [...new Set(checked.entrants.filter((id) => !known.has(id)))].map((id) => `unknown_entrant:${id}`);
      }
      const key = `${item.kind}|${item.id}`;
      const held = site.objects.get(key);
      if (!held && site.objects.size >= site.limits.objectsKept) {
        reject("object_limit", "The tournament holds the most objects allowed.");
        continue;
      }
      if (held && held.seq >= item.seq) {
        stale += 1;
        results.push({ ...head, result: "stale" });
        continue;
      }
      site.objects.set(key, { kind: item.kind, id: item.id, seq: item.seq, deleted, divisionId: hasDivision ? item.divisionId : null, data: deleted ? null : item.data });
      accepted += 1;
      site.lastAcceptedAt = new Date().toISOString();
      results.push({ ...head, result: "accepted", ...(warnings.length > 0 ? { warnings } : {}) });
    }
    return send(response, 200, { results, accepted, stale, rejected, receivedAt: new Date().toISOString() });
  }

  function putCheckins(body, response) {
    if (!isObject(body) || !Array.isArray(body.checkins)) return fail(response, 400, "invalid_body", "Send { checkins: [...] }.");
    if (body.checkins.length > site.limits.checkins) return fail(response, 413, "batch_too_large", `At most ${site.limits.checkins} marks in one request.`);
    const known = allEntrants();
    const results = [];
    let updated = 0;
    let rejected = 0;
    for (const item of body.checkins) {
      if (!isObject(item) || typeof item.entrantId !== "string" || typeof item.checkedIn !== "boolean" || !optTime(item.at)) {
        rejected += 1;
        results.push({ entrantId: isObject(item) ? item.entrantId : null, result: "rejected", reason: "invalid_item" });
      } else if (!known.has(item.entrantId)) {
        rejected += 1;
        results.push({ entrantId: item.entrantId, result: "rejected", reason: "unknown_entrant" });
      } else {
        site.checkins.set(item.entrantId, { checkedIn: item.checkedIn, at: item.at ?? new Date().toISOString() });
        updated += 1;
        results.push({ entrantId: item.entrantId, result: "updated" });
      }
    }
    return send(response, 200, { results, updated, rejected });
  }

  async function readBody(request) {
    const chunks = [];
    let size = 0;
    for await (const chunk of request) {
      size += chunk.length;
      if (size > site.limits.body) return { tooLarge: true };
      chunks.push(chunk);
    }
    return { text: Buffer.concat(chunks).toString("utf8") };
  }

  async function handle(request, response) {
    const url = new URL(request.url ?? "/", "http://fake.invalid");
    const path = url.pathname;

    if (path === "/__fake/state" && request.method === "GET") {
      return send(response, 200, {
        tournament: site.tournament.name,
        objects: [...site.objects.values()],
        checkins: Object.fromEntries(site.checkins),
        lastAcceptedAt: site.lastAcceptedAt,
        requests: site.requests.length,
      });
    }
    if (path === "/__fake/control" && request.method === "POST") {
      const { text } = await readBody(request);
      const body = JSON.parse(text || "{}");
      if (typeof body.offline === "boolean") site.offline = body.offline;
      if (Array.isArray(body.forced)) site.forced.push(...body.forced);
      if (Array.isArray(body.commitments)) site.commitments = body.commitments;
      if (typeof body.classesRunning === "boolean") site.classesRunning = body.classesRunning;
      if (body.version === "1.0" || body.version === "1.1") site.version = body.version;
      if (body.tournament && typeof body.tournament === "object") site.tournament = { ...site.tournament, ...body.tournament };
      return send(response, 200, { ok: true });
    }

    if (!path.startsWith(BASE)) {
      response.writeHead(404, { "Content-Type": "text/html" });
      response.end("<p>No such page</p>");
      return 404;
    }
    const auth = request.headers.authorization ?? "";
    if (auth !== `Bearer ${site.code}`) return fail(response, 401, "unauthenticated", "That access code is not valid.");
    if (site.deleted) return fail(response, 404, "not_found", "The tournament was deleted.");
    const forced = site.forced.shift();
    if (forced) {
      if (forced.status === 429) {
        const seconds = forced.retryAfterSeconds ?? 12;
        return fail(response, 429, "rate_limited", "Too many requests. Wait and try again.", { retryAfterSeconds: seconds }, { "Retry-After": String(seconds) });
      }
      return fail(response, forced.status, forced.status >= 500 ? "internal_error" : "invalid_body", "Forced by the test.");
    }
    const sub = path.slice(BASE.length) || "/";
    const reading = request.method === "GET";
    const wait = limited(reading ? "reads" : "writes");
    if (wait > 0) return fail(response, 429, "rate_limited", "Too many requests. Wait and try again.", { retryAfterSeconds: wait }, { "Retry-After": String(wait) });

    if (request.method === "GET" && sub === "/tournament") return withTag(request, response, { tournament: site.tournament, divisions: site.divisions });
    if (request.method === "GET" && sub === "/entrants") return withTag(request, response, entrantsBody());
    if (request.method === "GET" && sub === "/commitments") {
      // A website from before version 1.1 has no such address: a plain
      // "not found" page, not the link's own error.
      if (site.version === "1.0") {
        response.writeHead(404, { "Content-Type": "text/html" });
        response.end("<p>No such page</p>");
        return 404;
      }
      return withTag(request, response, commitmentsBody());
    }
    if (request.method === "GET" && sub === "/objects") {
      const kind = url.searchParams.get("kind");
      const objects = [...site.objects.values()].filter((item) => !kind || item.kind === kind).map((item) => ({ kind: item.kind, id: item.id, seq: item.seq, deleted: item.deleted }));
      return send(response, 200, { objects });
    }
    if (request.method === "PUT" && (sub === "/objects" || sub === "/checkins")) {
      const declared = Number(request.headers["content-length"] ?? 0);
      if (declared > site.limits.body) return fail(response, 413, "body_too_large", "The body is over the size limit.");
      const { text, tooLarge } = await readBody(request);
      if (tooLarge) return fail(response, 413, "body_too_large", "The body is over the size limit.");
      site.received.push(text);
      let body;
      try {
        body = JSON.parse(text);
      } catch {
        return fail(response, 400, "invalid_body", "Not JSON.");
      }
      return sub === "/objects" ? putObjects(body, response) : putCheckins(body, response);
    }
    return fail(response, 404, "no_such_address", "There is nothing at that address.");
  }

  const sockets = new Set();
  const server = http.createServer((request, response) => {
    if (site.offline) {
      request.socket.destroy();
      return;
    }
    const entry = { method: request.method, path: (request.url ?? "").split("?")[0], status: 0 };
    site.requests.push(entry);
    site.received.push(JSON.stringify({ url: request.url, headers: { ...request.headers, authorization: undefined } }));
    handle(request, response)
      .then((status) => {
        entry.status = status ?? response.statusCode;
      })
      .catch(() => {
        entry.status = 500;
        if (!response.headersSent) fail(response, 500, "internal_error", "The fake website failed.");
      });
  });
  server.on("connection", (socket) => {
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
  });

  return {
    site,
    server,
    // Starts listening. Port 0 picks a free one. Returns the scoring address.
    listen(port = 0, host = "127.0.0.1") {
      return new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(port, host, () => {
          const address = server.address();
          resolve(`http://${host === "127.0.0.1" ? "127.0.0.1" : host}:${address.port}${BASE}`);
        });
      });
    },
    close() {
      for (const socket of sockets) socket.destroy();
      return new Promise((resolve) => server.close(() => resolve()));
    },
  };
}

// Run on its own. Marit Solberg (found by name in the made-up tournament)
// teaches a class an hour from now, for an hour and a half, so the class
// times have something to show.
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const port = Number(process.argv[2] ?? FAKE_PORT);
  const version = process.argv[3] === "1.0" ? "1.0" : "1.1";
  const hour = 3_600_000;
  const start = Math.ceil(Date.now() / hour) * hour + hour;
  const fake = createFakeWebsite({
    version,
    tournament: { ...exampleTournament().tournament, startsAt: new Date(start - 4 * hour).toISOString(), endsAt: new Date(start + 6 * hour).toISOString() },
    commitments: [commitment("fake-ent-marit", "instructor", "fake-class-1", "Example longsword basics", new Date(start).toISOString(), new Date(start + 1.5 * hour).toISOString(), { location: "Studio B" })],
    classesRunning: true,
  });
  // FAKE_HOST=0.0.0.0 lets OpenRing running in Docker reach it through
  // host.docker.internal. Only ever on a test machine.
  fake.listen(port, process.env.FAKE_HOST ?? "127.0.0.1").then((address) => {
    console.log(`Fake club website (made up, for tests), version ${version}, at ${address}`);
    console.log(`Access code: ${FAKE_CODE}`);
    console.log("Press Ctrl+C to stop.");
  });
  const stop = () => fake.close().then(() => process.exit(0));
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}
