# Proposal: the schedule over the scoring link (for version 1.1)

**Taken up.** The website side made this part of version 1.1 of the agreement, with one field of its own added, `minutesPerMatch`: see [SCORING-LINK-v1.1.md](SCORING-LINK-v1.1.md), section 10. OpenRing sends it. This page is kept as it was proposed.

A proposal for the website side, not part of the agreement yet. Version 1
of the agreement ([SCORING-LINK-v1.md](SCORING-LINK-v1.md)) has no place for
the day a division is fought on, or for when it starts and ends. A scoring
app that works out a rough timetable (HEMA OpenRing does, on its Schedule
page) can only hand it to people as text or a printed page. This proposal
lets it send the same timetable to the website, so the club's event page
can show it.

Nothing here changes what version 1 sends. Everything is optional and
follows the version 1 rules in section 3: additions only, ignore what you
do not know, and an unknown kind is rejected for that one object only.

## What a website would get

1. **A new object kind, `division_schedule`**: one per division per day it
   is fought on, with the day, the planned start, the expected finish and
   the rings.
2. **One new optional field on `match`, `estimatedAt`**: on the day, about
   when a match that has not started may start.

## `division_schedule`

When and where a division is planned to be fought. `divisionId` required.
One object for each day the division is fought on: a division with its
pools on Saturday and its bracket on Sunday sends two.

| Field | Type | Notes |
| --- | --- | --- |
| `date` | date, required | The calendar date in the tournament's time zone, `"2026-06-13"`. |
| `dayName` | text up to 40 | The organisers' name for the day: `"Saturday"`, `"Day 2"`. |
| `plannedStart` | time, required | When the division (or this day's part of it) is planned to start. ISO 8601 with an offset, as everywhere in the agreement. |
| `estimatedFinish` | time | About when it is expected to end. `null` when the scoring app cannot tell. |
| `parts` | list of up to 4 | What is fought that day, in order. Each `{ "kind": ..., "estimatedStart": time, "estimatedFinish": time }`, where `kind` is `pools`, `roundRobin`, `bracket` or `finalPool`. |
| `ringIds` | list of up to 20 scoring ids | The `ring` objects it uses. A website that has not been sent those rings shows `ringNames` instead. |
| `ringNames` | list of up to 20 Text(80) | `"Ring 1"`, `"Ring 2"`. |
| `tentative` | boolean, required | `true` while the times come from an estimate made before the draw. `false` once they come from the real draw and the pace on the day. |
| `note` | text up to 200 | Shown as it is: `"Times are a guess and may change."` |
| `sortOrder` | integer | Shown lowest first, then by `plannedStart`. |

Its id is a scoring id chosen by the scoring app, such as
`schedule-<division>-<date>`. A day that no longer has any of the division
is removed with a tombstone, as for any other object (section 9).

**What a website shows.** Under the tournament, a timetable grouped by
`date`: each division's planned start, its rings and, when given, "about"
its estimated finish. It must say the times are a guess whenever
`tentative` is true, and should show `note` when one is sent. It never
works a time out itself.

**Times.** `plannedStart` is what the organisers set; the estimates may
move with every send. A website should show the newest one it has and
nothing else. As with every object, a later `seq` replaces an earlier one.

## `match.estimatedAt`

| Field | Type | Notes |
| --- | --- | --- |
| `estimatedAt` | time | About when a match that has not started may start. Left out, or `null`, for a match that is on, finished, or next on its ring. |

This is not `scheduledAt`, which version 1 already has: `scheduledAt` is a
time the organisers fixed, and `estimatedAt` is a guess that moves with the
pace of the day. A website shows it as "about 11:40", rounded as sent (the
scoring app rounds down to five minutes), always with a note that times can
run early. It should stop showing it once the match's `status` is `live`.

A scoring app sends `estimatedAt` only when it changes by five minutes or
more, so the link is not filled with small changes.

## Example

The scoring app sends, in one `PUT /objects`:

```json
{
  "objects": [
    {
      "kind": "division_schedule", "id": "schedule-longsword-2026-06-13", "seq": 41, "divisionId": "cmg1tq0x1000b",
      "data": {
        "date": "2026-06-13", "dayName": "Saturday",
        "plannedStart": "2026-06-13T09:30:00+01:00", "estimatedFinish": "2026-06-13T13:00:00+01:00",
        "parts": [
          { "kind": "pools", "estimatedStart": "2026-06-13T09:30:00+01:00", "estimatedFinish": "2026-06-13T11:45:00+01:00" },
          { "kind": "bracket", "estimatedStart": "2026-06-13T11:55:00+01:00", "estimatedFinish": "2026-06-13T13:00:00+01:00" }
        ],
        "ringIds": ["ring-1", "ring-2"], "ringNames": ["Ring 1", "Ring 2"],
        "tentative": true, "note": "Times are a guess and may change.", "sortOrder": 1
      }
    },
    {
      "kind": "division_schedule", "id": "schedule-rapier-2026-06-14", "seq": 42, "divisionId": "cmg1tq0x2000c",
      "data": {
        "date": "2026-06-14", "dayName": "Sunday",
        "plannedStart": "2026-06-14T10:00:00+01:00", "estimatedFinish": "2026-06-14T12:15:00+01:00",
        "parts": [{ "kind": "roundRobin", "estimatedStart": "2026-06-14T10:00:00+01:00", "estimatedFinish": "2026-06-14T12:15:00+01:00" }],
        "ringNames": ["Ring 3"], "tentative": true, "sortOrder": 2
      }
    },
    {
      "kind": "match", "id": "pool-a-7", "seq": 43, "divisionId": "cmg1tq0x1000b",
      "data": {
        "label": "Pool A, bout 7", "poolId": "pool-a", "ringId": "ring-1",
        "a": { "entrantId": "cmg2a9k3d000f" }, "b": { "entrantId": "cmg2a9k3e000g" },
        "status": "scheduled", "estimatedAt": "2026-06-13T10:40:00+01:00"
      }
    }
  ]
}
```

A version 1 website answers the first two with `unknown_kind` and stores
the match, keeping `estimatedAt` without showing it (section 9). Nothing
breaks.

## Backward compatibility

- A version 1 scoring app sends none of this. A version 1.1 website shows
  no timetable for it, as today.
- A version 1.1 scoring app talking to a version 1 website gets
  `unknown_kind` for each `division_schedule`. It should note that once and
  stop sending them until the website's version changes, as section 3 asks.
- `estimatedAt` is one more optional field on an existing kind: kept and
  ignored by a version 1 website.

## Questions for the website side

1. Should a day's timetable also carry the hall's opening and closing times
   (a `tournament_day` kind), or is that the website's own information?
2. Is 20 rings enough for `ringIds`? The scoring app allows 20.
3. Would the website rather have one `tournament_schedule` object holding
   every division (one send, one place to look), at the cost of a bigger
   object near the 32,000 byte limit for a large event?
