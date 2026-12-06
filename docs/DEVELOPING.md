# Running and changing the code

For people who want to run OpenRing without Docker, on a Raspberry Pi, or change the code.

## Without Docker

If you would rather not use Docker, install [Node.js 22](https://nodejs.org/) and run:

```
npm install
npm run build
npm start
```

Then open http://localhost:3400. The data goes in a `data` folder inside the project.

## What you need to run it

The server is light. A spare PC is plenty, and a Raspberry Pi 5 is the intended small option.

Measured on a Windows 11 laptop running the Docker image (amd64), with one scorekeeper and one scoreboard open:

- **Memory:** about 100 MB just after starting, and about 145 MB after a scripted match and a minute of two screens asking for updates. It was not watched for longer than that.
- **Disk:** the image is about 440 MB. The data file was under 200 KB with the made-up tournament loaded and one match scored.
- **Processor:** about 5% of one processor core while two screens asked for updates (one every second, one every two seconds).

Those figures are from the first version, with one ring. They have not been taken again with several rings. Two figures from this version: the container used about 175 MB of memory just after the scripted pass described under [What was tested](TESTING.md#what-was-tested), and after a try-out with three rings scored by hand, ten rings set up and about thirty matches listed, the data file was 190 KB.

Not measured: memory and processor use with several rings, a full day of matches, a hall full of phones on the live page, or a Raspberry Pi. The reference server for this project is a small office PC with 8 GB of memory, which is far more than the figures above.

**Browsers:** current Chrome (including Chromium on a Raspberry Pi) and Firefox, on a computer. Tablets, phones used as scorekeepers, and the browsers built into TVs are not supported or tested. The pages do fit a phone screen for reading.

## Raspberry Pi 5 as the server

The Docker image builds on a Pi 5 itself. On the Pi, with Docker installed:

```
docker compose up -d
```

The first build takes a good while on a Pi. Nothing in the image is specific to one kind of processor. See [What was tested](TESTING.md#what-was-tested) for how far this has been checked.

To build an arm64 image on a PC instead: `docker buildx build --platform linux/arm64 -t hema-openring:local .`

## For people changing the code

```
npm install        # also generates the database client
npm run dev        # development server on http://localhost:3400
npm test           # unit tests
npm run typecheck
npm run lint
```

- Built with Next.js, TypeScript, Prisma on SQLite, Tailwind and vitest.
- **The project's name** is in one place: [`src/lib/app.ts`](../src/lib/app.ts). Screens, page titles and banners read it from there.
- **Scoring** is a pure function: [`src/lib/scoring/score.ts`](../src/lib/scoring/score.ts). It runs on the server and in the browser.
- **The rule set format**, with a label and description for every setting, is in [`src/lib/scoring/ruleset-schema.ts`](../src/lib/scoring/ruleset-schema.ts).
- **The offline queue** is [`src/lib/offline-queue.ts`](../src/lib/offline-queue.ts), and the server side that receives it is [`src/lib/server/receive.ts`](../src/lib/server/receive.ts).
- **Which match a ring is on**, including passing over a match whose fighter is busy, is one small function used by the server and the scorekeeper page alike: [`src/lib/queue.ts`](../src/lib/queue.ts).
- **Colours and logos:** the colour sums, warnings and ready-made pairs are [`src/lib/look.ts`](../src/lib/look.ts) (it also gives the CSS settings a page uses to colour a match). Saving corners, logos and saved looks is [`src/lib/server/looks.ts`](../src/lib/server/looks.ts), and checking an uploaded logo is [`src/lib/server/logo-file.ts`](../src/lib/server/logo-file.ts). Screens colour the two corners with the classes `corner-red`, `corner-blue`, `dot-red`, `dot-blue`, `btn-red` and `btn-blue`, which read the colours from the element around them, so "red" and "blue" in the code always mean the first and second corner.
- **What the public may see** is decided in one place, field by field: [`src/lib/server/public-state.ts`](../src/lib/server/public-state.ts), served at `/api/live`. Its shape is in [`src/lib/public-types.ts`](../src/lib/public-types.ts). Add nothing private there.
- **The tournament engine** is plain functions with no database in [`src/lib/tournament`](../src/lib/tournament): the pool draw (`pools.ts`), the round-robin order (`round-robin.ts`), the ranking choices (`ranking.ts`), the tables and tie-breaks (`standings.ts`), who advances and seeding (`advancement.ts`), the bracket's shape, byes, winners moving on and placings (`bracket.ts`), the losers bracket, the grand final and its second match (`double-elimination.ts`), a whole division from plain facts (`division.ts`), and the results file (`results-csv.ts`). The formats are `formats.ts`. A round robin is a pools-only division whose draw is always one pool (`ROUND_ROBIN` in `pools.ts` caps it). "Pools, then a final pool" chooses who goes on with `planAdvancement` like a bracket; the finalists are entries with a `bracketSeed` and no `bracketSlot`, their matches have the stages `finalPool` and `finalTiebreak`, and `computeDivision` gives the final pool as `finalPool`. The public picture carries it as `finalPool` beside `pools`. The server side that reads the data file for them and saves what changes is [`src/lib/server/divisions.ts`](../src/lib/server/divisions.ts), with [`division-data.ts`](../src/lib/server/division-data.ts) and [`bracket-matches.ts`](../src/lib/server/bracket-matches.ts).
- **Which match is on deck** is `pickOnDeck` in [`src/lib/queue.ts`](../src/lib/queue.ts), worded in [`src/lib/on-deck.ts`](../src/lib/on-deck.ts). **Bracket matches still to come** on a ring (so a ring fighting a semi-final never says it has nothing more) are [`src/lib/to-come.ts`](../src/lib/to-come.ts), sent as `toCome` in the public picture, the board and the ring's snapshot. A bracket match's `upNext` and `called` say which waiting match each ring will really offer next. Rest between fights is part of the same rule: `restingFighter` there, fed from `loadRestInfo` in [`src/lib/server/ring-state.ts`](../src/lib/server/ring-state.ts).
- **Check-in and the gear checklist** are words and lists in [`src/lib/check-in.ts`](../src/lib/check-in.ts) and saving in [`src/lib/server/check-in.ts`](../src/lib/server/check-in.ts), which also keeps every gear check in the GearCheck table. The check-in page's filter (search, division, who to list) and its counts are [`src/lib/check-in-filter.ts`](../src/lib/check-in-filter.ts). **Gear at the ring** is [`src/lib/gear-at-ring.ts`](../src/lib/gear-at-ring.ts): a check is a `gear` entry in the match record (so it goes through the offline queue), kept in the fighter's first waiting match on the ring and counted for the person's entry in the division (`gearRingPassedAt`, `gearHeld`). The ring's gear check round is `gearRoundOf` in [`ring-state.ts`](../src/lib/server/ring-state.ts), sent in the scorekeeper's picture, and on the device `localGearChecks` and `gearRoundView` in [`ring-view.ts`](../src/lib/ring-view.ts) count checks made there before the server hears. A fighter not checked yet, or sent to the gear table, is a third reason, after busy and resting, for `pickCurrent` to pass a match over, and `gearStopsStart` in [`ring-state.ts`](../src/lib/server/ring-state.ts) is what the receiving address checks before a match starts. **Withdrawals** are [`src/lib/server/withdrawals.ts`](../src/lib/server/withdrawals.ts), and the matches they settle (forfeits, or taken off) are [`withdrawn-matches.ts`](../src/lib/server/withdrawn-matches.ts), called whenever pool or bracket matches are made. Set-aside results are filtered out in `computeDivision`.
- **The website link** follows [`docs/website-link/SCORING-LINK-v1.md`](website-link/SCORING-LINK-v1.md). The plain parts are in [`src/lib/website-link`](../src/lib/website-link): the agreement's limits and shapes (`contract.ts`), the outbox with its sequence numbers, tombstones, batches and catching up (`outbox.ts`), and what fetching entrants would do (`entrants.ts`). The server side is [`src/lib/server/website-link`](../src/lib/server/website-link): the requests (`client.ts`), the settings and status (`settings.ts`), entrants in (`entrants.ts`), the objects sent, built field by field like the public picture (`build.ts`), and the background sender (`sender.ts`), started from [`src/instrumentation.ts`](../src/instrumentation.ts). Its tests run against the made-up website in [`scripts/fake-website.mjs`](../scripts/fake-website.mjs). Add nothing private to `build.ts`: its allowed field names are listed in a test.
- **Times and the time zone:** every clock time is worked out in the event's time zone (`Tournament.timeZone`, empty for an event from before it existed, which then uses the server's own zone), by `clockAt` and `eventZone` in [`src/lib/event-days.ts`](../src/lib/event-days.ts). The desk's layout hands the zone to the browser (`EventTimeZone`), so the server and the browser draw the same time and React never sees two different texts. Never format a time with the computer's own zone.
- **The state of a match** (medical hold, sudden death and so on) has one colour role for every screen, in [`src/lib/match-state-tone.ts`](../src/lib/match-state-tone.ts). The desk's ring status carries it as `state`.
- **Events over several days:** the plain rules (which day is running, which day a division and a match are on, check-in and gear on a day, day names) are [`src/lib/event-days.ts`](../src/lib/event-days.ts); the days in the data file and the organiser's changes are [`src/lib/server/days.ts`](../src/lib/server/days.ts). A ring's queue leaves another day's matches out through `offeredToday` in [`src/lib/queue.ts`](../src/lib/queue.ts), fed by `arrangeQueue`'s day filter (`loadDayFilter` in `ring-state.ts`). The first day (id `day-1`) keeps its check-ins on `Person.checkedIn`; other days are `DayCheckIn` rows. An older data file is given its one day by `ensureFirstDay` when the app starts. What the public screens do with the days is [`src/lib/public-days.ts`](../src/lib/public-days.ts).
- **The day planner** is plain functions in [`src/lib/planner.ts`](../src/lib/planner.ts) (`planDay`, `clashTable`, `matchLength`), fed by [`src/lib/server/planner.ts`](../src/lib/server/planner.ts).
- **The schedule** (the Schedule desk page) is plain functions in [`src/lib/schedule.ts`](../src/lib/schedule.ts): `estimatePart` lays a part of a division out as made-up matches (pools in round-robin order, a bracket as layers that wait for each other) and runs `planDay` on them, `buildSchedule` puts each division on its day and finds the warnings, `scheduleText` is the text to paste, and `slotsFromMatches`, `fighterSlotText` and `fighterSheet` make each fighter's lines. The server side, reading the data file and saving a division's rings, expected number and bracket start (`Event.scheduleRings`, `expectedEntrants`, `bracketStartTime`), is [`src/lib/server/schedule.ts`](../src/lib/server/schedule.ts), behind `/api/desk/schedule` and the desk action `setDivisionSchedule`. The pages are [`SchedulePage.tsx`](../src/components/desk/SchedulePage.tsx), [`SchedulePrint.tsx`](../src/components/desk/SchedulePrint.tsx) (which also draws the picture on a canvas) and [`FighterSchedulePrint.tsx`](../src/components/desk/FighterSchedulePrint.tsx). `acceptDraw` puts new pools on the chosen rings in turn. **Rough times on the live page** are the planner's starts (`plannedStarts` in `src/lib/server/planner.ts`), rounded down to five minutes by `publicMoment` and sent as `about` on a waiting match from [`public-state.ts`](../src/lib/server/public-state.ts), never for the match on deck. The planner's answer is kept between pictures (`plannedTimes` there): worked out again when the rings' lists change, at most every 15 seconds and at least every minute. The live page words them with `aboutOf`, `todayWindows` and `PUBLIC_TIMES_NOTE`.
- **Which ring each bracket match goes on** is [`src/lib/tournament/bracket-rings.ts`](../src/lib/tournament/bracket-rings.ts). **What one overview screen shows** is [`src/lib/overview-view.ts`](../src/lib/overview-view.ts), stored per screen on its Device row.
- **The overview's layout, page rotation, bracket sections, announcements and scorecard queue** are plain functions in [`src/lib/overview.ts`](../src/lib/overview.ts). A kind of page is an entry in `PAGE_MAKERS` there and a way to draw it in [`src/components/overview/Overview.tsx`](../src/components/overview/Overview.tsx). Pool tables and brackets are two such kinds. Its sizes are pixels on a 1080p screen, in the sums there and in [`overview.css`](../src/components/overview/overview.css).
- **A bracket drawn as a tree** (the overview, the desk and the live page) is [`src/components/division/Bracket.tsx`](../src/components/division/Bracket.tsx); where each match goes, and which match feeds which (from `followers` and `doubleFollowers`), is [`src/lib/bracket-tree.ts`](../src/lib/bracket-tree.ts).
- **The live page** (`/live`) is drawn by [`src/components/live`](../src/components/live), one file per pair of tabs. What each tab shows is plain functions in [`src/lib/live-view.ts`](../src/lib/live-view.ts): the tab from the address, one card per ring, each ring's list, the short result wording, every division with its status, and "My fighters" (a person's matches, pool standing, bracket path, when they fight next, and the stars kept on the phone).
- **The look** (colour roles, type steps for the desk, the ring table and the TV, spacing, icons, the mark and the words) is written down in [`DESIGN.md`](DESIGN.md). The typeface is Inter, bundled in `public/fonts`; icons are Lucide through `Icon` in [`src/components/ui/icons.tsx`](../src/components/ui/icons.tsx). The scoreboard's pictures are [`BoardScreen.tsx`](../src/components/board/BoardScreen.tsx), drawn from the board state with no fetching, so a test can draw any state.
- **The organiser desk** is one page per part, each a client component in [`src/components/desk`](../src/components/desk) built from the shared pieces in [`src/components/ui`](../src/components/ui) (the frame with the side menu, cards, buttons, badges, tabs, the More menu, stat tiles, progress bars, empty states and "How this works"). Style a desk page with those, not by hand. The ring tile on Today and on Rings and screens is one component, [`RingTile.tsx`](../src/components/desk/RingTile.tsx). A fold is `Disclosure`, a link to a guide is `GuideLink` (never a file path on screen; the project's address is in `src/lib/app.ts`), and a typed time is `TimeField`. The desk's data and actions are shared through `useDesk` in [`use-desk.tsx`](../src/components/desk/use-desk.tsx); what Today points out (alerts and the menu counts) is plain functions in [`src/lib/desk-today.ts`](../src/lib/desk-today.ts). The **Next step guide** is [`src/lib/guide.ts`](../src/lib/guide.ts): `guideSteps` works every step out from the desk's data, and the organiser's ticks and skips, and when results and a backup were downloaded, are kept as a small JSON object in the event's `guideState`. A division's own steps (the step tracker on its page, and the guide's steps for it) come from [`src/lib/division-steps.ts`](../src/lib/division-steps.ts): `divisionSteps` gives the current step and `drawBlocked` says why a draw cannot be made yet, so the page and the guide never offer a step before what it needs. The "Add a division" wizard ([`DivisionWizard.tsx`](../src/components/desk/DivisionWizard.tsx)) asks the choices in [`src/lib/division-setup.ts`](../src/lib/division-setup.ts) and sends them in one `createDivision` call. A save button is `SaveRow` (hidden until something changed), and a long list shows a page at a time with `usePaged` and `ShowMore` from [`paging.tsx`](../src/components/ui/paging.tsx). The words of Help and the role cards are in [`src/lib/help-content.ts`](../src/lib/help-content.ts).
- **A rule set in plain words** is [`src/lib/scoring/explain.ts`](../src/lib/scoring/explain.ts) (`explainRuleSet`, and `compareRuleSets` for two side by side), drawn by the pages under `src/app/desk/rulesets`. The words for what the scorekeeper taps for a hit, with a preview of the buttons, are [`src/lib/scoring/recording-words.ts`](../src/lib/scoring/recording-words.ts), used by the division page and the settings catalogue alike.
- **Made-up fighters** are invented names from [`src/lib/made-up-names.ts`](../src/lib/made-up-names.ts), added by `addMadeUpFighters` in [`src/lib/server/demo.ts`](../src/lib/server/demo.ts) and marked `isDemo`, so `clearDemo` removes them.
- **The event report for the developers** (Settings, Send a report) is worked out field by field in [`src/lib/server/event-report.ts`](../src/lib/server/event-report.ts) and put in words, as a file and as a GitHub issue form address in [`src/lib/event-report.ts`](../src/lib/event-report.ts). The counts kept since the server started (Help and wizard opens, server errors by kind of address) are [`src/lib/server/usage-counts.ts`](../src/lib/server/usage-counts.ts). The server never sends it: the organiser's browser does. Add nothing private: a test plants names and codes and lists every field it may hold. The GitHub form is [`.github/ISSUE_TEMPLATE/event-report.yml`](../.github/ISSUE_TEMPLATE/event-report.yml); its field ids must match `githubReportUrl`.
- **Organisers and passwords:** the shared rules (lengths, the reset code's minutes) are [`src/lib/organisers.ts`](../src/lib/organisers.ts); adding, removing and changing a password are [`src/lib/server/organisers.ts`](../src/lib/server/organisers.ts), behind `/api/desk/organisers`. A sign-in cookie carries the organiser's `signInEpoch` (`e` in the token), which a change of password or a reset raises, so every older cookie stops working. **The reset code** is made only at the server by [`scripts/reset-password.mjs`](../scripts/reset-password.mjs) (`openring-reset-password` in the image, `npm run reset-password` without Docker), which prints the code and writes a salted hash to `data/reset-code.json`; [`src/lib/server/reset-code.ts`](../src/lib/server/reset-code.ts) checks it, uses it once and counts wrong tries per address and for everyone together. On the server stick, the sign-in page leaves an empty `reset-code` file in the requests folder and `openring-console` makes the code and shows it on the screen.
- **Ring stations and their settings** (the desk's Ring stations page): the rules for each setting, the same as `openring.txt`'s, and their words are [`src/lib/station-settings.ts`](../src/lib/station-settings.ts); what the page says about a station is [`src/lib/stations-view.ts`](../src/lib/stations-view.ts). The server side is [`src/lib/server/stations.ts`](../src/lib/server/stations.ts): a station's own program (not its browser) asks `POST /api/station/poll` every few seconds with an id and key it made, and collects a change from the desk (the Station table; a Wi-Fi password only in memory, until the station has it), the event code's salted hash (once a screen admitted with the code has been heard from at its address, noted by `noteJoinedAddress` in [`presence.ts`](../src/lib/server/presence.ts)) and a request to open its settings screen (`POST /api/station/open-settings` from a page at the same address, shown by [`StationSettingsButton.tsx`](../src/components/start/StationSettingsButton.tsx)). The station's side is in `installer/pi`: see [Settings from the desk or the station's own screen](../installer/README.md#settings-from-the-desk-or-the-stations-own-screen).
- **The data model** is [`prisma/schema.prisma`](../prisma/schema.prisma). The app applies the files in `prisma/migrations` itself when it starts. After changing the schema, run `npx prisma migrate dev --name what_changed` to write a new one.

If the development server ever reloads a page over and over, stop it, delete the `.next/dev` folder and start it again. This was seen after the development server was killed while it was running, and went away with a fresh `.next/dev`. The built app (`npm start` or Docker) is not affected.

`npm run smoke` runs a scripted pass against a running copy. Only point it at a freshly started copy with an empty data folder: it sets the event up.

## Screenshots

`npm run screenshots` photographs every screen in realistic states, for a design review. It needs a freshly started copy with an empty data folder, because it sets a busy made-up event up through the app's own addresses (the made-up tournament over two days, about 40 more made-up fighters, pools part played, single and double elimination brackets, sudden death, a medical hold, a final call, a gear check round, a withdrawal, twelve rings and overview screens told what to show). It refuses a server that is already set up.

```
npx playwright install chromium     # once
docker compose up -d --build        # with no data folder, or an empty one
npm run screenshots                 # or: node scripts/screenshots.mjs http://localhost:3500
docker compose down                 # then delete the data folder
```

It takes about half an hour. The pictures go in `docs/screenshots/review` on your own computer (that folder is kept out of git, because a full set is about 40 MB), named `<area>-<page>-<state>-<size>.png`, with `index.md` listing them and `checks.json` holding automatic checks for each one: sideways scrolling, text under the sizes in [DESIGN.md](DESIGN.md), touch targets under 48px (56px on the ring table), text below WCAG AA contrast, text cut off with no way to read it, em or en dashes, and console errors.

## Checks on every push

`.github/workflows/checks.yml` runs on every push to main and every pull request: the type check, lint, the unit tests and a production build, then shellcheck on every installer script with the ring station's unit and update tests and the server updater's own tests. A pull request should be green before it is merged.

## Test versions

Every push to main that changes more than the docs or `hardware/` makes a **test version**: `.github/workflows/test-versions.yml` builds only the two signed update files (no disk images) and publishes them as a GitHub pre-release named "Test version X.Y.Z-test.N (not for events)", tagged `vX.Y.Z-test.N`. X.Y.Z is the version in `package.json`, which on main is always the next release's; N is the workflow's run number. The notes list the commits since the last release and link to the "Test version feedback" form. Only the newest 5 are kept, and a newer push cancels a run still building. Run it by hand with `gh workflow run test-versions.yml --ref main` (or the Actions tab).

It takes about 15 minutes, by the size of its steps (it has not been timed yet): about a minute to start, then the app image (`npm ci` and the Next.js build in Docker, 6 to 8 minutes, saved in about a minute) beside the status screen's program (PlatformIO downloading its compiler with no cache, 5 to 8 minutes), then about a minute to move the images between jobs, 1 to 2 minutes for the PC builder's container, about a minute to sign the update files and 1 to 2 minutes to upload them (about 200 MB). The full Installers workflow takes about an hour.

**Testing a change fast:**

1. Push to main (or merge the pull request).
2. Wait for the Test versions run (`gh run watch`, or the Actions tab) and its pre-release.
3. On the test server, with **Settings**, **Updates**, **Which versions to offer** set to **Also test versions**: **Check for updates**, then **Install the update**. Its ring stations follow when they next start, or within the hour.

A server on 0.3.0 has no such choice and only ever sees releases. Give it its first test version by USB stick: put `openring-server-update-X.Y.Z-test.N.tar.gz` and `SHA256SUMS` from the pre-release on a USB stick (not the server's own), then **Settings**, **Updates**, **Look on the USB stick**, **Install this one**. After that it has the choice and can follow test versions by itself.

Test versions use the same release key as releases. Servers on releases only never see them: GitHub's "latest release", which they read, never names a pre-release. The version order (`installer/version-order-cases.txt`) puts a test version after the release before it and before its own release, so a server or ring station on 0.4.0-test.N takes 0.4.0 when it comes.

## 3D print files

The print files live in one folder per thing someone owns (for example `hardware/ring-station-stand/print/hosyond-7in-pi4/`), named in print order; [hardware/README.md](../hardware/README.md) is the chooser. Each stand's `build.sh` writes the STLs straight into its print folders. `.github/workflows/print-files.yml` runs on every push to main that changes `hardware/` (or by hand): `sh hardware/print-zips.sh` zips each folder in its list, and the zips replace the ones on a single fixed pre-release, tag `print-files`, titled "3D print files", never "latest", so a README can link `releases/download/print-files/openring-print-NAME.zip`. The Installers workflow adds the same zips to each release. A new print folder must be added to the list in `print-zips.sh`: the script, also run by Checks, stops on a print folder that is not in it.

That release is never taken for a version: its tag does not start with `v` and it has no update file, so `openring-update` skips it (the server updater's test checks this); releases only reads `releases/latest`, which never names a pre-release; the test versions' clean-up only deletes tags shaped `vX.Y.Z-test.N`; and the Installers workflow only runs for `v` tags.

## Making a release

The images take hours to build and a failed tag is awkward to fix (the tag has to be moved), so a release is rehearsed first. Main always carries the next release's version in `package.json` (the test versions are named after it), so the release is the version already there.

1. **Words.** In `CHANGELOG.md`, rename "Not released yet" to the new version and give it a first line saying how a server from the last release gets it. Check `installer/release-notes.md` still lists every file the workflow uploads.
2. **Version.** `package.json` already holds X.Y.Z. Only if the release is to have another number: `npm version X.Y.Z --no-git-tag-version`, which changes `package.json` and `package-lock.json`. Commit and push.
3. **Checks.** The Checks workflow is green on that commit. On your own computer, with Docker: `sh installer/build.sh all`, then `sh installer/pc/test/run-vm-tests.sh` (all of them), `sh installer/pi/test/run-tests.sh` and `sh installer/pi/test/run-qemu-test.sh`. Write what ran in `docs/TESTING.md`.
4. **Rehearse the release build.** Run the Installers workflow by hand on main (`gh workflow run installers.yml --ref main`, or the Actions tab). It builds everything and uploads it to a draft named "Test build ...", which is exactly what a tag does, minus publishing. When it is green and the draft holds every file, delete the draft and its tag: `gh release delete test-build-X.Y.Z-run-N --cleanup-tag --yes`.
5. **Tag.** `git tag -a vX.Y.Z -m "HEMA OpenRing X.Y.Z"` on that same commit and `git push origin vX.Y.Z`. The workflow publishes the release when the images and `SHA256SUMS` are uploaded.
6. **After.** Check the release page lists every file, and that a server from the last release finds the update (Settings, Updates, Check for updates), and that a server on the last test version finds it too.
7. **The next version on main.** Straight after tagging, `npm version X.Y.(Z+1) --no-git-tag-version` (or the next minor version, if that is the plan), add an empty "## Not released yet" to `CHANGELOG.md`, commit and push. Until then, a push to main would make test versions named after the release just made (X.Y.Z-test.N), which the version order puts before it, so no server would take them.

The folder this project lives in may have a different name from the project. That is fine.

