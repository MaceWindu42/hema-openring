# HEMA OpenRing

Tournament scoring for historical fencing (HEMA) that a club can run by itself, in the hall, with no internet.

One small computer runs the app. Every screen in the hall is a web page from that computer. Each ring has two screens: one where the scorekeeper enters what the referee calls, and a scoreboard facing the fighters and the crowd.

This is an early version. It runs **one ring from start to finish**, and it is honest about what is missing: see [What is not built yet](#what-is-not-built-yet).

## What works today

- **Setup in the browser.** The first time you open it, it asks for the event name, an organiser sign-in and an event code. Nothing about any club is built in.
- **Try it with a made-up tournament.** One button loads invented fighters and matches so you can score a match within a minute, with no ring hardware. One button clears it again.
- **Scorekeeper screen.** Tap the fighter, tap what the referee called, check the points, confirm. Clock with start, stop and adjust. Afterblow, double, no exchange, ring-out, penalty, undo, medical hold, "not here" (forfeit), and confirming the result, after which the next match loads.
- **Scoreboard screen.** Names, clubs, colours, score, clock, the last exchange in plain words, penalties and doubles, who is up next, and the winner for a few seconds when a result is confirmed.
- **Keeps working when the connection drops.** The scorekeeper screen carries on, shows how many entries are waiting, and sends them in order when the connection returns, without counting anything twice.
- **Scores are never typed as totals.** The server works every score out from the list of exchanges, using a rule set that is a settings file, not code.
- **People from a spreadsheet.** One row per person, a column per division. Checked and previewed before anything is saved, safe to import again.
- **One data file.** No database to install. A backup is one file.

## Try it in a few minutes

You need [Docker Desktop](https://www.docker.com/products/docker-desktop/) (Windows or macOS) or Docker Engine (Linux, Raspberry Pi). Nothing else.

1. Download this project and unpack it.
2. Open a terminal in the project folder and run:

   ```
   docker compose up
   ```

   The first time, this builds the app, which takes a few minutes. Later starts take seconds.
3. Open **http://localhost:3400** in Chrome or Firefox.
4. Fill in the setup page. Leave "Load a made-up tournament" ticked.
5. On the organiser desk, under "Try it with a made-up tournament", open **the ring 1 scorekeeper** and **the ring 1 scoreboard**. Put the two windows side by side.
6. Press **Start clock**, tap **Red scored**, tap **High**, tap **Confirm**. Watch the scoreboard follow.

To stop it, press Ctrl+C in the terminal. To start it in the background instead, use `docker compose up -d`, and `docker compose down` to stop.

There is nothing to configure for a try-out. The data file and the secret used to sign cookies are created in a folder called `data` next to the project the first time it starts.

### Without Docker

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

Not measured: more than one ring at once, a full day of matches, or a Raspberry Pi. The reference server for this project is a small office PC with 8 GB of memory, which is far more than the figures above. Treat anything beyond one ring as untested until it has been tried.

**Browsers:** current Chrome (including Chromium on a Raspberry Pi) and Firefox, on a computer. Tablets, phones used as scorekeepers, and the browsers built into TVs are not supported or tested. The pages do fit a phone screen for reading.

## Running a ring

A ring is always two separate pages on two separate screens.

- **Scorekeeper:** `http://<server>:3400/start` on the screen at the table. It asks for the event code, then which ring it is. It remembers, so a restart goes straight back to the same ring.
- **Scoreboard:** `http://<server>:3400/ring/1/board` (change the number for other rings) on the screen facing the fighters. It needs no clicks after it loads, shows "Reconnecting" if it loses the server, and recovers by itself.

The **event code** is on the organiser desk. A screen cannot record scores until it has entered the code, so a spectator who finds the address cannot change a score. Scoreboards need no code: they only show.

The organiser desk lists every screen that has entered the code, which ring it claims, and whether it is connected. It warns when two screens claim the same ring.

### Running a ring without a Pi

- **A laptop with a TV as a second screen.** Open the scorekeeper on the laptop, press **Open the scoreboard in a new window**, drag that window onto the TV, and press **Full screen** on it.
- **Two computers.** One at the table showing the scorekeeper, one plugged into the TV showing the scoreboard.

Both in Chrome or Firefox. Tablets and TV browsers are not supported or tested.

### Finding the server

Ring screens never have an address typed into the app: every page talks to whichever server it was loaded from. Nothing in the code names a host.

For now you type the server's address into each ring screen's browser once (for example `http://192.168.1.20:3400/start`). The plan is for each ring station to be pointed at a name such as `openring.local` so nobody types a number at an event. That comes in a later version, together with a ready-made Raspberry Pi image for ring stations and an install script for the server. Neither exists yet.

### When the connection drops

The scorekeeper screen keeps working. It shows **Offline** and how many entries are waiting, keeps the clock running, lets you finish a match and start the next, and sends everything in order when the connection returns. Entries are saved on the device as they are made, so they survive the page being reloaded or the browser being restarted.

Two honest limits:

- If the page is reloaded **while** the server cannot be reached, the browser shows its own error page until the connection is back. Nothing entered is lost: open the page again once the server is reachable and the waiting entries are sent.
- Entries are saved in the browser's own storage on that device. Do not use a private or incognito window for scoring, and do not clear the browser's site data during an event.

Keep a paper score sheet at every table anyway.

## People and divisions from a spreadsheet

On the organiser desk, under **Fighters**, download the template. It has the right columns for your event:

| Column | Needed | What goes in it |
| --- | --- | --- |
| `name` | yes | The person's name. `Pike, Rowan` is read as `Rowan Pike`. |
| `club` | no | Their club. |
| one column per division | no | Anything (`x`, `yes`, `1`) if the person is entered in that division. Blank, `no` or `0` if not. |
| `hema_ratings_id` | no | Their id on HEMA Ratings, if known. |
| `tier` | no | Their tier, if the event uses tiers. One tier per person in this layout. |
| `ratings_consent` | no | `yes` or `no`: whether they agreed to results going to HEMA Ratings. |
| `no_photos` | no | `yes` if they asked not to be photographed. |

Example:

```
name,club,Open longsword,Rapier and dagger,hema_ratings_id,tier,ratings_consent,no_photos
Aldous Venn,Ironwood Fencing Guild,x,x,,A,yes,
Marit Solberg,Harbour Lane Historical Fencing,x,,,,yes,yes
```

How the import behaves:

- **Two ways in.** Choose a `.csv` file, or copy the rows from a spreadsheet (with the header row) and paste them into the box.
- **Checked first.** You see how many people, how many per division, and every problem in plain words. Nothing is saved until you press **Save these changes**.
- **Forgiving about column names.** Capitals, spaces, dashes and underscores do not matter. `fighter` works for `name`, and `school` for `club`.
- **A column that matches no division** is reported. Tick it in the preview to create the division, or leave it to ignore the column.
- **Safe to repeat.** A person is matched on name and club (ignoring capitals, spacing and accents). Importing a corrected file updates them, never adds them twice. The preview says who will be added, changed and left alone.
- **A blank optional cell leaves the saved value alone.** A blank division cell means not entered: removing a mark withdraws the person from that division (the entry is kept, marked withdrawn).
- **Likely duplicates are flagged, not merged.** "Rob Pike" and "Robert Pike" at the same club are shown to you to decide.
- **Reversible.** **Download the current list** gives everyone back in the same layout.

A person is stored once however many divisions they enter. That is what will let a later version schedule rings without wanting one person in two places.

## Rule sets

A rule set is a file of settings: what each kind of hit scores, how afterblows, doubles, ring-outs and penalties work, how a match ends, and what happens on a tie. Scoring is driven entirely by that file.

The app ships with one, **Priority targets longsword**, in [`rulesets/priority-targets-longsword.json`](rulesets/priority-targets-longsword.json). It is modelled on the published Battle Born VI (2026) longsword rules: a high priority hit scores 3, a low priority hit 1, a clean disarm 3, a ring-out gives the opponent 1, one afterblow is compared by priority, penalties go warning, 1 point, 3 points, and a match ends at 120 seconds or on a 7 point lead. Check an organiser's current rules before relying on it. Two things in it are this project's assumptions, not confirmed from the published rules: penalty points go to the opponent, and the clock runs until the scorekeeper stops it.

To change the rules today: export the rule set from the organiser desk, edit the file in a text editor, raise its `version` number, and import it. The app checks the file and explains problems in plain words, including contradictions such as a points cap lower than the biggest single hit. Each match remembers the exact version it was fought under, so a later version never changes an old result. A form for editing rule sets in the browser is planned and not built.

### How much the scorekeeper records

Referees do not all call a hit the same way, so each division chooses how much is entered for a hit:

- **Points only:** fighter, then the points.
- **The call** (the default for the bundled rule set): fighter, then the category, such as High or Low.
- **The target:** fighter, then what was hit.

The points are the same at every level, because the rule set maps a target to its category and a category to its points. Only what was actually entered is stored, and the scoreboard words the exchange from that: "Red: 3 points", "Red: high priority, 3 points" or "Red: hit to the head, 3 points". At the quicker levels the scorekeeper can still add the detail to one exchange when wanted.

## How a match can end

- **As the rules decide:** on a lead, a points cap or time. Time running out does not make a match final: the scorekeeper confirms the result, and until then the clock can be put back and the match carried on.
- **Forfeit:** "Not here" beside a fighter before the match starts.
- **Could not continue:** from a medical hold. Who wins is a rule set setting: the referee decides (the default), the fighter who can continue, or the score as it stood. An optional private note is kept for the organiser and never shown on a scoreboard.
- **Disqualification:** when a penalty step in the rule set says so.

After a result is confirmed, only the organiser can reopen the match, from the desk.

A match cannot be started while one of its fighters is in a match on another ring that has started and not finished.

## Your data

- Everything is in one file: `data/scoring.db`. The organiser desk has a **Download a backup copy** button. Use it during the event and at the end.
- To put a backup back: stop the app, replace `data/scoring.db` with your copy, start the app.
- `data/secret.key` signs the sign-in cookies. Deleting it signs everyone out and a new one is made.
- The organiser password is stored only as a salted hash. There is no way to recover it. If it is lost, the only way back in today is to start with an empty `data` folder.
- Exchanges are never changed or deleted. An undo is a new entry that points at the one it takes back.
- This is an early version: the layout of the data file may change between versions, and carrying data forward from one early version to the next is not promised yet. The app makes a copy in `data/backups` before any upgrade and leaves the file untouched if an upgrade fails.

## Raspberry Pi 5 as the server

The Docker image builds on a Pi 5 itself. On the Pi, with Docker installed:

```
docker compose up -d
```

The first build takes a good while on a Pi. Nothing in the image is specific to one kind of processor. See [What was tested](#what-was-tested) for how far this has been checked.

To build an arm64 image on a PC instead: `docker buildx build --platform linux/arm64 -t hema-openring:local .`

## What is not built yet

- More than one ring has not been tried, though the number of rings can be set.
- **Overview screens** (every ring at once). The address `/overview` holds a place for it.
- A **spectator results page**.
- **Pools, brackets and ranking.** Matches are added to a ring's list by hand. Being entered in a division is stored and shown, nothing more.
- **Scheduling**, including keeping one person off two rings at once. Only the check at match start exists.
- A **live relay** to a club website and a **HEMA Ratings export**.
- A **rule set editor** in the browser, a "try an exchange" panel and a printable rule sheet.
- **Judged solo events** such as cutting.
- A **call countdown** for fighters who have not appeared. The rule set has a place for its length.
- The **Raspberry Pi ring-station image**, the server install script, and the `openring.local` name.
- Opening the scorekeeper page with **no connection at all** (see above).
- Changing or resetting the organiser password, and more than one organiser.
- Moving a match up or down a ring's list, or to another ring.

## What was tested

This version was checked on one Windows 11 laptop. Nothing below has been tried at a real event.

**Checked:**

- **Unit tests** (`npm test`): 285 tests of the scoring function under three differently configured rule sets, the three recording levels, the clock and its adjustments, match endings, the offline queue, the address that receives entries, the people import, rule set files, sign-in tokens and first start.
- **A scripted pass** (`npm run smoke`, 26 checks) against the built app and against the Docker container: first-run setup, access rules, a ring device entering the event code, a match scored with the same entries sent twice, undo, a clock adjustment, the result, and clearing the made-up tournament.
- **By hand in a Chromium browser** at 1280 by 800: setup, sign-in, the desk, pasting people in and saving after the preview, entering the event code (wrong, then right) and choosing a ring, scoring by points and by category, adding detail, an afterblow, a penalty, undo, a medical hold, a match ended because a fighter could not continue (with a private note), a forfeit, adjusting the clock, finishing a match, changing what a division records, and the scoreboard following along and showing the winner.
- **A dropped connection:** the server was stopped while the scorekeeper page was open. The page showed Offline, kept its clock running and took an entry. When the server came back the entry arrived once.
- **The backup download** returned a complete data file (checked by request, not by clicking the button).
- **Phone width (375px):** the desk, scorekeeper and scoreboard had no sideways scrolling and no control under 48px high, measured by script.
- **Docker on a PC (amd64):** `docker compose up` built the image, created the data file and secret in the mounted folder, and the app ran as an ordinary user inside the container.
- **The arm64 image (the kind a Raspberry Pi 5 uses):** built on the PC under emulation, which took about 50 minutes there, and passed the same scripted pass while running under emulation. This shows the image builds and runs for that kind of processor. It is not the same as trying it on a real Pi.

**Not checked:**

- **Firefox.** Only a Chromium browser was used.
- **A real touchscreen**, a Raspberry Pi as a ring station, and one Pi driving two screens.
- **A Raspberry Pi as the server.**
- **A TV as a second screen:** the button that opens the scoreboard in a new window and the Full screen button are there, but dragging the window to a second screen and going full screen were not exercised.
- **Some buttons were not clicked by hand**, though most of the logic behind them is covered by the unit tests: Double, Ring-out and No exchange on the scorekeeper, recording by target as a division's setting, Reopen on the desk, importing people from a file (pasting was tried), exporting and importing a rule set, adding a match or a division by hand, and removing a screen.
- **A real Wi-Fi drop.** The dropped connection was imitated by stopping the server.
- **More than one ring at once**, and a full day of matches.
- **Linux and macOS** as the computer running Docker.

## For people changing the code

```
npm install        # also generates the database client
npm run dev        # development server on http://localhost:3400
npm test           # unit tests
npm run typecheck
npm run lint
```

- Built with Next.js, TypeScript, Prisma on SQLite, Tailwind and vitest.
- **The project's name** is in one place: [`src/lib/app.ts`](src/lib/app.ts). Screens, page titles and banners read it from there.
- **Scoring** is a pure function: [`src/lib/scoring/score.ts`](src/lib/scoring/score.ts). It runs on the server and in the browser.
- **The rule set format**, with a label and description for every setting, is in [`src/lib/scoring/ruleset-schema.ts`](src/lib/scoring/ruleset-schema.ts).
- **The offline queue** is [`src/lib/offline-queue.ts`](src/lib/offline-queue.ts), and the server side that receives it is [`src/lib/server/receive.ts`](src/lib/server/receive.ts).
- **The data model** is [`prisma/schema.prisma`](prisma/schema.prisma). The app applies the files in `prisma/migrations` itself when it starts. After changing the schema, run `npx prisma migrate dev --name what_changed` to write a new one.

If the development server ever reloads a page over and over, stop it, delete the `.next/dev` folder and start it again. This was seen after the development server was killed while it was running, and went away with a fresh `.next/dev`. The built app (`npm start` or Docker) is not affected.

`npm run smoke` runs a scripted pass against a running copy. Only point it at a freshly started copy with an empty data folder: it sets the event up.

The folder this project lives in may have a different name from the project. That is fine.

## Licence

MIT. See [LICENSE](LICENSE).
