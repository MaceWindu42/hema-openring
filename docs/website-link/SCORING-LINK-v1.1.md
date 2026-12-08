# Scoring link, version 1

How a tournament scoring app reads a tournament's entries from a club website
and sends live scores and results back.

This document is the whole agreement. It is written for two readers:

- somebody building a **scoring app** that should work with any club website
  that implements this, and
- somebody building a **club website** that should work with any scoring app
  that implements this.

Neither side needs to know anything about the other beyond what is here. This
club site is one implementation of the website side. Its machine-readable
description is served at `/api/scoring/v1/openapi.json`.

This is version 1.1: version 1 plus the additions listed in the changelog
(section 18). Every addition is optional for both sides.

Contents:

1. [What it is for](#1-what-it-is-for)
2. [The direction rule](#2-the-direction-rule)
3. [Versioning](#3-versioning)
4. [Access codes](#4-access-codes)
5. [Conventions](#5-conventions)
6. [Reading the tournament](#6-reading-the-tournament)
7. [Reading the entrants](#7-reading-the-entrants)
   - 7a. [Who is busy: instructors' class times](#7a-who-is-busy-instructors-class-times) (v1.1)
8. [The CSV file](#8-the-csv-file)
9. [Sending objects](#9-sending-objects)
10. [The object kinds](#10-the-object-kinds)
11. [Live and final](#11-live-and-final)
12. [Catching up](#12-catching-up)
13. [Check-in](#13-check-in)
14. [What a website must show](#14-what-a-website-must-show)
15. [A complete example](#15-a-complete-example)
16. [Advice for a scoring app](#16-advice-for-a-scoring-app)
17. [Implementing this on another site](#17-implementing-this-on-another-site)
18. [Changelog](#18-changelog)

## 1. What it is for

A club website takes tournament entries: who is fencing in which division. A
scoring app runs the tournament on the day: pools, brackets, rings, scores,
placings. They are separate programs, usually written by different people.

The link does three things:

- **Before and during the event**, the scoring app reads the tournament, its
  divisions and its entrants from the website, so nobody retypes the entrant
  list.
- **During the event**, the scoring app sends what is happening (rings,
  matches, pool tables, brackets) and the website shows it to the public.
- **At the end**, the scoring app sends placings and marks the results final.

Two things it deliberately does not do:

- **The website computes nothing.** It never works out who advances in a
  bracket, how a pool is ranked, or who placed where. It stores finished
  objects and shows them. The scoring app is the only authority on results.
- **The scoring app does not depend on it.** A scoring app must be fully
  usable with no website at all, from the CSV file in section 8 and its own
  file export. The link is an optional connector.

## 2. The direction rule

**The scoring app always calls the website. The website never calls the
scoring app.**

A sports hall network has no way in from outside: the scoring server sits
behind a phone hotspot or a venue router. So every request in this document
is made by the scoring app, over https, to the website's public address.
There are no webhooks, no callbacks, and nothing the website needs to know
about where the scoring app is.

Everything follows from that. The website cannot ask for a resend, so sends
must be safe to repeat. The website cannot push a new entrant, so the scoring
app polls. The uplink drops, so anything may arrive late, twice, or out of
order, and none of those may do harm.

## 3. Versioning

The version is in the path: `/api/scoring/v1/`. Everything in this document
is version 1, the 1.1 additions included.

Within version 1, both sides promise:

- **Additions only.** New optional fields, new object kinds, new endpoints
  and new CSV columns (at the end) may appear. Nothing is removed or renamed,
  and no field changes meaning.
- **Ignore what you do not know.** A scoring app must ignore response fields
  it does not recognize. A website must keep, and ignore, object fields it
  does not recognize (section 9).
- **An unknown kind is not an error for the batch.** A website that receives
  an object of a kind it does not know rejects that one object with
  `unknown_kind` and stores the rest. A scoring app must carry on when that
  happens: it is talking to an older website.

A change that breaks either promise gets a new path (`/api/scoring/v2/`), and
a website may serve both.

Additions within version 1 are numbered 1.1, 1.2 and so on, and keep the
`/api/scoring/v1/` path. A website says which it has in the `info.version`
of its `openapi.json` (`1.1.0` for this one). A scoring app can also simply
try: an older website answers a new endpoint with something other than `200`
or `304` (usually a plain `404` page, not the JSON error envelope), and
rejects a new kind with `unknown_kind`. Either way the scoring app carries on
without it.

## 4. Access codes

Access is by a code that an administrator makes in the browser, for **one
tournament**.

- On this site: Administration > Tournaments > the tournament > **Scoring app
  link** > Make a code. Making one needs both `class.manage` (running the
  tournament) and `registration.manage` (seeing its entrants). Revoking one
  needs `class.manage`.
- The code is shown **once**. The website stores only a SHA-256 hash of it
  and cannot show it again. A lost code is revoked and replaced.
- The organizer types two things into the scoring app: the **site address**
  (for example `https://club.example`) and the **code**.
- A code can be revoked at any time. Several codes can exist for one
  tournament (one per laptop, say), each with a label, so one can be revoked
  without disturbing the others. This site allows 10 live codes per
  tournament.

The scoring app sends the code as a bearer token on every request:

```
Authorization: Bearer hsl_3q2-7wXk...
```

Rules a website must hold to:

- **One tournament.** A code reaches the tournament it was made for and
  nothing else. No endpoint takes a tournament id: the code *is* the
  tournament. A code can never read or write another tournament, and can
  never read members.
- **One answer for every bad code.** A missing, malformed, unknown or revoked
  code all get the same `401` with the same body. A caller cannot tell which.
- **Long and random.** At least 128 bits of randomness. This site uses 256
  bits, base64url, with the prefix `hsl_`. A scoring app must treat the code
  as an opaque string of up to 200 characters.
- **Compared safely.** The presented code is hashed and looked up by hash,
  never compared as text.
- **https only** in production. The code is a secret in transit.

A scoring app must store the code as it would a password, and must not print
it in logs or put it in an address.

## 5. Conventions

**Base address.** `<site address>/api/scoring/v1`. All paths below are
relative to it.

**Format.** JSON, UTF-8. Requests with a body send
`Content-Type: application/json`.

**Times.** ISO 8601 with an offset, for example `2026-12-05T17:00:00Z` or
`2026-12-05T10:00:00-07:00`. The website answers in UTC. The tournament's
time zone is given as an IANA name (`America/Denver`) for display.

**Ids.** There are two kinds, and they never mix:

- *Website ids* (tournament, division, entrant) are opaque strings made by
  the website, up to 100 characters. They are stable: the same entrant has
  the same id for the life of the tournament.
- *Scoring ids* are made by the scoring app for its own objects: 1 to 100
  characters from `A-Z a-z 0-9 . _ : ~ -`. They only need to be unique per
  kind within one tournament.

**Errors.** A request that fails as a whole answers with a status code and
this body:

```json
{ "error": { "code": "rate_limited", "message": "Too many requests. Wait and try again.", "details": { "retryAfterSeconds": 12 } } }
```

Branch on `code`, show `message` to a person, and treat `details` as
optional.

| Status | Code | Meaning | What to do |
| --- | --- | --- | --- |
| 400 | `invalid_body` | Not JSON, or not the expected outer shape | Fix the request. Do not retry as is. |
| 401 | `unauthenticated` | No code, or a wrong or revoked one | Stop and tell the organizer. Do not retry in a loop. |
| 404 | `not_found` | The tournament was deleted | Stop and tell the organizer. |
| 413 | `body_too_large` | The body is over the size limit | Send fewer objects per request. |
| 413 | `batch_too_large` | Too many items in one request | Send fewer objects per request. |
| 429 | `rate_limited` | Too many requests | Wait `details.retryAfterSeconds` (also in the `Retry-After` header), then carry on. |
| 500 | `internal_error` | The website failed | Retry later with backoff. Sends are safe to repeat. |

Errors about a single object inside a batch are not in this table: they come
back per object, with status 200 (section 9).

**Limits on this site.** Another website may choose other numbers, and must
document them.

| Limit | Value |
| --- | --- |
| Request body | 1,000,000 bytes |
| Objects in one `PUT /objects` | 200 |
| One object's `data`, as JSON | 32,000 bytes |
| Objects kept per tournament, tombstones included | 20,000 |
| Check-in marks in one `PUT /checkins` | 500 |
| Reads per code | 120 a minute |
| Writes per code | 120 a minute |
| Requests per address, any code | 600 a minute |
| Wrong codes per address | 30 in 15 minutes, then `429` |
| Highest sequence number | 2,147,483,647 |

Reads and writes are counted separately, so a burst of sends cannot use up
the polls.

## 6. Reading the tournament

```
GET /tournament
```

```json
{
  "tournament": {
    "id": "cmg1tq0x0000a",
    "name": "Autumn Open 2026",
    "startsAt": "2026-12-05T16:00:00.000Z",
    "endsAt": "2026-12-06T01:00:00.000Z",
    "venue": "Riverside Sports Hall, 1 Mill Lane",
    "timeZone": "America/Denver",
    "clubName": "Riverside Historical Fencing",
    "logoUrl": "https://club.example/branding/logo?v=mf3k2a",
    "cancelled": false
  },
  "divisions": [
    { "id": "cmg1tq0x1000b", "name": "Open Longsword", "weapon": "Longsword", "tierLabel": "Tier A", "cap": 32 },
    { "id": "cmg1tq0x2000c", "name": "Rapier", "weapon": null, "tierLabel": null, "cap": null }
  ]
}
```

| Field | Notes |
| --- | --- |
| `tournament.venue` | Free text, or `null`. |
| `tournament.logoUrl` | An absolute address that can be fetched with no code, or `null` when the club has no logo. |
| `tournament.cancelled` | `true` when the organizers called the tournament off. Everybody has been withdrawn. |
| `divisions[].weapon` | The weapon's name as the club calls it, or `null`. |
| `divisions[].tierLabel` | Free text such as "Tier A", or `null`. A tier is only a label on a division: the website's divisions are the events. |
| `divisions[].cap` | The most entrants allowed, or `null` for no limit. |

Divisions come in the order the organizers put them in. **The website's
divisions decide which events exist.** Pools, brackets and rule sets are
chosen in the scoring app.

### Asking only when something changed

The read endpoints (`/tournament`, `/entrants`, and from v1.1
`/commitments`) answer with an `ETag` header. Send it back in
`If-None-Match` and the answer is `304 Not Modified` with no body when
nothing has changed:

```
GET /entrants
If-None-Match: "pZ0l3vKq8mB2xQw1Yt5uRa9cDeF"

HTTP/1.1 304 Not Modified
ETag: "pZ0l3vKq8mB2xQw1Yt5uRa9cDeF"
```

That is the cheap "has anything changed" check: a scoring server can poll
once a minute over a weak connection for a few hundred bytes a time. The tag
is opaque. Each read endpoint has its own tag.

## 7. Reading the entrants

```
GET /entrants
```

```json
{
  "divisions": [
    {
      "divisionId": "cmg1tq0x1000b",
      "entrants": [
        {
          "entrantId": "cmg2a9k3d000f",
          "displayName": "Ada Lindqvist",
          "club": "Riverside Historical Fencing",
          "status": "confirmed",
          "checkedIn": false,
          "hemaRatingsId": "4821",
          "ratingsConsent": "granted",
          "noPhotos": false
        }
      ]
    },
    { "divisionId": "cmg1tq0x2000c", "entrants": [] }
  ]
}
```

Every division is listed, including one with no entrants. An entrant object
has **exactly** these eight fields:

| Field | Type | Notes |
| --- | --- | --- |
| `entrantId` | string | Stable for the tournament. Somebody in three divisions appears three times with the **same** `entrantId`: it identifies the person in this tournament, not the entry. |
| `displayName` | string | Their full name, always, whatever `ratingsConsent` says. The scoring app needs it to run the event. |
| `club` | string | As they typed it. Entrants come from many clubs. |
| `status` | string | `confirmed`, `awaiting_payment` or `withdrawn`. See below. |
| `checkedIn` | boolean | Marked present at the desk (section 13). |
| `hemaRatingsId` | string or null | The number from their HEMA Ratings fighter page, if they gave one. |
| `ratingsConsent` | string | `granted`, `anonymous` or `not_asked`. See below. |
| `noPhotos` | boolean | They asked not to appear in published photos of the event. |

**Nothing else about a person is ever sent**: no email address, phone number,
emergency contact, date of birth, medical note, account id or payment detail.
A website implementing this must not add any of those, in any version.

### Entry status

| `status` | Meaning | What a scoring app should do |
| --- | --- | --- |
| `confirmed` | They are in the division: paid, or it is free. | Seed them. |
| `awaiting_payment` | A place is held while they pay by card. Within minutes it becomes `confirmed`, or the hold lapses unpaid and they leave the list (or go back to `withdrawn`, if they had been confirmed before). | Show them, do not seed them yet. |
| `withdrawn` | They were confirmed and then withdrew, or were withdrawn by an organizer. | Remove them if already imported. |

On this site those are the `TournamentEntryStatus` values `ENTERED`,
`PENDING_PAYMENT` and `WITHDRAWN`. A place that was held and never paid for
was never an entry and is not listed at all. Withdrawn entrants stay in the
list so that a scoring app that imported them earlier learns they have gone.

### Consent for HEMA Ratings

`ratingsConsent` says where an entrant stands on their results being
submitted to HEMA Ratings under their name. It has three values, so that the
link works for any club's website, whatever that club offers its entrants:

| `ratingsConsent` | Meaning |
| --- | --- |
| `granted` | Their results may be submitted to HEMA Ratings under their name. |
| `anonymous` | Their results must not be submitted under their name. Anonymise them in anything sent to HEMA Ratings. |
| `not_asked` | There is no answer on record: they entered before the website asked. **Treat as `anonymous`** until it changes. |

A scoring app must handle all three. A website sends only the ones it can
produce: **a website that offers its entrants no anonymity simply never sends
`anonymous`.**

This flag means exactly that and no more. It is about what the scoring app
submits to HEMA Ratings. It does not ask the scoring app to hide the person
from pools, brackets or the hall's screens.

**On this site** there is no anonymity choice (the club owner's decision,
2026-11-19). The entry form carries a notice that every entrant has to tick
before entering: "Results from this tournament are published on this site
under my name and may be submitted to HEMA Ratings." So this site sends:

- `granted` for everybody who entered after the notice was added, and for
  anybody an organizer has since recorded as having been told, and
- `not_asked` for somebody who entered before the notice was added and has
  not been recorded yet, and
- **never `anonymous`**. Nothing on this site can store that answer.

In the database that is `TournamentEntrant.ratingsConsent`: `true` is sent as
`granted`, `null` as `not_asked`, and `false` (which this site never writes)
would be sent as `anonymous`.

`noPhotos` is separate and is a real choice: an optional tick on the entry
form, "Please do not publish photos of me from this event". It is for whoever
handles photos of the event. A scoring app that shows entrant photos, or
prints lists for photographers, should carry it. It has nothing to do with
results.

An entrant can change their photo request while entries are open, and an
organizer can change it, or record the notice for somebody, at any time. So a
scoring app should take the latest values from its poll rather than freezing
them at import.

## 7a. Who is busy: instructors' class times

Added in v1.1. Optional for both sides.

The people who teach a club's classes often fence in its tournaments too,
and a club may run classes during a tournament (in a second hall), or just
before or after it. This endpoint tells the scoring app when its entrants
are busy teaching, assisting or volunteering at a class, so that it can keep
their matches out of those times, and warn the desk when a late-running day
pushes one of their matches into a class.

```
GET /commitments
```

```json
{
  "classesRunning": true,
  "window": { "from": "2026-12-05T13:00:00.000Z", "to": "2026-12-06T04:00:00.000Z" },
  "commitments": [
    {
      "entrantId": "cmg2a9k3d000f",
      "role": "instructor",
      "sessionId": "cmg3b1x7q0001",
      "title": "Longsword Fundamentals",
      "startsAt": "2026-12-05T18:00:00.000Z",
      "endsAt": "2026-12-05T19:30:00.000Z",
      "location": "Studio B",
      "status": "scheduled"
    },
    {
      "entrantId": "cmg2a9k3e000g",
      "role": "volunteer",
      "sessionId": "cmg3b1x7q0002",
      "title": "Kids' Saber",
      "startsAt": "2026-12-05T22:00:00.000Z",
      "endsAt": "2026-12-05T23:00:00.000Z",
      "location": null,
      "status": "scheduled"
    }
  ]
}
```

Same access code, same read limit, and the same `ETag` and `If-None-Match`
behavior as the other reads (section 6). A tournament that was deleted gets
`404 not_found`.

| Field | Type | Notes |
| --- | --- | --- |
| `classesRunning` | boolean | `false` when the website takes its classes off the calendar for the tournament's hours. `true` when classes carry on during the tournament (a second hall, say). See below. |
| `window.from`, `window.to` | time | The stretch of time the list covers: the tournament's start minus 3 hours to its end plus 3 hours, on this site. |
| `commitments` | list | Soonest first. Empty when nobody entered has anything to staff. |
| `commitments[].entrantId` | string | The same id `GET /entrants` uses. |
| `commitments[].role` | string | `instructor`, `assistant` or `volunteer`. |
| `commitments[].sessionId` | string | A website id for this one class meeting. Stable while the class exists. |
| `commitments[].title` | string | The class's name. |
| `commitments[].startsAt`, `commitments[].endsAt` | time | When the class runs, as it stands now. A class that was moved is listed at its new time. |
| `commitments[].location` | string or null | The room or place as the club wrote it, or `null`. |
| `commitments[].status` | string | `scheduled`, or `completed` once the club has marked the class done. |

A commitment has **exactly** these eight fields. The same person teaching
two classes is two commitments, and somebody on one class in two roles is two
commitments.

### What is included, and what is not

Included: every class meeting that **overlaps the window** and is **not
canceled**, in which a person **entered in this tournament** is on the
class's staff list. An entrant is anybody listed by `GET /entrants` whose
status is anything but `withdrawn`. Classes count wherever the club runs
them: a website has one club, and somebody teaching across town is still
busy.

Never included:

- **Canceled classes.** That includes every class the tournament itself took
  off the calendar: it is canceled.
- **Anybody who is not an entrant of this tournament.** Other instructors,
  other members and withdrawn entrants never appear.
- **Who is booked on the class.** No attendee list, no numbers, nothing about
  the people taking the class.
- **Contact details**, or anything else about a person beyond the
  `entrantId` already known from `GET /entrants`. Section 7's rule holds here
  too: no email, phone number or account id, in any version.

### What `classesRunning` means

A club running a tournament in its own hall usually takes its classes off
the calendar for the tournament's hours. Then `classesRunning` is `false`,
and nothing during the tournament's own hours is listed. The margin either
side still is: a class that ends half an hour before the first pool, or
starts soon after the finals, is listed, because the people teaching it
still need to get there.

When the organizers leave classes running during the tournament (a second
hall, or a class that cannot move), `classesRunning` is `true` and those
classes are listed like any other. This is when the list matters most.

`classesRunning` describes the website's calendar. It is not a reason to
skip reading the list: read the commitments either way.

On this site, publishing a tournament takes overlapping classes off the
calendar unless the organizer ticked "Leave classes running during this
tournament". A draft takes nothing off, so a draft reports `true`.

### The margin

The window reaches 3 hours either side of the tournament. That is enough
for a class just before the first pool or just after the last final to be
seen, and keeps the list to the day. Another website may choose a different
margin and must say what it is: the `window` in the answer always says what
was covered.

### When it changes

The `ETag` changes when a commitment changes: a class is added, moved or
canceled, or its staff list changes, or somebody with a class to staff
enters or withdraws. It
does not change when somebody books the class, or for anything about people
who are not entrants. So a scoring server can poll `/commitments` with
`If-None-Match` as cheaply as `/entrants`.

### Advice for a scoring app

- **Treat each commitment as a block** in which that entrant must not be
  scheduled. Add a changeover gap of your own choosing before and after
  (time to change, cool down and get to the room). The website does not
  add one.
- **Use your own idea of how long a match takes.** The website does not know
  how long a match is (section 10).
- **Recheck when the `ETag` changes.** A class can be moved, or an
  instructor swapped, on the morning of the tournament.
- **When the day runs late, flag any upcoming match** whose entrant would
  now overlap a commitment, so that the desk can reorder the matches or ask
  the club to move the class. Do not move anything without the desk.
- **Show people added at the desk as free.** They are not website entrants
  and have no commitments here.
- **Carry on without it.** An older website, or one with no classes, gives
  you nothing to avoid, and the tournament runs as before.

On this site the organizers' tournament screen has a **Scheduling
conflicts** card that makes the same comparison from the matches the scoring
app sent, as a backup warning. It only warns: the scoring app schedules, and
the club moves a class on its own Schedule screen.

### A website without classes

A website that has no classes, or keeps no staff lists, implements this by
answering every code with an empty list:

```json
{ "classesRunning": false, "window": { "from": "2026-12-05T13:00:00.000Z", "to": "2026-12-06T04:00:00.000Z" }, "commitments": [] }
```

with an `ETag` like the other reads. A website may also leave the endpoint
out altogether: a scoring app must cope with either.

## 8. The CSV file

The same data as one file, for a hall with no connection at all, and for a
club with no website. **A scoring app must accept this file as its
no-website path**: importing it must give the same tournament, divisions and
entrants as reading the API.

On this site an organizer downloads it from the tournament's Scoring app
link card (**Scoring app CSV**), which needs `registration.manage`.

Format:

- UTF-8, starting with a byte order mark. An importer must accept the file
  with or without the mark.
- Lines end in CRLF. An importer must accept LF as well.
- Every cell is quoted with `"`, and a `"` inside a cell is doubled.
- The first line is the header below. **The column order is fixed.** New
  columns may only ever be added at the end, so an importer should read
  columns by header name and ignore ones it does not know.
- One row per entry, so somebody in three divisions is three rows.
- A division nobody has entered is one row with the eight entrant columns
  empty. A tournament with no divisions is one row with only the tournament
  columns filled. That way the file always says everything the API does.
- Empty cell means `null`. Booleans are `true` and `false`.
- **Formula guard.** A cell whose text starts with `=`, `+`, `-`, `@`, a tab
  or a carriage return has one apostrophe `'` put in front, so that a
  spreadsheet does not run a stranger's club name as a formula. An importer
  must remove one leading apostrophe when the next character is one of those.

| # | Column | Same as |
| --- | --- | --- |
| 1 | `tournament_id` | `tournament.id` |
| 2 | `tournament_name` | `tournament.name` |
| 3 | `starts_at` | `tournament.startsAt` |
| 4 | `ends_at` | `tournament.endsAt` |
| 5 | `venue` | `tournament.venue` |
| 6 | `time_zone` | `tournament.timeZone` |
| 7 | `club_name` | `tournament.clubName` |
| 8 | `logo_url` | `tournament.logoUrl` |
| 9 | `cancelled` | `tournament.cancelled` |
| 10 | `division_id` | `divisions[].id` |
| 11 | `division_name` | `divisions[].name` |
| 12 | `weapon` | `divisions[].weapon` |
| 13 | `tier_label` | `divisions[].tierLabel` |
| 14 | `division_cap` | `divisions[].cap` |
| 15 | `entrant_id` | `entrantId` |
| 16 | `display_name` | `displayName` |
| 17 | `club` | `club` |
| 18 | `status` | `status` |
| 19 | `checked_in` | `checkedIn` |
| 20 | `hema_ratings_id` | `hemaRatingsId` |
| 21 | `ratings_consent` | `ratingsConsent` |
| 22 | `no_photos` | `noPhotos` |

```
"tournament_id","tournament_name","starts_at","ends_at","venue","time_zone","club_name","logo_url","cancelled","division_id","division_name","weapon","tier_label","division_cap","entrant_id","display_name","club","status","checked_in","hema_ratings_id","ratings_consent","no_photos"
"cmg1tq0x0000a","Autumn Open 2026","2026-12-05T16:00:00.000Z","2026-12-06T01:00:00.000Z","Riverside Sports Hall, 1 Mill Lane","America/Denver","Riverside Historical Fencing","https://club.example/branding/logo?v=mf3k2a","false","cmg1tq0x1000b","Open Longsword","Longsword","Tier A","32","cmg2a9k3d000f","Ada Lindqvist","Riverside Historical Fencing","confirmed","false","4821","granted","false"
"cmg1tq0x0000a","Autumn Open 2026","2026-12-05T16:00:00.000Z","2026-12-06T01:00:00.000Z","Riverside Sports Hall, 1 Mill Lane","America/Denver","Riverside Historical Fencing","https://club.example/branding/logo?v=mf3k2a","false","cmg1tq0x2000c","Rapier","","","","","","","","","","",""
```

A club with no website can write this file by hand or from a spreadsheet.
The ids then only need to be unique within the file.

## 9. Sending objects

```
PUT /objects
```

The scoring app sends **whole objects**. Each object is something the scoring
app owns: a ring, a match, a pool table, a bracket, a placing. The website
keeps the newest copy of each and shows it.

```json
{
  "objects": [
    {
      "kind": "match",
      "id": "sf-1",
      "seq": 4,
      "divisionId": "cmg1tq0x1000b",
      "data": {
        "label": "Semi-final 1",
        "a": { "entrantId": "cmg2a9k3d000f", "score": 7 },
        "b": { "deskId": "desk-1", "score": 3 },
        "status": "complete",
        "winner": "a"
      }
    }
  ]
}
```

| Field | Required | Notes |
| --- | --- | --- |
| `kind` | yes | One of the kinds in section 10. |
| `id` | yes | The scoring app's own id for this object. Unique per kind within the tournament. |
| `seq` | yes | The sequence number. An integer from 0 to 2,147,483,647. See below. |
| `divisionId` | by kind | A **website** division id from `GET /tournament`. Required for `pool`, `bracket`, `placing`, `division_state` and `division_schedule`. Optional for `match`. Not allowed for `ring`, `desk_entrant` and `tournament_state`. |
| `deleted` | no | `true` takes the object back (see Tombstones). `data` is then ignored. |
| `data` | yes, unless `deleted` | The object, in the shape for its kind. |

An object is identified by `kind` + `id` within the code's tournament. The
tournament is never in the body.

### The sequence number rule

Every object carries a `seq` that the scoring app owns and raises each time
that object changes. The whole rule is one sentence:

> **The website replaces a stored object only when the incoming `seq` is
> HIGHER than the stored one. Equal or lower is acknowledged and ignored.**

- `seq` is **per object**. Two different objects' numbers are never compared.
  A scoring app may use one counter for everything or one per object.
- It only has to rise. It does not have to rise by one, and gaps are fine.
- It is an integer that must fit in 32 bits. A counter is ideal. Unix time in
  **seconds** works (until 2038) if an object never changes twice in one
  second. Unix time in milliseconds does **not** fit.
- An object's `seq` must survive a restart of the scoring app. If the scoring
  app is restored from a backup and its numbers go backwards, its sends are
  ignored as stale until they pass the stored ones: use `GET /objects`
  (section 12) to see the stored numbers and start above them.

What that buys:

- **Resend freely.** Sending the same batch twice changes nothing.
- **Late is harmless.** An old copy that arrives after a newer one is
  dropped.
- **Order does not matter.** Batches can arrive in any order, or at the same
  time, and the highest `seq` of each object is what is left. A website must
  make the comparison and the write one atomic step (this site does it in a
  single SQL statement), so that two requests racing each other cannot leave
  the lower one in place.

There is no merging. The website never combines two copies of an object:
whichever copy has the highest `seq` is the object, whole.

### The answer

Status `200`, with one result per object, **in the order sent**:

```json
{
  "results": [
    { "kind": "match", "id": "sf-1", "seq": 4, "result": "accepted" },
    { "kind": "ring", "id": "ring-1", "seq": 11, "result": "stale" },
    { "kind": "pool", "id": "pool-b", "seq": 2, "result": "rejected", "reason": "unknown_division", "message": "That divisionId is not a division of this tournament." },
    { "kind": "match", "id": "m-88", "seq": 1, "result": "accepted", "warnings": ["unknown_entrant:cmzzzzzzzzzzz"] }
  ],
  "accepted": 2,
  "stale": 1,
  "rejected": 1,
  "receivedAt": "2026-12-05T18:36:20.114Z"
}
```

| `result` | Meaning | What to do |
| --- | --- | --- |
| `accepted` | Stored. It is now what the website shows. | Mark it sent. |
| `stale` | The website already holds this `seq` or a higher one. Nothing changed. | Mark it sent. This is the normal answer to a resend. |
| `rejected` | Not stored. `reason` says why and `message` explains. | Fix it or drop it. Do not resend unchanged. |

**One bad object never fails the batch.** Each is judged on its own, and the
good ones in the same request are stored.

| `reason` | Meaning |
| --- | --- |
| `invalid_item` | The object's own envelope is wrong: a bad `id`, a `seq` that is not a whole number in range, or not an object at all. |
| `unknown_kind` | This website does not know the kind. It may be older than the scoring app. |
| `invalid_data` | `data` does not fit the shape for its kind. `message` names the fields. |
| `invalid_id` | A state object with the wrong id (section 11). |
| `item_too_large` | `data` is over the size limit. |
| `division_required` | The kind needs a `divisionId`. |
| `division_not_allowed` | The kind does not take a `divisionId`. |
| `unknown_division` | The `divisionId` is not a division of this tournament. A division of another tournament gets exactly this answer too. |
| `object_limit` | The tournament already holds the most objects allowed. Existing objects can still be updated. |
| `server_error` | The website could not store this one. Send it again. |

`warnings` list things that were stored anyway but will not display as
intended. `unknown_entrant:<id>` means an `entrantId` that is not an entrant
of this tournament: the object is kept (a result is never thrown away over
it) and that side shows as "Unknown entrant".

### Strict where it shows, tolerant where it does not

The shapes in section 10 are strict about every field the website displays:
a wrong type, a missing required field or an over-long string rejects the
object.

Everything else is tolerated. **A website must keep fields it does not
understand, and ignore them on screen.** A scoring app may therefore add its
own fields to any `data` (a rule set, judges, an exchange log, colors) and
they are stored with the object. They are not shown. The only reserved name
is `__deleted` at the top of `data`.

### Tombstones

To take back an object made by mistake, send it again with a higher `seq` and
`"deleted": true`:

```json
{ "objects": [{ "kind": "match", "id": "m-41", "seq": 9, "deleted": true }] }
```

The website keeps a marker in the object's place, with its `seq`, so that an
older copy arriving late does not bring the object back. The object
disappears from every page. Sending it again later with a still higher `seq`
and real `data` brings it back. Tombstones count towards the object limit.

There is no `DELETE` method: a deletion that can be resent and can arrive out
of order needs a sequence number, and this gives it one.

## 10. The object kinds

Version 1 has eight, and version 1.1 adds a ninth, `division_schedule`. For
each: whether it takes a `divisionId`, then its
`data`. "Text(80)" means a string of 1 to 80 characters after trimming.
Fields not marked required may be left out or `null`.

### Pointing at a person

Wherever an object names a person, it does so with an **entrant reference**:

```json
{ "entrantId": "cmg2a9k3d000f" }
```

a website entrant, by the `entrantId` from `GET /entrants`, or

```json
{ "deskId": "desk-1" }
```

somebody added at the desk on the day, by the `id` of a `desk_entrant`
object, or, where nobody is in the place yet,

```json
{ "label": "Winner of semi-final 1" }
```

Never both `entrantId` and `deskId`. `label` (up to 80 characters) is shown
when there is no person, and when an id does not resolve. The website fills
in the name and club itself: the scoring app never sends a website entrant's
name back.

### `ring`

A ring, mat or piste, and what is on it. No `divisionId`.

| Field | Type | Notes |
| --- | --- | --- |
| `name` | Text(80), required | "Ring 1". |
| `currentMatchId` | scoring id | The `match` on the ring now, or `null` when it is empty. |
| `nextMatchIds` | list of up to 10 scoring ids | Who is up next, in order. The website shows the first three. |
| `note` | text up to 200 | "Lunch until 1:00". |
| `sortOrder` | integer | Rings are shown lowest first, then by name. |

### `match`

One bout. `divisionId` optional: a match with none is shown on the rings and
under "Other matches".

| Field | Type | Notes |
| --- | --- | --- |
| `a`, `b` | side, both required | The two sides. **`a` is the red corner and `b` the blue corner**, always. A side is an entrant reference plus an optional `score` (a number from -9999 to 9999, decimals allowed). |
| `status` | `scheduled`, `live` or `complete`, required | |
| `winner` | `a`, `b`, `draw` or `null` | **The scoring app says who won.** The website never compares the scores. |
| `label` | text up to 80 | "Pool A, bout 3", "Semi-final 1". |
| `round` | text up to 80 | "Quarter-finals". |
| `poolId` | scoring id | The `pool` it belongs to. |
| `ringId` | scoring id | The `ring` it is on or will be on. |
| `scheduledAt`, `startedAt`, `finishedAt` | time | `scheduledAt` is a time the organizers fixed. |
| `estimatedAt` | time | v1.1. About when a match that has not started may start: a guess that moves with the pace of the day. Left out, or `null`, for a match that is on, finished, or next on its ring. See below. |
| `note` | text up to 200 | "Won by forfeit". |
| `stats` | list of up to 12 | Extra figures shown under the score. Each is `{ "label": Text(40), "a": ..., "b": ..., "value": ... }`, where `a` and `b` are per side and `value` is for the whole match (a count of doubles). Each figure is a number or a string up to 20 characters. |

```json
{
  "kind": "match", "id": "pool-a-1", "seq": 3, "divisionId": "cmg1tq0x1000b",
  "data": {
    "label": "Pool A, bout 1", "poolId": "pool-a", "ringId": "ring-1",
    "a": { "entrantId": "cmg2a9k3d000f", "score": 5 },
    "b": { "entrantId": "cmg2a9k3e000g", "score": 3 },
    "status": "complete", "winner": "a",
    "scheduledAt": "2026-12-05T17:00:00Z", "finishedAt": "2026-12-05T17:04:10Z",
    "stats": [{ "label": "Doubles", "value": 1 }]
  }
}
```

**Corners.** `a` is the red corner and `b` the blue corner, in every match
from every scoring app. There is no field for it: the side's name is the
corner. A website that colors the two sides uses red for `a` and blue for
`b`.

**`estimatedAt` (v1.1).** Not `scheduledAt`: `scheduledAt` is a time the
organizers fixed, and `estimatedAt` is the scoring app's guess, which moves
as the day runs early or late. A website shows it as "about 11:40", as sent,
always with a note that times can change, and stops showing it once the
match is `live`. A scoring app should send a new `estimatedAt` only when it
moves by five minutes or more, so the link is not filled with small changes.

**A match has no length.** Nothing in a `match` says how long it will take.
A website that needs an idea (to warn about a clash, say) uses the
division's `minutesPerMatch` from its `division_schedule` for that day, or a
default of its own.

### `pool`

One pool's table, **already ranked by the scoring app**. `divisionId`
required.

| Field | Type | Notes |
| --- | --- | --- |
| `name` | Text(80), required | "Pool A". |
| `columns` | list of up to 12, required | Each `{ "key": ..., "label": Text(30) }`. `key` is 1 to 30 letters, digits or `_`. The scoring app chooses the columns. |
| `rows` | list of up to 100, required | Each `{ "entrant": reference, "rank": ..., "values": { key: figure } }`. `entrant` must be a real person (`entrantId` or `deskId`). |
| `matchIds` | list of up to 500 scoring ids | The pool's matches. Not displayed in version 1. |
| `sortOrder` | integer | Pools are shown lowest first, then by name. |

The website shows the rows **in the order sent** and the columns in the order
sent. It does not sort, rank or total anything. `rank` and each value are a
number or a string of up to 20 characters, shown as sent. A value whose key
is not in `columns` is kept and not shown. Suggested column keys, for
scoring apps that want to look alike: `wins`, `losses`, `draws`, `pointsFor`,
`pointsAgainst`, `difference`, `doubles`.

### `bracket`

An elimination bracket as a list of rounds. `divisionId` required.

| Field | Type | Notes |
| --- | --- | --- |
| `rounds` | list of 1 to 12, required | Each `{ "label": Text(60), "matchIds": [up to 64 scoring ids] }`. |
| `name` | text up to 80 | "Elimination", "Bronze match". |
| `sortOrder` | integer | |

The website draws each round as a column, holding the listed `match` objects
in the listed order. **It never works out who advances.** A fencer appears in
the next round when the scoring app sends that round's match with them in
it. Until then the scoring app can send the match with `label` placeholders
("Winner of semi-final 1"), or leave the id pointing at a match it has not
sent yet, which is drawn as an empty slot. A third-place match is one more
round, or a second bracket.

### `placing`

One final place in a division. `divisionId` required. One object per
person.

| Field | Type | Notes |
| --- | --- | --- |
| `place` | integer 1 to 9999, required | Used to order the list. |
| `entrant` | reference, required | A real person (`entrantId` or `deskId`). |
| `placeLabel` | text up to 12 | Shown in place of the number when given: `"3="` for a shared third. |
| `note` | text up to 120 | |

### `desk_entrant`

Somebody added at the desk on the day, who has no website entry. No
`divisionId`.

| Field | Type | Notes |
| --- | --- | --- |
| `name` | Text(120), required | As it should be shown. |
| `club` | text up to 120 | |

A website shows a desk entrant by this name wherever a `deskId` points at
them, and **never** turns them into an account, a member or a website
entrant. Name and club are the only personal data the scoring app sends to
the website. The website shows whatever name is sent, so send the name they
should be shown under.

### `division_state` and `tournament_state`

Whether a division, or the whole tournament, is live or final. See section
11.

| Field | Type | Notes |
| --- | --- | --- |
| `status` | `live` or `final`, required | |
| `at` | time, required | When it became so. |

### `division_schedule`

Added in v1.1. When and where a division is planned to be fought.
`divisionId` required. **One object for each day the division is fought
on**: a division with its pools on Saturday and its bracket on Sunday sends
two.

| Field | Type | Notes |
| --- | --- | --- |
| `date` | date, required | The calendar date in the tournament's time zone, `"2026-12-05"`. |
| `dayName` | text up to 40 | The organizers' name for the day: `"Saturday"`, `"Day 2"`. |
| `plannedStart` | time, required | When the division, or this day's part of it, is planned to start. |
| `estimatedFinish` | time | About when it is expected to end, or `null` when the scoring app cannot tell. |
| `parts` | list of up to 4 | What is fought that day, in order. Each `{ "kind": ..., "estimatedStart": time, "estimatedFinish": time }`, where `kind` is required and is `pools`, `roundRobin`, `bracket` or `finalPool`, and either time may be `null`. |
| `ringIds` | list of up to 20 scoring ids | The `ring` objects it uses. A website that has not been sent those rings shows `ringNames` instead. |
| `ringNames` | list of up to 20 Text(80) | `"Ring 1"`, `"Ring 2"`. |
| `tentative` | boolean, required | `true` while the times come from an estimate made before the draw. `false` once they come from the real draw and the pace on the day. |
| `note` | text up to 200 | Shown as it is: `"Times are a guess and may change."` |
| `sortOrder` | integer | Shown lowest first, then by `plannedStart`. |
| `minutesPerMatch` | integer 1 to 240 | The division's planned minutes per match: how long a match is planned to take on a ring. Lets a website estimate how long a match lasts, since a `match` has no length. Added by the website side to the proposal. |

Its `id` is a scoring id chosen by the scoring app, such as
`schedule-longsword-2026-12-05`. A day that no longer has any of the
division is taken back with a tombstone, like any other object (section 9).
As always, a higher `seq` replaces the whole object, so the newest estimate
is the only one kept.

**What a website shows.** Under the tournament, a timetable grouped by
`date`: each division's planned start, its rings and, when given, "about"
its estimated finish. It must say the times are a guess whenever
`tentative` is `true`, and should show `note` when one is sent. It never
works a time out itself.

```json
{
  "objects": [
    {
      "kind": "division_schedule", "id": "schedule-longsword-2026-12-05", "seq": 41, "divisionId": "cmg1tq0x1000b",
      "data": {
        "date": "2026-12-05", "dayName": "Saturday",
        "plannedStart": "2026-12-05T09:30:00-07:00", "estimatedFinish": "2026-12-05T13:00:00-07:00",
        "parts": [
          { "kind": "pools", "estimatedStart": "2026-12-05T09:30:00-07:00", "estimatedFinish": "2026-12-05T11:45:00-07:00" },
          { "kind": "bracket", "estimatedStart": "2026-12-05T11:55:00-07:00", "estimatedFinish": "2026-12-05T13:00:00-07:00" }
        ],
        "ringIds": ["ring-1", "ring-2"], "ringNames": ["Ring 1", "Ring 2"],
        "tentative": true, "note": "Times are a guess and may change.", "sortOrder": 1,
        "minutesPerMatch": 8
      }
    },
    {
      "kind": "match", "id": "pool-a-7", "seq": 43, "divisionId": "cmg1tq0x1000b",
      "data": {
        "label": "Pool A, bout 7", "poolId": "pool-a", "ringId": "ring-1",
        "a": { "entrantId": "cmg2a9k3d000f" }, "b": { "entrantId": "cmg2a9k3e000g" },
        "status": "scheduled", "estimatedAt": "2026-12-05T10:40:00-07:00"
      }
    }
  ]
}
```

A version 1 website answers the `division_schedule` with `unknown_kind` and
stores the match, keeping `estimatedAt` without showing it (section 9).
Nothing breaks. A scoring app that gets `unknown_kind` for this kind should
note it once and stop sending it to that website until its version changes
(section 3).

Why it is shaped this way (answers to the questions HEMA OpenRing's
builders asked when they proposed it):

- **No `tournament_day` kind for the hall's hours.** When the hall opens and
  closes is the website's own information, entered by the club. The scoring
  app sends only what it plans.
- **20 rings is enough** for `ringIds` and `ringNames`.
- **One object per division per day**, not one big `tournament_schedule`.
  Each stays far below the 32,000 byte limit however large the event, a
  change to one division resends only that division, and it follows the
  same sequence and tombstone rules as everything else.

## 11. Live and final

There is no separate "finalise" endpoint. Final is a state object, sent
through `PUT /objects` like everything else, so it obeys the same sequence
rule and can be resent and undone the same way.

**These two kinds have fixed ids**, because each is one object and two of
them disagreeing would force the website to choose:

- `tournament_state`: the `id` must be `"tournament"`. No `divisionId`.
- `division_state`: the `id` must equal its `divisionId`.

Anything else is rejected with `invalid_id`.

```json
{
  "objects": [
    { "kind": "division_state", "id": "cmg1tq0x1000b", "seq": 2, "divisionId": "cmg1tq0x1000b", "data": { "status": "final", "at": "2026-12-05T19:15:00Z" } },
    { "kind": "tournament_state", "id": "tournament", "seq": 2, "data": { "status": "final", "at": "2026-12-05T19:20:00Z" } }
  ]
}
```

- A `division_state` of `final` makes the website show that division as
  **Final**.
- A `tournament_state` of `final` makes the website show the whole tournament
  as **Final** and stop refreshing live scores. On this site it sets
  `Tournament.resultsFinalAt` to `at`.
- **Final can be undone.** Organizers make mistakes. Send the same state
  object with a higher `seq` and `"status": "live"` (or a tombstone) and the
  mark is cleared. Results stay editable either way: marking final does not
  lock anything on the website, it only says so on the page.
- Marking the tournament final does not mark its divisions final, or the
  other way round. The website shows what was sent for each.

## 12. Catching up

```
GET /objects
GET /objects?kind=match
```

```json
{
  "objects": [
    { "kind": "match", "id": "sf-1", "seq": 4, "deleted": false },
    { "kind": "ring", "id": "ring-1", "seq": 12, "deleted": false }
  ]
}
```

The kind, id and stored `seq` of everything the website holds for this
tournament, without the objects themselves. For a scoring app that has been
offline, or was restored from a backup, to work out what it still has to
send and where its sequence numbers need to start. It is a read: it counts
against the read limit.

The website never sends object `data` back. The scoring app is the source of
truth and already has it.

## 13. Check-in

Optional. A scoring app that checks people in at the desk can tell the
website, so its entrant list agrees with the hall.

```
PUT /checkins
```

```json
{
  "checkins": [
    { "entrantId": "cmg2a9k3d000f", "checkedIn": true, "at": "2026-12-05T15:42:00Z" },
    { "entrantId": "cmg2a9k3e000g", "checkedIn": false }
  ]
}
```

```json
{
  "results": [
    { "entrantId": "cmg2a9k3d000f", "result": "updated" },
    { "entrantId": "cmg2a9k3e000g", "result": "updated" }
  ],
  "updated": 2,
  "rejected": 0
}
```

- `entrantId` is a website entrant id. `checkedIn` is required. `at` is
  optional and defaults to when the request arrived.
- **Last writer wins.** There is no sequence number: whichever mark for an
  entrant arrives last stands. Send each entrant's current state, not a
  history.
- A check-in is for the person in the tournament, not per division.
- Per item, `result` is `updated` or `rejected`, with `reason`
  `unknown_entrant` (not an entrant of this tournament) or `invalid_item`.
- The mark comes back as `checkedIn` in `GET /entrants`.
- People added at the desk have no website entrant and are not sent here.

## 14. What a website must show

A website that implements this must show the public, with no sign-in:

- **While the tournament is running**: each ring, the match on it with both
  names and the score, and who is up next.
- **Results, per division**: the placings; each pool table, rows and columns
  as sent; each bracket, drawn round by round from the match objects; and
  every completed match with its full score.
- **"Last updated"** with the time anything was last accepted, clearly, on
  both. Scores on a hall's hotspot can be minutes behind, and the page must
  say so rather than look current.
- **"Final"** when the tournament, or a division, has been marked final.
- **From v1.1, if it shows a timetable** from `division_schedule` objects or
  "about" times from `estimatedAt`: the times as sent, "a guess" while
  `tentative` is `true`, and no "about" time on a live match (section 10).
- **A member's own results** on their own page: their placing and their
  matches.

And must hold to these:

- **Show what was sent.** No computed winners, rankings, advancement or
  placings. If the scoring app did not send it, it is not on the page.
- **Treat every string from the scoring app as untrusted.** Escape it as
  text, never render it as markup, and cut it to a sensible length.
- **Resolve names inside the tournament only.** An `entrantId` is looked up
  among the code's own tournament's entrants. One that is not there shows as
  an unknown entrant. A code must never be able to put a member's name on a
  page by guessing an id.
- **Never create accounts** from scoring data.

How this site does it:

- The tournament's public page (`/tournaments/<slug>`) shows a **Live**
  block from two hours before the start until six hours after the end, while
  there is scoring data and the tournament is not final. It refreshes itself
  every 25 seconds while the tab is on screen, from a small public JSON feed
  (`/tournaments/<slug>/live`) that is cached for 5 seconds.
- `/live` lists every tournament happening now (from two hours before its
  start until six hours after its end, or while results keep arriving) and
  results from the last 30 days. The menus, the home page and the
  Tournaments list point to it only while something is on.
- `/tournaments/<slug>/results` is the tournament's live and results hub,
  with tabs: Now (each ring and who is up next), Divisions (placings, pools,
  bracket, completed matches), Fencers, Updates (newest first) and
  Timetable (from `division_schedule`, "a guess" while tentative). It
  refreshes every 25 seconds while on screen, from
  `/tournaments/<slug>/results/feed`, cached for 5 seconds. A bracket
  scrolls sideways inside its own box.
- Each fencer the scoring app has named gets a page at
  `/tournaments/<slug>/fencers/<id>` with their record and matches.
  Visitors can star fencers to follow them, kept on their own device only.
- A member's dashboard shows their placings and matches for the three most
  recent tournaments they entered that have results.

### Names on the club's own pages

How entrants are named on a club's own results pages is that club's decision,
made on the website. The scoring app sends ids, not names, for website
entrants, and does not need to know.

**On this site everybody is shown by name**, in live scores, pools,
brackets, placings and their own results. The club owner decided on
2026-11-19 that entrants are not offered anonymous results, and the entry
form says so before anybody enters. That includes people who entered before
the notice was on the form: they are shown by name like everybody else, and
the organizers' entrant list marks them so that somebody can tell them.

Another website may decide differently, for example by showing "Anonymous
fencer" for entrants whose `ratingsConsent` is `anonymous`. Nothing in the
link depends on it.

## 15. A complete example

One small division from start to finish: three website entrants and one
person added at the desk, one pool of four, a two-round bracket (semi-finals
and a final), and final placings with a shared third. This is everything a
scoring app would have sent by the end of the day, as one batch.

The same payload is in the website's repository as
`web/tests/fixtures/scoring-link-example.json`, and the website's tests
replay it (`web/tests/scoring-link.test.ts`), so it is known to be accepted
whole.

It contains four placeholders to replace with real ids from the site being
tested: `DIVISION_ID` (a division id from `GET /tournament`) and `ENTRANT_1`,
`ENTRANT_2`, `ENTRANT_3` (three entrant ids from `GET /entrants`, all in that
division). `DIVISION_ID` also appears as the `id` of the `division_state`
object, as section 11 requires.

To replay it against a local site, with a tournament that has one division
and three confirmed entrants and a code made for it:

```bash
SITE=http://localhost:3000
CODE=hsl_...
curl -s -H "Authorization: Bearer $CODE" $SITE/api/scoring/v1/tournament
curl -s -H "Authorization: Bearer $CODE" $SITE/api/scoring/v1/entrants

sed -e "s/DIVISION_ID/<division id>/g" \
    -e "s/ENTRANT_1/<first entrant id>/g" \
    -e "s/ENTRANT_2/<second entrant id>/g" \
    -e "s/ENTRANT_3/<third entrant id>/g" \
    web/tests/fixtures/scoring-link-example.json \
  | curl -s -X PUT -H "Authorization: Bearer $CODE" -H "Content-Type: application/json" \
      --data-binary @- $SITE/api/scoring/v1/objects
```

The answer has 19 results, all `accepted`. Sending it a second time gives 19
`stale`. Then open `/tournaments/<slug>/results`.

What the results page then shows for the division: placings of 1st
`ENTRANT_2`, 2nd `ENTRANT_1`, 3= Dana Walk-In and 3= `ENTRANT_3`; Pool A with
its four rows in the order sent; the bracket with two semi-finals and the
final; nine completed matches; and "Final".

<!-- example:start -->
```json
{
  "objects": [
    {"kind": "desk_entrant", "id": "desk-1", "seq": 1, "data": {"name": "Dana Walk-In", "club": "Independent"}},
    {"kind": "ring", "id": "ring-1", "seq": 12, "data": {"name": "Ring 1", "currentMatchId": null, "nextMatchIds": [], "note": "Finished for the day", "sortOrder": 1}},
    {"kind": "match", "id": "pool-a-1", "seq": 3, "divisionId": "DIVISION_ID", "data": {"label": "Pool A, bout 1", "poolId": "pool-a", "a": {"entrantId": "ENTRANT_1", "score": 5}, "b": {"entrantId": "ENTRANT_2", "score": 3}, "status": "complete", "winner": "a", "ringId": "ring-1", "scheduledAt": "2026-12-05T17:00:00Z", "finishedAt": "2026-12-05T17:04:10Z", "stats": [{"label": "Doubles", "value": 1}]}},
    {"kind": "match", "id": "pool-a-2", "seq": 3, "divisionId": "DIVISION_ID", "data": {"label": "Pool A, bout 2", "poolId": "pool-a", "a": {"entrantId": "ENTRANT_3", "score": 2}, "b": {"deskId": "desk-1", "score": 5}, "status": "complete", "winner": "b", "ringId": "ring-1", "scheduledAt": "2026-12-05T17:06:00Z", "finishedAt": "2026-12-05T17:10:30Z"}},
    {"kind": "match", "id": "pool-a-3", "seq": 3, "divisionId": "DIVISION_ID", "data": {"label": "Pool A, bout 3", "poolId": "pool-a", "a": {"entrantId": "ENTRANT_1", "score": 5}, "b": {"entrantId": "ENTRANT_3", "score": 2}, "status": "complete", "winner": "a", "ringId": "ring-1", "scheduledAt": "2026-12-05T17:12:00Z", "finishedAt": "2026-12-05T17:15:45Z"}},
    {"kind": "match", "id": "pool-a-4", "seq": 3, "divisionId": "DIVISION_ID", "data": {"label": "Pool A, bout 4", "poolId": "pool-a", "a": {"entrantId": "ENTRANT_2", "score": 3}, "b": {"deskId": "desk-1", "score": 5}, "status": "complete", "winner": "b", "ringId": "ring-1", "scheduledAt": "2026-12-05T17:18:00Z", "finishedAt": "2026-12-05T17:22:05Z"}},
    {"kind": "match", "id": "pool-a-5", "seq": 3, "divisionId": "DIVISION_ID", "data": {"label": "Pool A, bout 5", "poolId": "pool-a", "a": {"entrantId": "ENTRANT_1", "score": 5}, "b": {"deskId": "desk-1", "score": 4}, "status": "complete", "winner": "a", "ringId": "ring-1", "scheduledAt": "2026-12-05T17:24:00Z", "finishedAt": "2026-12-05T17:28:20Z"}},
    {"kind": "match", "id": "pool-a-6", "seq": 3, "divisionId": "DIVISION_ID", "data": {"label": "Pool A, bout 6", "poolId": "pool-a", "a": {"entrantId": "ENTRANT_2", "score": 5}, "b": {"entrantId": "ENTRANT_3", "score": 1}, "status": "complete", "winner": "a", "ringId": "ring-1", "scheduledAt": "2026-12-05T17:30:00Z", "finishedAt": "2026-12-05T17:33:40Z"}},
    {"kind": "pool", "id": "pool-a", "seq": 7, "divisionId": "DIVISION_ID", "data": {"name": "Pool A", "columns": [{"key": "wins", "label": "W"}, {"key": "losses", "label": "L"}, {"key": "pointsFor", "label": "For"}, {"key": "pointsAgainst", "label": "Against"}], "rows": [{"rank": 1, "entrant": {"entrantId": "ENTRANT_1"}, "values": {"wins": 3, "losses": 0, "pointsFor": 15, "pointsAgainst": 9}}, {"rank": 2, "entrant": {"deskId": "desk-1"}, "values": {"wins": 2, "losses": 1, "pointsFor": 14, "pointsAgainst": 10}}, {"rank": 3, "entrant": {"entrantId": "ENTRANT_2"}, "values": {"wins": 1, "losses": 2, "pointsFor": 11, "pointsAgainst": 11}}, {"rank": 4, "entrant": {"entrantId": "ENTRANT_3"}, "values": {"wins": 0, "losses": 3, "pointsFor": 5, "pointsAgainst": 15}}], "matchIds": ["pool-a-1", "pool-a-2", "pool-a-3", "pool-a-4", "pool-a-5", "pool-a-6"], "sortOrder": 1}},
    {"kind": "match", "id": "sf-1", "seq": 4, "divisionId": "DIVISION_ID", "data": {"label": "Semi-final 1", "round": "Semi-finals", "a": {"entrantId": "ENTRANT_1", "score": 7}, "b": {"entrantId": "ENTRANT_3", "score": 3}, "status": "complete", "winner": "a", "ringId": "ring-1", "scheduledAt": "2026-12-05T18:30:00Z", "finishedAt": "2026-12-05T18:36:15Z"}},
    {"kind": "match", "id": "sf-2", "seq": 4, "divisionId": "DIVISION_ID", "data": {"label": "Semi-final 2", "round": "Semi-finals", "a": {"deskId": "desk-1", "score": 5}, "b": {"entrantId": "ENTRANT_2", "score": 7}, "status": "complete", "winner": "b", "ringId": "ring-1", "scheduledAt": "2026-12-05T18:40:00Z", "finishedAt": "2026-12-05T18:47:30Z"}},
    {"kind": "match", "id": "final", "seq": 5, "divisionId": "DIVISION_ID", "data": {"label": "Final", "round": "Final", "a": {"entrantId": "ENTRANT_1", "score": 6}, "b": {"entrantId": "ENTRANT_2", "score": 7}, "status": "complete", "winner": "b", "ringId": "ring-1", "scheduledAt": "2026-12-05T19:00:00Z", "finishedAt": "2026-12-05T19:09:00Z", "note": "Decided on the last exchange"}},
    {"kind": "bracket", "id": "bracket-main", "seq": 3, "divisionId": "DIVISION_ID", "data": {"name": "Elimination", "rounds": [{"label": "Semi-finals", "matchIds": ["sf-1", "sf-2"]}, {"label": "Final", "matchIds": ["final"]}], "sortOrder": 1}},
    {"kind": "placing", "id": "place-1", "seq": 1, "divisionId": "DIVISION_ID", "data": {"place": 1, "entrant": {"entrantId": "ENTRANT_2"}}},
    {"kind": "placing", "id": "place-2", "seq": 1, "divisionId": "DIVISION_ID", "data": {"place": 2, "entrant": {"entrantId": "ENTRANT_1"}}},
    {"kind": "placing", "id": "place-3a", "seq": 1, "divisionId": "DIVISION_ID", "data": {"place": 3, "placeLabel": "3=", "entrant": {"deskId": "desk-1"}}},
    {"kind": "placing", "id": "place-3b", "seq": 1, "divisionId": "DIVISION_ID", "data": {"place": 3, "placeLabel": "3=", "entrant": {"entrantId": "ENTRANT_3"}}},
    {"kind": "division_state", "id": "DIVISION_ID", "seq": 2, "divisionId": "DIVISION_ID", "data": {"status": "final", "at": "2026-12-05T19:15:00Z"}},
    {"kind": "tournament_state", "id": "tournament", "seq": 2, "data": {"status": "final", "at": "2026-12-05T19:20:00Z"}}
  ]
}
```
<!-- example:end -->

## 16. Advice for a scoring app

None of this is required by the protocol. It is what works on a hall
hotspot.

- **Keep an outbox.** For each object, remember the `seq` last acknowledged
  (`accepted` or `stale`). Anything changed since is due. On each tick, send
  what is due in batches of up to 200.
- **Raise `seq` on every change, before sending.** Never reuse a number for
  different content.
- **Retry with backoff** on a network failure, a `429` or a `5xx`. Never on
  `401`, `400` or a `rejected` item.
- **Send the things a match points at first**, when convenient
  (`desk_entrant`, then `match`, then `pool`, `bracket` and `ring`). It is
  not required: the website copes with any order, and shows a placeholder
  until the missing object arrives.
- **Send whole objects.** A score change is the whole match again with a
  higher `seq`. A pool table is the whole table again.
- **Poll `GET /entrants` about once a minute** with `If-None-Match`, until
  the event starts, and less often after.
- **Poll `GET /commitments` too** (v1.1), on the same terms, and keep each
  entrant's commitments out of their matches with a changeover gap either
  side (section 7a).
- **Send a `division_schedule` for each division and day** (v1.1) when you
  plan a timetable, and `estimatedAt` on waiting matches once the day is
  running, so the website can show the public when to come back.
- **Pick a send interval** that suits the connection: every few seconds, or
  only when a match ends. The website shows a "last updated" time either way.
- **Show the organizer the link's state**: connected, last successful send,
  how many objects are waiting, and any `rejected` reasons.
- **Work without it.** If the code is revoked or the connection is gone for
  the day, the tournament still runs, and the results can be sent later or
  exported to a file.

## 17. Implementing this on another site

A website needs five things. None of them depend on how this site is built.
The v1.1 additions are optional, and listed after them.

1. **Access codes.** A table of code hashes, each tied to one tournament,
   with a label, a created time, a last-used time and a revoked time. An
   admin screen to make one (show it once), list them, and revoke one. Hash
   with SHA-256 and look the hash up: never store or compare the code itself.
2. **Two reads.** `GET /tournament` and `GET /entrants`, in the shapes of
   sections 6 and 7, each with an `ETag` and `If-None-Match` support, and
   the CSV of section 8 made from the same data. Send only the listed
   fields. Map your own entry statuses onto `confirmed`, `awaiting_payment`
   and `withdrawn`, and document the mapping.
3. **One object store.** A table keyed by (tournament, kind, id) holding
   `seq`, the optional division, and the object as JSON. `PUT /objects`
   validates each item against section 10, keeps unknown fields, and writes
   with an atomic "insert, or replace only if the stored `seq` is lower". In
   SQL:

   ```sql
   INSERT INTO scoring_object (tournament_id, kind, external_id, division_id, seq, data)
   VALUES ($1, $2, $3, $4, $5, $6)
   ON CONFLICT (tournament_id, kind, external_id) DO UPDATE
     SET division_id = EXCLUDED.division_id, seq = EXCLUDED.seq, data = EXCLUDED.data
     WHERE scoring_object.seq < EXCLUDED.seq
   RETURNING 1;
   ```

   A row returned means `accepted`. No row means `stale`. Answer per item.
   Record the time anything was last accepted, and keep the tournament's
   final mark in step with the `tournament_state` object.
4. **Pages that show it.** Section 14. Read the objects, resolve entrant ids
   to names within the tournament, and render. Compute nothing.
5. **Safety.** Rate limits per code and per address. A body size limit
   enforced before parsing. One `401` for every kind of bad code. The
   scoring routes reachable with no session cookie, and exempt from any
   CSRF or origin check: the caller is a server, not a browser, and sends no
   `Origin` header. Document your limits.

Optional: `GET /objects`, `PUT /checkins`, and an `openapi.json`.

Optional, from v1.1:

- **`GET /commitments`** (section 7a). Where the website keeps classes with
  staff lists: the class meetings that overlap the tournament's times widened
  by a margin, are not canceled, and have an entrant of this tournament (not
  withdrawn) on the staff list, one commitment per person and role, with
  exactly the eight documented fields and an `ETag`. Choose the margin and
  document it. Say whether your calendar takes classes off for the
  tournament in `classesRunning`. **A website without classes** answers every
  code with `{ "classesRunning": false, "window": {...}, "commitments": [] }`,
  or leaves the endpoint out.
- **The `division_schedule` kind and `match.estimatedAt`** (section 10).
  Accepting them is the same work as any other kind: validate the shown
  fields, keep the rest. A website that does not show a timetable can still
  accept and store them, or answer `unknown_kind`.
- Report `1.1.0` as the `info.version` of your `openapi.json` once you have
  the additions you want to claim.

To check an implementation, replay the example in section 15 and confirm 19
`accepted`, then 19 `stale` on a second send. Then send one object with a
lower `seq` and confirm it is `stale`, and one with a `divisionId` from
another tournament and confirm `unknown_division`.

Where this site's implementation lives, for reference:

| Part | File |
| --- | --- |
| Codes, reads, CSV, limits | `web/src/lib/scoring-link.ts` |
| Object shapes, storing a batch, check-in | `web/src/lib/scoring-link-objects.ts` |
| Who is busy (v1.1), and the organizers' conflicts warning | `web/src/lib/scoring-commitments.ts` |
| What the pages show, and the name rule | `web/src/lib/scoring-link-results.ts` |
| Rate limits, body size, error envelope | `web/src/lib/scoring-link-http.ts` |
| Routes | `web/src/app/api/scoring/v1/` |
| OpenAPI document | `web/src/lib/scoring-link-openapi.ts` |
| Tests, including the replay of section 15 | `web/tests/scoring-link.test.ts` |
| Tests for v1.1 (commitments, schedules, the conflicts warning) | `web/tests/scoring-commitments.test.ts` |

## 18. Changelog

### v1.1 (2026-12-05)

Additions only. Nothing in version 1 is removed, renamed or changed in
meaning, and the path stays `/api/scoring/v1/`.

- `GET /commitments`: who is busy. The classes a tournament's entrants
  teach, assist at or volunteer for around the tournament, with
  `classesRunning` and the window covered, and an `ETag` (section 7a).
- A new object kind, `division_schedule`: one per division per day, with the
  day, planned start, estimated finish, parts, rings, `tentative`, and the
  website side's own `minutesPerMatch` (section 10). Proposed by HEMA
  OpenRing's builders.
- A new optional field on `match`, `estimatedAt`: about when a waiting match
  may start (section 10).
- Written down, with no change to the data: in a `match`, `a` is the red
  corner and `b` the blue corner.
- `openapi.json` reports `info.version` `1.1.0`.

### v1 (2026-11-19)

First version.

- Access codes per tournament, sent as a bearer token.
- `GET /tournament`, `GET /entrants`, with ETags.
- The scoring CSV, 22 columns.
- `PUT /objects` with the kinds `ring`, `match`, `pool`, `bracket`,
  `placing`, `desk_entrant`, `division_state` and `tournament_state`,
  sequence numbers, per-object answers, and tombstones.
- `GET /objects` for catching up.
- `PUT /checkins`.
- `GET /openapi.json`.

Not in version 1, and likely additions: an exchange-by-exchange log for a
match (a new kind, or a field of `match`), and the CSV served to a code as
well as to an organizer.
