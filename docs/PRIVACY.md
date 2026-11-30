# Privacy

OpenRing runs in the hall, on the club's own server. It never sends anything about the event to the people who make it, or anywhere else, by itself.

## What stays in the hall

Everything about the event is in one data file on the server: people's names and clubs, scores, notes, the event code and the organiser's sign-in. The public screens (scoreboards, overview TVs, the live page) are sent names, clubs and results only, never a private note (see [Your data](USER-GUIDE.md#your-data)).

Two things can leave the hall, and only when the organiser sets them up or presses the button:

- **The website link**, if the organiser connects a club website: entrants in, results out, to that website only. See [Connecting to a club website](USER-GUIDE.md#connecting-to-a-club-website).
- **The event report**, if the organiser chooses to send it. See below.

Looking for updates (Settings, Updates, on the server stick) asks GitHub for the newest release and sends nothing about the event.

## The event report

After an event the organiser can send a short report to the people who make OpenRing, to help improve it (Settings, **Send a report**). It is off unless they choose it.

- **The server never sends it.** The organiser's own browser does: as a file they download and attach later, or by opening the project's GitHub form with the report filled in. Nothing goes until they press Create on GitHub.
- **They see all of it first**, on the desk, in plain words.
- **It is public.** Reports go to the project's public issues on GitHub, which needs a free GitHub account.

**What is in it:** counts, settings and lengths of time.

- The OpenRing version, how the server runs (server stick, Docker or Node.js), its system, number of processors and memory, OpenRing's own memory use, and how fast its storage was.
- How many scorekeeper and overview screens joined, the kinds of browser they used ("Chrome on Linux") and the versions of the ring stations.
- The number of days, rings, divisions, people and matches; each division by number ("Division 2") with its format, pool sizes, bracket kind and size, rule set and how gear is checked. A rule set that ships with OpenRing is named; any other is just "custom".
- How long matches, pools, brackets and each day took, how matches ended, and counts of penalties, medical holds and final calls.
- How many score entries waited on a screen before reaching the server (a sign of a dropped connection).
- Counts of undos, reopened results, clock corrections and withdrawals, which steps of the Next step guide were skipped or ticked by hand, and how often Help and Add a division were opened since the server started.
- Requests the server could not answer since it started: the kind of address ("/api/rings/n/exchanges") and the kind of error, never its message.
- The organiser's own comments, if they type any.

**What is never in it:** names of people, clubs, the event or its divisions, anyone's scores, HEMA Ratings ids, passwords or sign-in names, the event code, network addresses, screens' names, notes typed by anyone (injury, penalty, clock, withdrawal and gear notes), logos, website settings, the time zone, the date or any time of day.

A test plants names, codes and addresses in a made-up event and checks that none of them comes out, and lists every field the report may hold, so a new one cannot slip in unnoticed.
