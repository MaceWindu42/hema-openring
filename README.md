# HEMA OpenRing

Tournament scoring for historical fencing (HEMA) that a club can run by itself, in the hall, with no internet.

One small computer runs the app. Every screen in the hall is a web page from that computer. Each ring has two screens: one where the scorekeeper enters what the referee calls, and a scoreboard facing the fighters and the crowd. An overview screen shows every ring at once, and a live page lets spectators and fighters follow on their phones.

This is an early version. It runs **several rings at once**, **check-in at the door**, and **a division from the pool draw to the final placings**: pools, pool tables, who advances, a single or double elimination bracket and the results file. It is honest about what is missing: see [What is not built yet](#what-is-not-built-yet).

**Building a kit for real events?** The [setup guide](docs/setup/README.md) covers what to buy, installing the server, the network, ring stations, overview screens, the spectator page, packing for a borrowed venue and the event day itself.

## What works today

- **Setup in the browser.** The first time you open it, it asks for the event name, an organiser sign-in and an event code. Nothing about any club is built in.
- **Try it with a made-up tournament.** One button loads invented fighters and matches on three rings, so you can score a match within a minute, with no ring hardware. One button clears it again.
- **Scorekeeper screen.** Tap the fighter, tap what the referee called, check the points, confirm. Clock with start, stop and adjust. Afterblow, double, no exchange, ring-out, penalty, undo, medical hold, "not here" (the final call), and confirming the result, after which the next match loads. Two lines name who is "On deck" and who is "After that", so the table can call fighters up, and say plainly when a pair is waiting for a fighter who is on another ring or when there are no more matches on the ring.
- **Scoreboard screen.** Names, clubs, colours, score, clock, the last exchange in plain words, penalties and doubles, which pool or bracket round the match belongs to, a small "On deck" line naming the next pair while a match is on, and the winner for a few seconds when a result is confirmed.
- **Pools and brackets.** Each division is "Pools only", "Pools, then elimination" or "Elimination only". The pool draw keeps clubmates apart (a switch the organiser can turn off), the pool matches go on the rings in a fair order, the tables rank by the rule set's own recipe, and a bracket follows with byes, an optional bronze match and final placings. The bracket can be **single or double elimination** (a losers bracket and a grand final, with an optional second grand final). A big bracket can be shared by several rings. See [Running a division](#running-a-division-pools-and-a-bracket).
- **Sudden death.** A bracket match or a tie-break match that is level when time runs out goes to sudden death: the first clean exchange wins. See [Sudden death](#sudden-death).
- **Several rings at once.** Each ring has its own list of matches, its own scorekeeper and its own scoreboard. Nobody can be in a match on two rings at the same time: a ring passes over a match whose fighter is busy elsewhere and offers the next one that can start.
- **Rest between fights.** A ring also passes over a match whose fighter has just finished another one, until the event's rest time is up (5 minutes unless you change it). The organiser can put a match on now anyway. See [Rest between fights](#rest-between-fights).
- **Check-in and gear check.** A check-in page for a phone or a laptop at the door: find a person, check them in with one tap, then check their gear for each division they are entered in, against that division's checklist. The draw only takes people who are ready, and says who it left out and why. See [Check-in and gear](#check-in-and-gear).
- **Withdrawals.** Injury, leaving, disqualification: the organiser withdraws a person with a private reason, and the app does the right thing for how far the division has got, in the pools and in a single or double elimination bracket. It can be taken back. See [Withdrawals](#withdrawals).
- **Day planner.** Every ring's list as a timeline with rough start times, the bracket matches still to come marked "predicted", and a clash table of the people entered in several divisions. Matches can be moved from it. See [The day planner](#the-day-planner).
- **Overview screen.** Every ring on one TV, laid out to fit however many rings are busy, turning its own pages to pool tables and brackets in sections big enough to read across a hall, announcing final calls and winners, and popping up each result as a scorecard. Each overview screen can be told from the desk what to show, so two or three TVs around the hall can show different parts.
- **Live page for phones.** Scores, what is up next, results (tap one for its scorecard, exchange by exchange), pool tables and brackets, with "Find a fighter" to follow one person through their pool and their path through the bracket. Read only, no sign-in.
- **Colours and logos.** Name the two corners and choose their colours (red and blue until you change them), from ready-made pairs that read on a TV and for people who are colour blind, or your own. Upload a logo for the event, and give a division its own corners or logo. Save a look under a name to use again. See [Colours and logos](#colours-and-logos).
- **Results as a file.** Each division's placings, pool tables and every match with its score and how it ended, as a .csv file for any spreadsheet program.
- **Final call.** "Not here" beside a fighter starts a countdown at the ring and puts "Final call" on the overview and on phones. The scorekeeper confirms the forfeit when it runs out. It is never given automatically.
- **Keeps working when the connection drops.** The scorekeeper screen carries on, shows how many entries are waiting, and sends them in order when the connection returns, without counting anything twice.
- **Scores are never typed as totals.** The server works every score out from the list of exchanges, using a rule set that is a settings file, not code.
- **People from a spreadsheet.** One row per person, a column per division. Checked and previewed before anything is saved, safe to import again.
- **One data file.** No database to install. A backup is one file.
- **A link to a club website, if you want one.** A club website that has the scoring link can send its entrants here (previewed before anything is saved) and be sent live scores, pool tables, brackets and placings. It is optional and off until set up: nothing in the hall depends on it. See [Connecting to a club website](#connecting-to-a-club-website).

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

### Try three rings and the overview

The made-up tournament has twelve invented fighters in two divisions, with matches waiting on rings 1, 2 and 3. Three of the fighters are in both divisions, which is what lets you see the rule about being in two places at once.

1. From the same box on the desk, open **the ring 1, ring 2 and ring 3 scorekeepers**, each in its own window, and **the overview screen** in another. One computer can score all three rings for a try-out.
2. On ring 1, press **Start clock**. Now look at ring 2: its first match needs Marit Solberg, who is fighting on ring 1, so it says "Waiting for Marit Solberg, fighting on ring 1" and shows the next match that can start instead. Start that one too.
3. Score a few hits on each. The overview follows all three rings, and every few seconds it turns to an "Up next" page and back.
4. On ring 3, tap **Not here** beside a name. A 60 second countdown starts on the scorekeeper, and "Final call" appears on the overview. Cancel it, or wait for it to run out and give the match as a forfeit.
5. Confirm the result on ring 1. The winner is announced on the overview. Ring 2 keeps passing over Marit Solberg's match while she rests (5 minutes in a new event), says "Marit Solberg is resting until" and the time, and goes back to it by itself when the rest is over. On the desk, **Put on now** beside that match starts it straight away.
6. Open **the live page for phones** from the same box, type a few letters of a name into **Find a fighter**, and pick the person. You see only their matches, on every ring, and how many matches are ahead of each.

To stop it, press Ctrl+C in the terminal. To start it in the background instead, use `docker compose up -d`, and `docker compose down` to stop.

There is nothing to configure for a try-out. The data file and the secret used to sign cookies are created in a folder called `data` next to the project the first time it starts.

### Try a division from the draw to the final

The made-up tournament has two divisions, each with a format and a look of its own: **Try-it longsword** (eight people from four clubs: two pools, then the best four in a bracket with a bronze match) and **Try-it women's longsword** (seven people, elimination only, no bronze match). Not everyone has arrived: Oscar Whitlow and Yuki Tanabe are not checked in yet, and Rowan Pike's mask needs fixing before his gear passes. The longsword division keeps the event's corners (red and blue unless you change them) with a shield logo. The women's division fights in black and white with a flower logo. Both logos are invented for the try-out. The eleven matches already on the rings were added by hand for scoring straight away. They count towards no pool and no bracket.

1. On the desk, press **Check-in and gear**. Type "osc", press **Check in** for Oscar Whitlow, then **Passed** under his gear. Type "rowan" and press **Passed** for his gear too (or **Needs fixing** to see the note). Go back to the desk.
2. Under "Try it with a made-up tournament", press **Run Try-it longsword**. The division's page opens. Under **Pools**, leave "2" pools and press **Show the draw**. If you skipped step 1, the draw has six people and says who was left out and why. Look at it: no pool has two people from the same club. Press **Draw again** for a different draw, or **Accept this draw**.
3. Press **Put the pool matches on the rings**. Pool A goes on ring 1 and Pool B on ring 2, after the matches already there. Open **Day planner** from the desk to see them with rough times.
4. Score a pool match on a ring if you like (the scorekeeper says "Pool A" at the top), then press **Fill in the rest of this pool with made-up results** under each pool. That button exists only in the made-up tournament.
5. Under **Who advances**, read the seeding order and how the cut was made. If people are level, the page says so and offers **Draw lots** (this rule set's last resort) or **Add tie-break matches**. Pick the ring or rings for the bracket and press **Confirm who advances and make the bracket**.
6. Score the semi-finals on their rings. Let one run out of time level to see **Level at time. Go to sudden death**. When both are confirmed, the bronze match and the final appear by themselves. Score those too.
7. The placings appear under **Placings and results**. Press **Mark this division final**, then **Download the results (.csv)**.

The overview screen and the live page follow along: pool tables while the pools are on, then the bracket, then the placings.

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

Those figures are from the first version, with one ring. They have not been taken again with several rings. Two figures from this version: the container used about 175 MB of memory just after the scripted pass described under [What was tested](#what-was-tested), and after a try-out with three rings scored by hand, ten rings set up and about thirty matches listed, the data file was 190 KB.

Not measured: memory and processor use with several rings, a full day of matches, a hall full of phones on the live page, or a Raspberry Pi. The reference server for this project is a small office PC with 8 GB of memory, which is far more than the figures above.

**Browsers:** current Chrome (including Chromium on a Raspberry Pi) and Firefox, on a computer. Tablets, phones used as scorekeepers, and the browsers built into TVs are not supported or tested. The pages do fit a phone screen for reading.

## Running a ring

A ring is always two separate pages on two separate screens.

- **Scorekeeper:** `http://<server>:3400/start` on the screen at the table. It asks for the event code, then which ring it is. It remembers, so a restart goes straight back to the same ring.
- **Scoreboard:** `http://<server>:3400/ring/1/board` (change the number for other rings) on the screen facing the fighters. It needs no clicks after it loads, shows "Reconnecting" if it loses the server, and recovers by itself.

The **event code** is on the organiser desk. A screen cannot record scores until it has entered the code, so a spectator who finds the address cannot change a score. Scoreboards need no code: they only show.

The organiser desk lists every screen that has entered the code, which ring it claims, and whether it is connected. It warns when two screens claim the same ring.

## Several rings at once

Set the number of rings under **Event settings** on the desk (up to 12). Every ring then has its own start-up button, its own list of matches, its own scorekeeper and its own scoreboard. What one ring does never changes another ring's score.

- **Each ring at a glance.** Under **Ring screens**, the desk has a row for every ring: whether its screen is connected, the match that is on now (or the one that will start next), and how many are waiting.
- **Moving matches.** Under **Matches**, a waiting match has **Up** and **Down** buttons and a **Move to ring** list. A moved match goes to the end of the other ring's list. A match that is on now stays where it is, and so does one with a final call out.
- **One person, one match at a time.** A person is stored once however many divisions they enter, so the app knows when the same fighter is wanted on two rings. A match cannot start while one of its fighters is in a match on another ring that has started and not finished.
- **Skipped because busy.** When the next match on a ring needs a fighter who is busy, the scorekeeper sees it in plain words ("Waiting for Marit Solberg, fighting on ring 1") and is shown the next match on that ring that can start now. The skipped match keeps its place in the list and comes back by itself as soon as both of its fighters are free. If the ring has already started the other match, that one is finished first.
- **Nothing on the ring can start.** If every waiting match needs a busy fighter, the scorekeeper and the scoreboard say who they are waiting for.

### Rest between fights

- **The event's rest time** is under **Event settings** on the desk: "Rest between a person's fights, in minutes". A new event starts with 5. 0 turns it off. An event from an earlier version has it off until you set it.
- **A ring passes over a match whose fighter finished another match less than that long ago**, the same way it passes over a busy fighter, and comes back to it by itself when the rest is over. Only a match that was really fought counts: a forfeit before the start gives nobody rest.
- **Everyone says so in plain words.** The scorekeeper: "Marit Solberg is resting until 10:42" in its own clock. The desk, the planner and the scoreboard: "Waiting for Marit Solberg, resting between fights". The live page says the same, without the time.
- **Rest is never a reason to refuse a match.** A scorekeeper that starts a resting match anyway is not stopped. **Put on now**, beside a waiting match on the desk or the planner, makes it the next match on its ring and lets it start rested or not. A fighter who is in a match on another ring still holds it up.
- **With no connection** the scorekeeper still knows when a rest ends, because it was sent the time, so the match comes back by itself.

### One computer, several rings

A ring station is one ring. Choosing a ring on the start-up screen replaces whatever that screen was before. The links on the desk that say **Scorekeeper on this computer** work differently: each one adds its ring, so the organiser's computer can score several rings in several browser windows. That is meant for trying the app out, and for covering a ring whose station has failed. The desk then lists that one screen with every ring it holds.

## The overview screen

Open `http://<server>:3400/overview` on a TV away from the rings, or choose **Overview screen** on any ring screen's start-up page. It needs no code and no clicks.

- **It fits itself to what is busy.** It shows every ring that has a match on or waiting. One to three rings share a single row of large panels. Four make two by two, five or six make three by two, and seven to nine make three by three. More than nine are split evenly over two pages.
- **Each panel** has the ring number, the division, both fighters in their colours, the score, the clock, and whether the clock is running, stopped, or the match is paused for a medical hold.
- **A ring between matches** shows the result just finished and who is next.
- **A ring whose screen has gone quiet** shows "Not connected" in place of its score, so nobody reads a stale score as the current one. If the overview itself loses the server it says "Reconnecting", shows every running match as not connected, and carries on by itself when the server is back.
- **It turns its own pages.** After the rings comes an "Up next" page with the next few matches on each ring, then the rings again. How long each page stays up is **Overview screen: seconds on each page** under **Event settings** (12 seconds unless you change it). Every overview screen turns the page at the same moment.
- **Announcements** run along the bottom: "Final call: Kaveh Darzi to ring 3" with its countdown, and the winner of a match for about fifteen seconds after the result is confirmed. With more than one thing to say, they take turns.

- **Pool tables and brackets** join the rotation after the rings and "Up next", for every division whose pools are drawn or whose bracket is made: up to four pool tables on a page (two when a pool has more than six people), then the bracket in place of the pools once it is made. A division marked final stays in the rotation for ten minutes with its first three places, then drops out.
- **Brackets in sections you can read across a hall.** A bracket of eight fits one page. A bigger one is shown in sections of at most four first-round matches, each followed for as long as its matches stay inside it, then a page with the closing rounds. When the bracket is shared by several rings, each ring's part is a section ("Open longsword bracket, ring 2"). On one ring it is cut into halves, quarters and so on. Names came out 53 pixels high on a ring's part on a 1080p TV. A page holds at most four matches in a column, so no page is much smaller.
- **Scorecards.** When a result is confirmed, every overview screen showing that ring or that division pops up the match's scorecard: both fighters in their corner colours, the score, the winner, how it ended ("Sudden death", "Forfeit", "Winning lead"), and the division and stage. Several at once wait their turn. While the screen is showing a match under way, a card never covers it for longer than one card's time: the screen stays clear for that long before the next card. A result only pops up within a minute of being confirmed, so a screen switched on later does not replay old ones. How long a card stays up is **Overview screen: seconds a scorecard stays up** under **Event settings** (8 unless you change it, 0 turns scorecards off).

### Telling each overview screen what to show

An overview screen that was set up from the start-up page ("Overview screen") is listed on the desk under **Ring screens**, with what it shows now. Choose for each one, with no keyboard at the TV:

- **Everything, in turn** (what every screen does until told otherwise).
- **Chosen rings only:** their live panels, what is up next on them, the pools fought on them, the parts of a bracket they run, and only their final calls, winners and scorecards.
- **Chosen divisions' pools and brackets:** only those pages, and only those divisions' announcements and scorecards.
- **One part of a bracket, all the time:** for example one ring's part, or the closing rounds. Until that part exists, the screen shows the division's own pages.

The screen picks the change up within about four seconds. A screen opened straight at `/overview`, with no start-up, has no setting and shows everything.

## The live page for phones

`http://<server>:3400/live` is for spectators and fighters. The desk shows the address under **Screens for everyone** so you can put it on a poster.

- **On now:** every ring's current match and score.
- **Up next:** the matches waiting on each ring, in order.
- **Finished:** every confirmed result with its score, newest first. Tap one to open its scorecard: how it ended and every exchange that counted, in order, with the clock reading for each, in the division's corner names. An exchange that was taken back is left out, and nothing private is shown.
- **Pools and brackets:** every division with pools or a bracket, folded away until tapped: its placings (marked provisional until the organiser marks the division final), its bracket round by round, and its pool tables.
- **Find a fighter:** type part of a name or a club and pick the person. The page then shows their place in their pool with the pool's table, their path through the bracket in plain words ("Semi-final: beat Rowan Pike 7 to 3", "Final: waits for the winner of semi-final 2"), their placing, and their matches across every ring: on now, still to fight, and finished. The phone remembers who was picked.
- **No start times.** A waiting match says "3 matches before this one on ring 1", never a clock time, because fights overrun.
- **Final calls** show at the top, and a fighter who is being called sees "Final call: go to ring 2 now" on their own match.

It only reads. It has no buttons that change anything and needs no sign-in. It asks the server for news every five seconds and stops asking while the phone's screen is off. The overview and the live page read the same small address, which the server works out at most once a second however many phones ask, and a phone that already has the latest picture is told "nothing new" instead of being sent it again.

Phones that join a Wi-Fi network with no internet often warn about it, and some quietly go back to mobile data, which cannot reach a server in the hall. Say so on the poster: "Scores only. Stay connected when your phone asks."

## A fighter who is not here

- The scorekeeper taps **Not here** beside the name, before the match has started.
- A **final call** starts. The scorekeeper's screen counts down, the ring's own scoreboard shows it, and "Final call: <name> to ring N" appears on the overview screens and on the live page.
- If the fighter arrives, the scorekeeper taps **<name> is here: cancel the call** and starts the match as usual.
- When the call runs out, **Give the match as a forfeit** becomes available. The scorekeeper confirms, and the opponent is given the win. It is never given automatically: until the scorekeeper confirms, the match is simply still waiting.
- **Nobody loses a match for being where the schedule sent them.** A call is never made, and a forfeit is never accepted, for a fighter who is in a match on another ring. The screen says where they are instead.

How long the call lasts is the rule set's `noShow.callSeconds` setting. The bundled rule set gives 60 seconds. With "no set time" the call still goes out and the scorekeeper can confirm the forfeit when the referee says so.

The call is part of the match record, like every other entry, so every screen agrees about it, it survives a page reload or a restart of the server, and a call made while the ring was offline is sent when the connection returns.

### Running a ring without a Pi

- **A laptop with a TV as a second screen.** Open the scorekeeper on the laptop, press **Open the scoreboard in a new window**, drag that window onto the TV, and press **Full screen** on it.
- **Two computers.** One at the table showing the scorekeeper, one plugged into the TV showing the scoreboard.

Both in Chrome or Firefox. Tablets and TV browsers are not supported or tested.

### Finding the server

Ring screens never have an address typed into the app: every page talks to whichever server it was loaded from. Nothing in the code names a host.

You type the server's address into each ring screen's browser once (for example `http://192.168.1.20:3400/start`). The [setup guide](docs/setup/2-server.md) shows how to give the server the name `openring.local` so nobody types a number at an event. A ready-made Raspberry Pi image for ring stations and an install script for the server are planned; neither exists yet, and the guide's Raspberry Pi steps have not been tried on a Pi.

### When the connection drops

The scorekeeper screen keeps working. It shows **Offline** and how many entries are waiting, keeps the clock running, lets you finish a match and start the next, and sends everything in order when the connection returns. Entries are saved on the device as they are made, so they survive the page being reloaded or the browser being restarted.

Two honest limits:

- If the page is reloaded **while** the server cannot be reached, the browser shows its own error page until the connection is back. Nothing entered is lost: open the page again once the server is reachable and the waiting entries are sent.
- Entries are saved in the browser's own storage on that device. Do not use a private or incognito window for scoring, and do not clear the browser's site data during an event.

Keep a paper score sheet at every table anyway.

## Running a division: pools and a bracket

Every division has a page of its own: on the desk, under **Divisions**, press **Pools and bracket** beside it. Everything for the division is there, from the draw to the results file, and the page says in one line what to do next.

### Format

- **Pools only:** everyone in a pool fights everyone else in it. The pool tables decide the placings.
- **Pools, then elimination:** the pools first, then the best go on to a knockout bracket.
- **Elimination only:** a knockout bracket from the start.

Choose the format when you add a division, or on its page until the pools are drawn. With a bracket you also choose the **kind of bracket**, single or double elimination (see [Double elimination](#double-elimination)), whether a single elimination bracket has a **bronze match** (the two beaten semi-finalists fight for third; without it they are both third) and **how many advance**: a number overall (the best across every pool) or a number from each pool. The kind of bracket can change until the bracket is made. Swiss is not built yet. The division's format is stored as plain text so it can be added later without changing the data file.

### Drawing pools

- Choose the number of pools, or about how many people you want in each. Only people entered in the division (not withdrawn) are drawn, and, unless the organiser switches it off on the division's page, only those who are checked in with their gear passed for this division. The draw lists who it left out and why ("Not checked in", "Gear needs fixing: gorget missing"). Pool sizes never differ by more than one.
- **You see the draw before anything is saved.** It says the pool sizes, and any pool where clubmates could not be kept apart.
- **Clubs are spread** across the pools as evenly as possible, unless the organiser switches **Spread clubmates across pools where possible** off on the division's page (it is on unless changed). People with no club are never treated as clubmates. It is best effort and never stops a draw. Switched off, the draw is seeded and otherwise random, and says nothing about clubmates. Changing the switch only changes the next draw, never pools already accepted.
- **Seed numbers** are optional, on the division's page before the draw: 1 is the strongest. Seeded people go in first, strongest first, in a snake (pools A, B, C, then C, B, A), which keeps the strongest apart. Everyone else is drawn at random around them.
- **Each draw has a draw number.** The same people, the same number of pools and the same draw number always give the same draw, so "Draw again" gives a new one and "Show that draw" brings back one you saw before.
- **Until the first pool match starts** you can move a person to another pool, draw again, or discard the pools. After that the pools are locked, and the page says why: results already depend on who is in which pool. A final call counts as a start.

### Pool matches

**Put the pool matches on the rings** makes every pairing in each pool exactly once and adds them to the end of the pool's ring, in round order. Each pool has its own ring, chosen on the page (the day planner comes later). Inside a pool the order spaces each fighter's matches out: in pools of five or more nobody fights twice in a row, and in pools of three or four only as often as the size makes unavoidable. Red and blue are shared out so nobody is red more than once oftener than blue. Pools that share a ring take turns round by round. Pool matches are scored at the rings like any other match, and the scorekeeper and scoreboard say "Pool B".

### Pool tables

How a pool is ranked is part of the **rule set**, not the program: an ordered list of things to compare, each with a label and a one-line description in the settings catalogue. The first one that differs decides, and the next is only used for people the earlier ones leave level.

| Ranked by | What it means |
| --- | --- |
| Wins | More wins is higher. |
| Wins minus losses | Wins less losses. A draw counts for neither. |
| Match points | Set points for a win, a draw and a loss (part of the rule set), added up. |
| Points scored | More points scored over the pool matches is higher. |
| Points against | Fewer points scored on you is higher. |
| Points difference | Points scored less points against. |
| Fewest doubles | Fewer double hits in your matches is higher. |
| Clean exchanges minus dirty ones | A hit with no afterblow is clean for the fighter who landed it. An afterblow or a double is dirty for both. Clean less dirty. Worked out from the recorded exchanges. |
| Head to head | Only the matches between the people who are level count. |

A rule set can also **average by matches fought**, for pools of different sizes, and names its **last resort** for people still level on everything: a tie-break match, or drawing lots. Neither is ever used by itself: the organiser presses **Draw lots** or **Add tie-break matches**, and the table then says "Placed by drawing lots" or "Placed by a tie-break match". People still level share a place ("2="). Tie-break matches are **sudden death matches** unless the organiser unticks that box: the scorekeeper presses **Start sudden death** and the first clean exchange wins. A full tie-break match that ends level at time goes to sudden death like a bracket match.

How results count: **a forfeit** is a win and a loss with no points for either; **a match a fighter could not continue** counts as its recorded winner decides, with the points as they stood; **both fighters lose** is a loss for each.

### Who advances

When every pool match has a confirmed result, the division's page shows the overall standings, who goes through in seeding order, and **how the cut was made** in plain words ("Overall: Tobias Achterberg goes through ahead of Aldous Venn on wins minus losses (1 against -1)."). If people are level across the cut, or level among those going through so their seeding is open, it says so and waits for the organiser to settle it. Nothing advances until the organiser presses **Confirm who advances and make the bracket**. If the standings change while the page is open, the confirmation is refused and the page asks you to look again.

Seeding: with a number overall, the overall standings. With a number from each pool, every pool winner first, then every runner up, and so on, each group in the order of the overall standings.

The bracket can be **taken back** until one of its matches starts, for example to correct a pool result. A pool match cannot be reopened while the bracket stands.

### The bracket

- **Standard seeding:** first against last, second against second to last, with the top seeds apart until the latest round. When the number is not 2, 4, 8, 16 and so on, the top seeds get byes.
- **People from the same pool** are kept apart in the first round where the seeding allows: the lower seed of such a match swaps with the nearest lower seed of another first-round match. Only people already fighting in the first round are moved, so who gets a bye never changes. When no swap works, the page says so. This is the switch **Keep people from the same pool apart in the bracket's first round** on the division's page, on unless changed. Switched off, the bracket is the plain seeding. Changing it only changes the next bracket, never one already made.
- **Several rings.** Pick one ring for the bracket, or several. Until you choose, the page offers the ring or rings with the shortest queue at that moment (several when they are equally quiet), rather than always ring 1. What it offers is what the bracket is made with. With several, the first round is cut top to bottom into one part per ring, as evenly as it goes (16 people over three rings: three, three and two first-round matches). Each ring runs its own part: a later match whose two fighters both came from one ring's part stays on that ring, and a match that joins two parts goes to the **ring for the closing matches**, as do the final and the bronze match. The closing ring is the first chosen ring unless you pick another. The choice is saved as you make it. Once the bracket is made, a change only affects matches made after it. A fighter is only ever in one part at a time, so the rule that nobody is in two live matches holds as before, and is still checked at every ring.
- **Winners move on by themselves.** As each bracket result is confirmed, the next match is made as soon as both of its fighters are known, and added to the end of the bracket's ring. A forfeit or a "could not continue" result moves the recorded winner on. The bronze match is listed before the final.
- **A bracket match needs a winner.** The scorekeeper cannot confirm one level: when time runs out level it goes to sudden death (see [Sudden death](#sudden-death)), or, with a rule set that has none, the referee puts time back. If a level result is confirmed anyway (for example after an organiser's reopen), nobody moves on from it and the page says so.
- **Reopening** a confirmed bracket match is allowed only while the match its winner went on to has not started. That following match is taken off the list, which takes the wrongly advanced fighter back out. It is made again when the reopened match is confirmed.

### Double elimination

Choose **Double elimination** under "Kind of bracket" on the division's page, before the bracket is made. In the made-up tournament, the division page has a **Try double elimination** button for this.

- **Two brackets.** The winners bracket is seeded and drawn like a single elimination bracket, byes and all. A fighter's first loss sends them to the **losers bracket**. A second loss puts them out.
- **Who drops where.** Losers round 1 pairs the losers of the first round: the losers of matches 1 and 2 meet, then 3 and 4. After that each even losers round takes the winners of the round before, and the losers of the next winners round drop in against them, while each odd round pairs the winners of the round before. The drop order alternates (reversed, then the halves swapped, then reversed again), so that a fighter does not meet the person who just beat them straight away where that can be helped. A bracket of N places has 2 x (log2 N minus 1) losers rounds: 4 for a bracket of 8.
- **Byes** work for any number from 3 up: a place nobody can ever reach (both its feeders were byes) is shown as "No match here", and the one person due in a place whose other side is empty goes straight on.
- **The grand final** is the winners bracket champion against the losers bracket champion. With **Bracket reset** ticked (the usual choice, and the default), if the losers bracket champion wins it, both have lost once, so a **second grand final** decides it. Unticked, the grand final decides it. The switch can change until the grand final is listed.
- **No bronze match.** Third is the loser of the losers final.
- **Every match needs a winner**, so every one of them goes to sudden death when level at time, as a single elimination bracket match does.
- **Winners move on and losers drop down by themselves** as each result is confirmed. **Reopening** a match takes off every match that rested on its result (the winner's next match and the loser's drop-in match, and for the grand final its second match), as long as none of them has started. They are made again when the result is confirmed again.
- **Rings.** The winners bracket uses the chosen rings by section, as above. The losers bracket is cut into the same sections by the first-round matches its people came from: losers round 1 stays on the ring of the two first-round matches it takes its losers from, and a later losers match stays on a ring while the losers matches feeding it came from that ring's part. A losers match that joins two parts, the late losers rounds (those with a single match, the losers final among them), the winners final, the grand final and its second match go to the closing ring. A fighter is in one bracket at a time, so they are only ever due in one match at once.
- **On the screens** each match is named by its part: "Winners quarter-final", "Losers round 2", "Losers final", "Grand final", "Grand final, second match", on the scorekeeper, the scoreboard, the on deck lines, the overview and its scorecards, the desk and the live page. The division page and the live page show the winners bracket, the losers bracket and the grand final one after another, and Find a fighter follows a person through both brackets. On the overview each is its own page (or pages, for a big bracket), and a screen can be fixed on one of them.
- **Placings:** first and second from the grand final, third the loser of the losers final, then everyone else by the losers round they went out in, later rounds first, and inside a round by bracket seed.
- **The results file** names the format "Double elimination only" or "Pools, then double elimination", and its last column, "bracket part", says winners, losers, grand final or grand final, second match for each bracket match.

### Placings

Once the division's last match is confirmed: first, second, third and fourth (two thirds when there is no bronze match), then everyone else who was in the bracket by the round they went out in, then everyone who did not reach the bracket in the order of the overall pool standings. A division with pools only takes its placings straight from the pool tables. The placings are shown as **provisional** until the organiser presses **Mark this division final** (which can be taken back). A final division's results cannot be reopened until "final" is taken back.

### Results as a file

**Download the results (.csv)** on the division's page gives one file with three parts (its columns are named after the division's corners, see [Colours and logos](#colours-and-logos)): the placings, the pool tables (every number behind the ranking), and every pool and bracket match with its stage, ring, both fighters and clubs, the score, the result, how it ended (as a code and in words), start and finish times, the rule set, and each fighter's HEMA Ratings id and consent. Private notes are never in it. The HEMA Ratings layout is later work, and can be made from this file.

## Colours and logos

On the desk, under **Colours and logos**.

- **The two corners.** Each has a name and a colour: "Red" and "Blue" in the colours the screens have always used, until you change them. Pick a ready-made pair (red and blue, black and white, yellow and blue, orange and blue, green and purple) or set your own names and colours with the colour picker. Every pair offered is checked to read on a TV and to stay easy to tell apart for the common kinds of colour blindness.
- **Warnings, not refusals.** The desk says in plain words when two colours look alike, when they may look alike to people who are colour blind (red with green is the usual problem), or when a colour is a mid tone where neither black nor white writing stands out. It still saves them. Writing on each colour is made white or black, whichever reads better, and a colour as dark as the screens' background gets a light edge so it still shows as a box. Two corners with the same name are refused, because nobody could tell from the words which side is meant.
- **Everywhere the corners show.** The scorekeeper ("Gold scored", "Penalty against Silver"), the scoreboard, the overview, the live page, the division page and the desk all use the names and colours, and so do the words for each exchange and each result ("Rowan Pike (Gold) wins by a 7 point lead"). The scoring record itself always says red for the first corner and blue for the second, so changing the look never changes a score or an old result.
- **The results file** names its columns after the corners ("gold score", "silver club") when they are not red and blue, and says at the top which corner is which in the data file.
- **A logo** for the event: a PNG, JPEG, WebP or SVG file up to 1 MB. It is kept inside the data file, so a backup carries it and it shows with no internet. It shows small at the top of each scoreboard (above the scores, never over them), in the overview's and the live page's headers, and on the desk. An SVG file with a script in it, or one that loads anything from elsewhere, is refused with the reason.
- **A division's own look.** A division can have its own corners, its own logo, both or neither. Whatever it does not set comes from the event. The overview shows a division's own logo beside its name on that ring's panel.
- **Saved looks.** Save the event's or a division's look (corners and logo) under a name, such as "Club open look", and put it on the event or any division later. Rename or delete it. A saved look is a copy: changing or deleting it later changes nothing that already uses it. **Export** downloads a look as a small file with its logo inside, and **Import a look file** adds one on another event's server.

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
| `checked_in` | no | `yes` or `no`: whether they are checked in at the door. |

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
- **A blank optional cell leaves the saved value alone.** A blank division cell means not entered: removing a mark withdraws the person from that division (the entry is kept, marked withdrawn), as long as they have not been drawn yet.
- **Likely duplicates are flagged, not merged.** "Rob Pike" and "Robert Pike" at the same club are shown to you to decide.
- **Reversible.** **Download the current list** gives everyone back in the same layout.
- **Check-in travels in the file; the gear check does not.** A sign-in sheet can be imported to check people in (a blank cell leaves it alone, and someone who has already fought stays checked in). The gear check is done at the door, for each weapon, by looking at the kit, and a cell in a spreadsheet cannot stand in for that, so it is not in the file.
- **A person who has been drawn** into a pool or a bracket is not withdrawn by removing their mark: the preview says so. Withdraw them on the division's page.

A person is stored once however many divisions they enter. That is what will let a later version schedule rings without wanting one person in two places.

## Check-in and gear

On the desk, press **Check-in and gear** (`/desk/check-in`). It is made for a phone or a laptop at the door, and needs the organiser sign-in.

- **Find a person** by typing part of a name or a club. **Not checked in** and **Gear to check** list only those.
- **Check in** is one tap. It can be undone until the person's first match starts; after that they stay checked in.
- **Gear is checked for each division** the person is entered in, because each weapon has its own kit. Tap **Show the checklist** to read it out, then **Passed**, **Needs fixing** or **Not yet**. **Needs fixing** asks what to fix: tap items from the checklist or write a short note. The note shows at the door and on the division's page, never on a public screen.
- **The checklist** is a division setting, edited on the division's page under **Check-in and gear**, one line each. Until it is changed it is the standard list: mask with a back of head cover, jacket, gloves, gorget, knee protection, elbow protection, groin protection, and the weapon checked. It is a division setting rather than part of the rule set because the same rules are fought with different kit.
- **Counts** for each division (entered, checked in, gear passed) are at the top of the check-in page and beside each division on the desk.
- **The draw.** The division's page has the switch **Only people who are checked in with their gear passed go into the draw** (on unless changed). Off, everyone entered is drawn as in earlier versions. It also applies to the seeding of a division with no pools.

## Withdrawals

On the division's page, under **Withdrawals**, choose the person, why (injury, left the event, disqualified or other) and an optional note, and confirm. Nothing happens to anyone's matches until you confirm. The reason and the note are for the organiser only: the live page, the overview and the results file say "Withdrawn" and nothing more. The page says what will happen before you confirm:

- **Before the draw:** they are simply not drawn.
- **After the draw, before their pool matches are done:** choose **Forfeit their remaining pool matches** (the usual choice: each opponent is given the win, counted as the rule set counts a forfeit, and results already fought stay in the tables) or **Set aside all their pool results** (their matches are left out of every table, as if they had never been in the pool, and the ones not fought are taken off the rings).
- **After the pools, before the bracket is made:** their results stay, and they do not go through: the next person in the standings moves up. A page that was showing the old list is asked to look again before confirming.
- **In a bracket, single or double elimination:** every match they would still fight is given to the opponent as a forfeit as soon as it is made, so the opponent goes through. In double elimination that covers both brackets: a forfeit in the winners bracket drops them to the losers bracket, where the next match is a forfeit too. If no bracket match has started yet, you can instead **take the bracket back**, so the next person in the standings moves up, and confirm the bracket again.
- **Someone in a match that has started** is not withdrawn here: finish that match at the ring first (a medical hold, then "could not continue").
- **Placings:** a withdrawn person keeps the place their results earn, forfeits included, marked "Withdrawn". Someone whose pool results were set aside has no results, so they have no place: the live page lists them as withdrawn and the results file lists them after the placings with no place.
- **Taking it back:** **Take back the withdrawal** works while none of the matches it changed has been fought since. Each forfeit is reopened (refused if a match that rested on it has started) and each match taken off is put back at the end of its ring's list. If the bracket was made after the withdrawal without them, take the bracket back first.
- **The people file** never withdraws someone who has been drawn into a pool or a bracket: removing their mark is reported in the preview instead, pointing here.

## The day planner

On the desk, press **Day planner** (`/desk/planner`).

- **Every ring's list as a timeline**, in the order the ring will take its matches, each with a rough start time and length. On a computer the rings sit side by side; on a phone, one under the other.
- **The times are a guess**, worked out the way the rings really choose: a ring passes over a match whose fighter is due on another ring or resting, and comes back to it. Each match is planned at its division's **minutes per match** (4 unless changed on the division's page, including getting the next pair on). Once matches in the division have finished, it learns from them: their average length from the clock starting to the result, plus a minute to change over, with the starting guess counted as two matches so one odd match does not swing it.
- **Predicted bracket matches.** A bracket match only exists once both fighters are known. The ones still to come are shown, dashed and marked "Predicted", on the ring the bracket will put them on, after the matches they wait for, with "Winner of semi-final 1" in place of a name. In double elimination this includes the losers bracket drop-ins, the grand final and its second match ("If needed").
- **People in more than one division:** each with where and when every match of theirs is due, and a warning when one person is due on two rings less than 10 minutes apart. A ring never starts a match while one of its fighters is on another ring, so a warning means a wait, not a clash.
- **Moving matches:** **Up**, **Down**, **Move to ring** and **Put on now**, the same as the desk's list. On a computer a waiting match can also be dragged onto another ring. The live page still never shows times.

## Connecting to a club website

A club website that implements the scoring link (version 1, written down in [`docs/website-link/SCORING-LINK-v1.md`](docs/website-link/SCORING-LINK-v1.md)) can be linked to the event. **The link is optional.** It is off until an organiser sets it up, and everything in the hall works the same with it off, with the website down, or with no internet at all. The server always calls the website; the website never calls the hall.

On the desk, under **Website link**:

- **Settings.** The website's address (for example `https://club.example`), the **access code** an administrator made on the website for this tournament, and how often to send (every 15 seconds unless changed). The code is kept in the data file like a password: once saved it is never shown again, only "A code is saved". Paste a new one to replace it.
- **Test the link** reads the tournament from the website and says what happened in plain words: "Connected to" the website's name for it, the code was not accepted, the website could not be reached, or the address does not answer as a scoring link version 1.
- **Fetch entrants** reads the website's divisions and entrants and shows what would change before anything is saved, the way the people file does: who would be added or changed, new entries and withdrawals per division, places still being paid for, and anything the organiser should know. Each website division is put in a division here (one with the same name is suggested), made as a new division, or left out. Only linked divisions have their results sent.
  - **People are matched** by the website's own id, kept on the person, so a second fetch updates them instead of adding them twice. The first time, someone already here is found by name and club, the same way the people file finds them.
  - **Statuses:** confirmed is entered. A place held while somebody pays is shown, and entered only if you tick it. Withdrawn is withdrawn, unless the person has already been drawn into a pool or a bracket: then the preview says so and you withdraw them on the division's page, where their matches are dealt with.
  - **New people** start not checked in (unless the website says they are) and with their gear not checked yet. Their HEMA Ratings id, consent and photo request come from the website and stay up to date by themselves (the website's list is checked about once a minute, asking only whether it changed). The id is kept for the results file and the organiser, never shown publicly or sent anywhere.
  - **Check-in** goes both ways: a check-in at the door is sent to the website, and a check-in made on the website is taken here, unless the door changed it meanwhile. Someone who has fought stays checked in.
- **Results out.** While the link is on, the server sends what changed every few seconds, in the background, inside the app itself: rings and what is on them, every match with its score (live, then final), pool tables as ranked here, brackets (a double elimination bracket as its winners bracket, losers bracket and grand final), placings, and whether each division and the whole event is final. A division is final on the website when you press **Mark this division final**, and the whole tournament when every linked division is. Placings shown before that can still change, for example when a withdrawal is taken back.
- **When the website cannot be reached**, nothing stops. The desk says so in plain words, and the server tries again later, waiting longer each time (up to 10 minutes) and as long as the website asks when it says it has had too many requests. When it gets through, it first asks the website what it already holds, then sends everything still waiting. Every change carries a number that only goes up and is kept in the data file, so a restart, a repeated send or a late one can never put an older score on the website.
- **Status:** last successful send, how many changes are waiting, the last problem, anything the website refused, and **Send now**.

**What never leaves the hall:** private notes about an injury, reasons written against a penalty or a clock change, why someone withdrew and the note with it, gear checks and gear notes, HEMA Ratings ids and consent, photo requests, the event code, and the access code itself (it travels only as the request's sign-in, never in an address, a log, a message or a file). People who came from the website are only ever pointed at by the website's own id: their names are not sent back. Someone added here, who has no website entry, is sent with their name and club only. A withdrawn person shows as "Withdrawn", never with the reason.

**What the link cannot carry yet**, because the agreement has no place for it: the corner names and colours, the logos, which part of a double elimination bracket a match feeds, a structured "sudden death" or "referee's decision" ending (it is sent as a note under the score), "both fighters lost", and who withdrew from a pool table. Those are listed for the website's owners to consider for a later version.

### Trying it with a made-up website

`node scripts/fake-website.mjs` starts a small made-up club website on `http://127.0.0.1:3401` that keeps everything in memory and checks everything it is sent against the agreement. On the desk, use the address `http://127.0.0.1:3401` and the access code it prints. Its tournament has a division called "Try-it longsword", which matches the made-up tournament's division by name. It is for trying the link out only: it never contacts anything.

## Rule sets

A rule set is a file of settings: what each kind of hit scores, how afterblows, doubles, ring-outs and penalties work, how a match ends, and what happens on a tie. Scoring is driven entirely by that file.

The app ships with two. The first is **Priority targets longsword**, in [`rulesets/priority-targets-longsword.json`](rulesets/priority-targets-longsword.json). It is modelled on the published Battle Born VI (2026) longsword rules: a high priority hit scores 3, a low priority hit 1, a clean disarm 3, a ring-out gives the opponent 1, one afterblow is compared by priority, penalties go warning, 1 point, 3 points, and a match ends at 120 seconds or on a 7 point lead. Check an organiser's current rules before relying on it. Three things in it are this project's assumptions, not confirmed from the published rules: penalty points go to the opponent, the clock runs until the scorekeeper stops it, and a fighter has 60 seconds to appear after a final call.

It ranks pools by **wins minus losses, then clean exchanges minus dirty ones**, as the Battle Born column of the design describes, and settles anything still level by drawing lots.

The second is **Fixed afterblow longsword**, in [`rulesets/fixed-afterblow-longsword.json`](rulesets/fixed-afterblow-longsword.json): first to 7 points or 90 seconds, a pool match level at time plays on until the next point and a bracket or tie-break match goes to sudden death, an afterblow takes 1 point off the first hit, a double scores nothing, a 1 point white card and escalating safety cards. Its pools are ranked by an **indicator**: wins, then points difference, then fewest doubles, with a tie-break match as the last resort. It is in the style of events that fence with a fixed cost for the afterblow, not a copy of any one event's rules.

The priority targets rule set is now **version 4**, and the fixed afterblow one **version 2**: both added sudden death for matches that need a winner (rule set file format 3). Version 2 of priority targets added the 60 second final call, and version 3 added how pools are ranked. A rule set file from before sudden death existed has none, so it behaves as it always did. A data file from an earlier version keeps its older versions beside the new one, and its divisions and matches stay on them until you choose the newer version for a division on the desk. A rule set saved before rankings existed (file format 1) is ranked the usual way: wins, then points difference, then points scored, then head to head, then lots.

To change the rules today: export the rule set from the organiser desk, edit the file in a text editor, raise its `version` number, and import it. The app checks the file and explains problems in plain words, including contradictions such as a points cap lower than the biggest single hit. Each match remembers the exact version it was fought under, so a later version never changes an old result. A form for editing rule sets in the browser is planned and not built.

### How much the scorekeeper records

Referees do not all call a hit the same way, so each division chooses how much is entered for a hit:

- **Points only:** fighter, then the points.
- **The call** (the default for the bundled rule set): fighter, then the category, such as High or Low.
- **The target:** fighter, then what was hit.

The points are the same at every level, because the rule set maps a target to its category and a category to its points. Only what was actually entered is stored, and the scoreboard words the exchange from that: "Red: 3 points", "Red: high priority, 3 points" or "Red: hit to the head, 3 points". At the quicker levels the scorekeeper can still add the detail to one exchange when wanted.

## Sudden death

A match that needs a winner (a bracket match, the bronze match or a tie-break match) can be level when time runs out. What happens then is the rule set's **sudden death** setting. Both bundled rule sets use sudden death. Pool matches are not affected: they may end level, as the rule set's "level scores" setting says.

- The scorekeeper sees **Level at time. Go to sudden death** and presses **Go to sudden death** when the referee says so. That is an entry in the match record like any other: it can be taken back with **Undo**, it survives a reload, and one made while the ring was offline is sent once the connection is back.
- **The first clean exchange wins:** a hit with no afterblow. A double or an afterblow exchange scores nothing and the match goes on. A ring-out or a penalty point that puts one fighter ahead decides it too. The winning hit adds its points, so a sudden death win at 1 all on a 3 point hit shows 4 to 1.
- **The clock** has no time limit in sudden death unless the rule set gives one (`suddenDeath.timeLimitSeconds`). With none, the clock counts up from where sudden death began, so the scoreboard shows how long it has gone on.
- **A doubles limit** can be set (`suddenDeath.doublesLimit`, none unless set). When it is reached, or sudden death's own time runs out, sudden death stops and **the referee decides the winner**. The scorekeeper taps the winner and confirms. The result says "wins on the referee's decision after sudden death". This was chosen over "both fighters lose" because a bracket needs someone to go through.
- The scoreboard shows **Sudden death, the first clean hit wins** in large type over the scores, and the overview's ring panel says "Sudden death".
- The result is confirmed the same two-step way as any result.

## How a match can end

- **As the rules decide:** on a lead, a points cap or time. Time running out does not make a match final: the scorekeeper confirms the result, and until then the clock can be put back and the match carried on.
- **In sudden death:** see [Sudden death](#sudden-death), including the referee's decision when sudden death runs its course.
- **Forfeit:** "Not here" beside a fighter before the match starts, then confirmed by the scorekeeper once the final call has run out. See [A fighter who is not here](#a-fighter-who-is-not-here).
- **Could not continue:** from a medical hold. Who wins is a rule set setting: the referee decides (the default), the fighter who can continue, or the score as it stood. An optional private note is kept for the organiser and never shown on a scoreboard.
- **Disqualification:** when a penalty step in the rule set says so.

After a result is confirmed, only the organiser can reopen the match, from the desk.

A match cannot be started while one of its fighters is in a match on another ring that has started and not finished. See [Several rings at once](#several-rings-at-once).

## Your data

- Everything is in one file: `data/scoring.db`. The organiser desk has a **Download a backup copy** button. Use it during the event and at the end.
- To put a backup back: stop the app, replace `data/scoring.db` with your copy, start the app.
- `data/secret.key` signs the sign-in cookies. Deleting it signs everyone out and a new one is made.
- The organiser password is stored only as a salted hash. There is no way to recover it. If it is lost, the only way back in today is to start with an empty `data` folder.
- Exchanges are never changed or deleted. An undo is a new entry that points at the one it takes back.
- The app upgrades an older data file by itself when it starts. It makes a copy in `data/backups` first and leaves the file untouched if an upgrade fails. Data files from the first version (one ring), the second version (several rings), the third version (pools and brackets) and the fourth version (colours and logos) all upgrade to this one with their matches, scores, calls, rule sets, people, pools and screens intact: that is covered by tests that use real files written by each version's own code. Data files from the fifth version (sudden death and several rings per bracket), the sixth (double elimination) and the seventh (check-in, withdrawals, the day planner and rest) upgrade the same way. An upgrade from the seventh version or earlier leaves the website link off and not set up, with no division linked and nobody marked as coming from a website. **After an upgrade from the sixth version or earlier, everyone already on the list counts as checked in with their gear passed**, so an event under way is not held up; rest time is off until set; every division draws only checked-in people (which is everyone) and plans 4 minutes a match; and a person withdrawn by an earlier version stays withdrawn with "No reason recorded", and their matches stay as they were. Divisions from an earlier version get the usual format (pools, then elimination, the best 8 overall, a bronze match) with nothing drawn. An event from an earlier version keeps red and blue in the same colours, with no logo. A division from the fourth version keeps its bracket on its one ring and keeps clubmates apart as before, its matches stay on the rule set version they had (with no sudden death), and every overview screen shows everything until told otherwise.
- This is still an early version: the layout of the data file may change again, and carrying data forward is checked one version at a time, not promised for ever.
- Nothing private goes to a public screen. A note about an injury, a reason written against a penalty or a clock change, why someone withdrew, and a gear note are kept for the organiser. The scoreboards, the overview and the live page are never sent them.

## Raspberry Pi 5 as the server

The Docker image builds on a Pi 5 itself. On the Pi, with Docker installed:

```
docker compose up -d
```

The first build takes a good while on a Pi. Nothing in the image is specific to one kind of processor. See [What was tested](#what-was-tested) for how far this has been checked.

To build an arm64 image on a PC instead: `docker buildx build --platform linux/arm64 -t hema-openring:local .`

## What is not built yet

- **Swiss.** The format is stored as plain text so it can be added as a further choice.
- **Seeding the losers bracket by hand** or choosing another drop order. Double elimination uses one standard order.
- **Tiers within a division**, and team scoring.
- **A suggested running order.** The day planner shows where and when people are due and warns about clashes, but it does not reorder the rings by itself. Moving matches is the organiser's choice.
- **Rough times for the public.** The planner has rough times for the organiser. The live page still says how many matches are ahead, never when.
- **A page time per overview screen.** Each screen chooses what it shows, but the page time and the scorecard time are one setting for the whole event.
- **Withdrawing a person from the whole event in one step.** A withdrawal is per division; someone in two divisions is withdrawn from each.
- **Gear checks in the people file**, and a gear checklist inside the rule set file.
- **A forfeit when both fighters are missing**, and a final call for more than one fighter of a match at a time.
- A **HEMA Ratings export**.
- Reading the website's **scoring app CSV** file. The link reads the same data over the internet; with no connection, the people file is the way in.
- A **rule set editor** in the browser, a "try an exchange" panel and a printable rule sheet.
- **Judged solo events** such as cutting.
- The **Raspberry Pi ring-station image**, the server install script, and the `openring.local` name.
- Opening the scorekeeper page with **no connection at all** (see above).
- Changing or resetting the organiser password, and more than one organiser.
- Dragging matches into order within a ring. There are up and down buttons; dragging works between rings on the planner.
- A guest Wi-Fi network for spectators. The live page is ready for one, but setting the network up is outside the app.

## What was tested

This version was checked on one Windows 11 laptop. Nothing below has been tried at a real event.

**Checked in this version (the website link):**

- **No real club website was connected.** Everything below was checked against a made-up website ([`scripts/fake-website.mjs`](scripts/fake-website.mjs)) written from the agreement in [`docs/website-link/SCORING-LINK-v1.md`](docs/website-link/SCORING-LINK-v1.md). It accepts the agreement's own example payload whole (19 accepted, then 19 stale), but it is this project's reading of the agreement, not the website's own code.
- **Unit tests** (`npm test`): 1238 tests. New in this version: the outbox as plain functions (sequence numbers starting at 1 and rising by one per change, never past the largest the website takes, tombstones one higher that keep their division, an object brought back, refused objects left until they change, the order things are sent in, batches of at most 200 and under the size limit, smaller batches after "too large", and catching up with what the website holds after a restart, a restore from an older backup or a lost object), the address an organiser types, what fetching entrants would do (divisions suggested by name, made, chosen or left out, two going into one refused, a link kept or taken away, people found by the website's id or by name and club, renamed, likely duplicates flagged, held places entered only when ticked, withdrawals before and after the draw, someone the organiser withdrew left alone, someone gone from the website's list reported, consent, photo requests and the HEMA Ratings id, and check-in agreed three ways); and against a real data file and the made-up website: Test the link (connected, wrong code, another version, unreachable), the code never sent back to the desk, nothing sent with the link off, the preview and the save, a second fetch updating instead of adding and asking only if the list changed (two "not modified" answers), a held place ticked, a save refused after the list changed, a withdrawal from the website before the draw and refused after it, rings, matches and people added at the desk sent and accepted, nothing sent again when nothing changed, a match's number rising with its live score and its result, pools, bracket places with "Winner of semi-final 1", a bracket taken back sending tombstones and made again one higher, a double elimination bracket as three brackets with byes as empty places and the second grand final, placings changing when a withdrawal is taken back while the division is not final and final only when marked, check-ins both ways, a restart and a restore from an older backup keeping numbers above the website's, four failures in a row waiting 15, 30, 60 and 120 seconds while a pool round is scored as normal and then caught up in one go, "too many requests" with Retry-After, a website with a smaller batch limit, a refused code stopping sends until a new one is saved, the desk's address for the link (sign-in needed, the code never sent back), every outgoing kind against a list of allowed field names and the agreement's shapes, nothing private and no website entrant's name on the wire, the access code in no log, desk data, status, error, results file or public picture, the desk's "list changed" note ignoring check-in marks, and a data file written by the seventh version upgrading with nothing lost and the link off.
- **A scripted pass** (`npm run smoke`) against a fresh production build on this laptop with an empty data folder, run twice: without the made-up website it has 183 checks and says the website link part was skipped, after checking that Test the link says the website cannot be reached and the desk carries on; with `node scripts/fake-website.mjs` running on port 3401 it has 196 checks: the link's settings saved without the code coming back, Test the link, the entrants preview and save, a match played at ring 3 and sent with Send now, the match on the website with its entrant id and score, every kind of object there, the longsword division final there, nothing private and no code there, and the link turned off.
- **By hand in a Chromium browser** (the browser pane of the Claude desktop app) at 375px: the desk's Website link section and the Fetch entrants preview with its division choices, counts, held place and lists. No sideways scrolling and no control under 44px high, measured by script (the checkbox sits in a 48px row). On a phone the division choice boxes cut their longer wording short; the full wording shows when one is opened.
- **Not checked:** a real club website, a real internet connection (slow, dropping or behind a hotspot), a real access code, a website on https, a tournament with hundreds of entrants or thousands of objects, two scoring computers sending to one tournament, and the link set up and used by hand through the browser beyond the screens named above (the actions were made by the tests and the scripted pass).

**Checked in the previous version (check-in and gear, withdrawals, the day planner, rest between fights), and not gone through by hand again:**

- **Unit tests** (`npm test`): 1174 tests. New in this version: rest in the queue rule (a resting fighter passed over like a busy one, back by itself when the rest is over, never holding a started match, still counted on a screen with no connection, ignored with no time given, and the plain words in the device's own clock), rest against a real data file (5 minutes in a new event, the scoreboard, the scorekeeper's picture with the time it ends, the desk and the public picture, a start refused never, **Put on now**, a forfeit before the start giving no rest, switched off), check-in (the made-up arrivals, counts on the check-in page and the desk, one-step check-in, gear passed, needs fixing with a note and not yet, undo refused after a first match, someone new starting not checked in, the checklist edited and back to standard), the draw leaving out people who are not ready with the reason (and a bracket with no pools the same way), the switch off taking everyone, a draw refused when check-in changed who is in it, the people file carrying check-in both ways and refusing to withdraw someone drawn, withdrawals before the draw, in the pools with forfeit and with set aside (and the two tables compared), after the pools with the next person moving up and a stale confirmation refused, in a single elimination bracket (a first-round forfeit, a semi-final and then the bronze match forfeited, the bracket taken back, not taken back once a match started), in a double elimination bracket (both brackets forfeited, and a losers bracket match after a first loss), in a division with pools only, taking each kind back and refused once something was fought, a withdrawal refused while its match is under way, the reason kept out of the public picture and the results file, the pure division sums with people taken out of a table, the day planner as plain functions (learning match length, rest, busy fighters, predicted bracket matches after their feeders, the clash table and its warnings) and against a real data file (times, the clash table for the three people in both made-up divisions, and a double elimination bracket's ten predicted matches), the public picture's allowed field names (extended deliberately with `withdrawn`, and checked never to carry `withdrawReason`, `withdrawNote`, `gearStatus`, `gearNote`, `checkedIn` or `restWaived`), and a data file written by the sixth version upgrading with nothing lost, everyone checked in with gear passed, rest off, its pool match under way and its double elimination bracket carried on.
- **A scripted pass** (`npm run smoke`, 180 checks) against a fresh production build on this laptop with an empty data folder: everything in the last version's pass (with rest switched off for it), plus a new event's 5 minutes of rest, the check-in page's counts and who has not arrived, the draw leaving out Oscar Whitlow and Rowan Pike with their reasons, a check-in in one step, a gear check failing with a note and then passing, the desk's counts, a check-in undone before a first match, the planner's times and clash table with a warning, a withdrawal in the middle of the pools with its three forfeits, the reason and note on the organiser's page and never in the public picture (looked for as the field names `"withdrawReason":`, `"withdrawNote":`, `"gearNote":` and `"checkedIn":`), the forfeit's scorecard, the withdrawn person keeping their place marked withdrawn, the results file's withdrawn column, a match held back while its fighters rest with the reason on the desk, the scoreboard and the scorekeeper's picture, the planner planning it after the rest, **Put on now** starting it, and the double elimination bracket's predicted matches on the planner.
- **By hand in a Chromium browser** (the browser pane of the Claude desktop app) at 375px: the check-in page with a search and the **Needs fixing** form open, the desk with a resting fighter's line and the check-in counts, the ring 2 scorekeeper showing "Marit Solberg is resting until" a time while it offered the next match, the planner with the clash table and its warnings, the division page's withdrawal form, and the live page. None had sideways scrolling and no control was under 44px high, measured by script (radio buttons and checkboxes sit in 48px rows). The planner was also looked at side by side at desktop width; its "Move to ring" list was cut short in a narrow column and was widened.
- **Not checked:** a real door with a real queue of fighters, two phones checking people in at once (the page refreshes every 5 seconds, which was not tried with two), dragging a match between rings by hand (only the buttons were used), the planner's times against a real day, withdrawals clicked through by hand (the form was opened and looked at; the withdrawals themselves were made by the tests and the scripted pass), and the scorekeeper's rest coming back by itself with no connection in a browser (covered by tests).

**Checked in the previous version (double elimination, and the quietest rings offered for a new bracket), and not gone through by hand again:**

- **Unit tests** (`npm test`): 1104 tests. New in this version: double elimination as plain functions for every size from 2 to 17, with the reset on and off and six ways of picking winners (better seed, worse seed, the losers bracket champion winning the grand final, three random draws): exactly one champion, nobody losing more than twice and everyone but the champion and the runner-up losing twice, nobody due in two matches at once in either bracket, 2 x (people minus 1) matches plus one for a second grand final, and placings that name everyone once; the drop order, the order of a bracket of 8 match by match, byes and empty places, the second grand final shown while it may be needed and gone when it is not, a match confirmed with no winner holding everyone up, which made matches rest on a result that is taken back (through a bye too); the ring for each losers bracket match; the overview's winners, losers and grand final sections for 8 and for 32 over two rings; Find a fighter through both brackets; a double elimination division of 7 run on a real data file through the receiving address with the grand final decided at once, with a second grand final, and with the reset off, its rings, the names on the scorekeeper and the scoreboard, sudden death allowed, the results file's new column, reopening a losers match, a winners match, the losers final and the grand final (its second match taken away and not made again when the winners bracket champion then wins), the quietest rings offered; the public picture's allowed field names (extended deliberately with `kind`, `part`, `losers`, `grandFinal` and `reset`); and a data file written by the fifth version upgrading with nothing lost, its half-played single elimination bracket carried on to the final on its closing ring, the placings, a reopen, and an overview screen still fixed on that bracket.
- **A scripted pass** (`npm run smoke`, 144 checks) against a fresh production build on this laptop with an empty data folder: everything in the last version's pass, plus the made-up women's division switched to double elimination, its bracket made on ring 2 with ring 3 for the closing matches, the kind of bracket refused a change once made, all 13 matches scored at the rings through to a second grand final (the losers bracket champion winning the first), the scoreboard naming "Winners quarter-final", "Losers round 1", "Losers final", "Grand final" and "Grand final, second match", the placings one to seven, the public picture with both brackets, the results file's part column, and an overview screen fixed on the losers bracket.
- **By hand in a Chromium browser** (the browser pane of the Claude desktop app), with the made-up open division of 8 made double elimination over rings 1 and 2 with ring 3 closing and nine matches played: the division page at 1280 by 800 (winners bracket, losers bracket and grand final, with the reset shown as "If needed"), the overview at 1920 by 1080 fixed in turn on the winners bracket, the losers bracket (names in 32 pixel type) and the grand final, and the live page and the division page at 375px, with no sideways scrolling and no control under 44px high, measured by script. Two things found this way were fixed: the losers bracket's "where from" lines were cut short in their columns, and the grand final's page on the overview drew its type too large for those lines.
- **Not checked:** a double elimination bracket bigger than 8 by hand or on a TV (32 over two rings is covered by the section tests only), the made-up division's **Try double elimination** button by hand (the same setting was changed by script), and a real organiser choosing between the two kinds of bracket.

**Checked in the previous version (sudden death, clubmate switches, a bracket over several rings, overview screen settings and scorecards), and not gone through by hand again:**

- **Unit tests** (`npm test`): 861 tests. New in this version: sudden death in the scoring function (the first clean hit wins with its points, doubles and afterblows score nothing, a penalty point decides it, undo of the deciding hit and of sudden death itself, a second start ignored, the doubles limit and sudden death's own time handing the decision to the referee, the clock running past the time limit, a rule set saved by an older version with no such setting), the rule set setting and its checks, sudden death through the receiving address (only for a match that needs a winner and only when level at time, sent twice and counted once, undone, a tie-break made a sudden death match, the referee's decision refused until sudden death has run its course), the pool draw and bracket with each switch off, the ring for every bracket match as a pure function (16 over 3 rings, 4 rings, 2 rings, one ring with a different closing ring, every size up to 64), a whole division against a real data file with three pools on rings 1, 2 and 3 and a bracket of 16 over rings 1 to 3 played turn by turn with nobody ever in two live matches, bracket sections for the overview (every match on some page, never more than four in a column), each kind of overview setting, announcements and scorecards per setting, the scorecard queue (once each, in order, clear time between cards over a live match, stale cards dropped, off at 0), the live page scorecard and its allowed field names, the public picture's allowed field names (extended deliberately), and a data file from the fourth version upgrading with nothing lost.
- **A scripted pass** (`npm run smoke`, 132 checks) against a fresh production build on this laptop with an empty data folder: everything in the last version's pass, plus the bracket shared by rings 2 and 3 with its closing matches on ring 3, a semi-final level at time sent to sudden death (the entry sent twice and counted once, the scoreboard in sudden death with no time limit, a double not ending it, the first clean hit ending it), the sudden death result and its scorecard in the public data, and an overview screen registered, listed on the desk, told to show rings 2 and 3 and then one bracket part, and told so when it checks in.
- **By hand in a Chromium browser** (the browser pane of the Claude desktop app): an elimination-only division of 16 over rings 1, 2 and 3 on the overview at 1920 by 1080, fixed on ring 1's part and on the closing rounds (names measured at 53 pixels high on ring 1's part); a second overview screen set to ring 3 only from the desk, both listed with their own settings; a scorecard popping up on an overview set to ring 1 when a result was confirmed there; a round of 16 match level at time on the ring 2 scorekeeper, **Go to sudden death**, the clock counting up in sudden death on the scorekeeper and the scoreboard, a clean hit, the result confirmed in two steps, and its scorecard popping up on the overview; the live page at 375px with that match's scorecard opened, listing "Level at time: sudden death" in order. The desk and the division page at 375px had no sideways scrolling and no control under 44px high, measured by script (checkboxes sit in 48px rows). Three problems found this way were fixed: the scorekeeper page stopped with an error when the browser had a ring picture saved by the previous version (its rule set had no sudden death setting), the scoreboard clipped the score under the sudden death banner, and the overview's own line said "one part" instead of naming the bracket part.
- **Not checked:** two physical TVs at once (the second overview screen was a registered screen whose setting was checked through the desk and the data, while one browser showed one setting at a time, because one browser is one screen); a real referee calling sudden death; the scorekeeper's referee's decision buttons by hand (covered by tests only); a bracket of 32 or 64 on a TV.

**Checked in the previous version (colours and logos), and not gone through by hand again:**

- **Unit tests** (`npm test`): 786 tests. New in this version: contrast and the white or black writing on a colour, the light edge for a dark colour, the warnings for colours that look alike (also for colour blindness, as simulated for the two common kinds of red-green colour blindness) and for mid tones, every ready-made pair giving no warning, corner names on every screen's data and in the words for exchanges and results, a division's own corners and logo over the event's, logos checked by their bytes (not a picture, too large, an SVG with a script or outside links), logos served with no sign-in and removed when nothing uses them, saved looks saved, put on a division, renamed, deleted, exported and imported on a fresh data file, the results file's column names, the made-up tournament's two looks, the public picture's allowed field names (extended deliberately), and a data file from the third version upgrading with nothing lost and still in red and blue.
- **A scripted pass** (`npm run smoke`, 114 checks) against the built app on this laptop with an empty data folder: everything in the last version's pass, plus the event's corners renamed and recoloured, a warning for a pair that is hard to tell apart, a logo uploaded and served, an SVG with a script refused, the public picture, the scoreboard data and the scorekeeper's data carrying the corners and the logo, the made-up women's division in black and white, and a look saved, downloaded and put on a division.
- **By hand in a Chromium browser** (the browser pane of the Claude desktop app), with the event in yellow and blue with an uploaded logo and the made-up women's division in black and white: the ring 2 scorekeeper ("Black scored", the preview "Black: high priority, 3 points", "Score will be Black 3, White 0"), its scoreboard with the logo small in the top corner, the overview's header logo, its ring panels and "Up next" dots in each division's colours, the live page, and the desk's Colours and logos section. At 375px the desk, the live page and the scorekeeper had no sideways scrolling and no control under 48px high, measured by script. One thing found this way was fixed: a division's summary line squeezed its text beside the colour swatches on a phone.
- **Not checked:** a real TV across a hall, and real people who are colour blind looking at the ready-made pairs (the check is a simulation). Uploading a logo was done by script, not by choosing a file in the browser's own file picker. Exporting and importing a look file was done by script and in the unit tests, not through the browser.

**Checked in the previous version (formats, pools, standings, brackets, placings, the results file, and "on deck"), and not gone through by hand again:**

- **Unit tests** (`npm test`): 758 tests. New in this version: the pool draw (everyone placed once, sizes within one, clubs spread evenly, seeds in a snake, the same draw for the same draw number whatever order people are listed in), the round-robin order (every pair once, nobody fights themselves, fair red and blue, no back-to-back matches in pools of five or more), every ranking choice and the head to head, averaging, tie-break match and lots rules, standings as a total order under hundreds of random pools and recipes, advancement and seeding both ways with ties at and above the cut, the bracket's shape (a bracket of n has n minus 1 matches plus the bronze match when chosen, byes to the top seeds, keeping pools apart without moving a bye), winners moving on, reopening a bracket match, placings with and without a bronze match, the results file, on deck (including a pair passed over because a fighter is busy, and an empty ring), the overview's pool and bracket pages (a bracket of 16 on one page, 32 and 64 split), Find a fighter's pool standing and bracket path, a whole division run against a real data file through the server's own code, the public picture's allowed field names (extended deliberately), and a data file from the second version upgrading.
- **A scripted pass** (`npm run smoke`, 102 checks) against the built app on this laptop: everything in the last version's pass, plus a division drawn into pools (shown first, the same draw for the same draw number), its matches put on the rings, one scored at a ring, the pools locked, the rest filled with made-up results, who advances shown with how the cut was made, the bracket confirmed, the semi-finals scored at a ring with "on deck" on its scoreboard, the bronze match and final made by themselves, the placings, marking final, the public picture, and the results file.
- **By hand in a Chromium browser** (the browser pane of the Claude desktop app): setup, the made-up division drawn into two pools, the draw accepted, the pool matches put on the rings, a hand-added match started on the ring 1 scorekeeper with "On deck" and "After that" showing there and "On deck" on the ring's scoreboard, both pools filled with made-up results, two seeding ties shown and settled by drawing lots, the bracket confirmed on ring 3 with a first-round meeting from one pool reported, the semi-finals, bronze match and final scored (by a small script posing as a ring screen), the placings, marking final, and the results file. The overview at 1920 by 1080 showed the ring panels with "Semi-final", the bracket page with the final placings, and a made-up bracket of 16 on one page with nothing clipped. The live page at 375px showed the pools and brackets section and Find a fighter's pool standing and bracket path. The division page and the live page had no sideways scrolling and no control under 48px high at 375px, measured by script. Two problems found this way were fixed: pool table numbers ran together on narrow screens, and big brackets clipped their boxes on the overview.
- **Data files from both earlier versions:** real files written by each version's own code are upgraded in the test suite and checked afterwards: every row and value kept, the same scores, the match under way and the final call still live, the imported rule set kept, and an old division run from the draw to the final straight away. It was not also done by hand through the browser.

**Checked in the previous version (several rings, the overview, the live page and the final call), and not gone through by hand again:**

- **Unit tests** (`npm test`): 455 tests. New in this version: the rule for which match a ring is on, including skipping a match whose fighter is busy; the final call in the scoring function; three rings scoring at once against a real data file, with nobody ever in two live matches; the final call from start to forfeit, cancelled, refused for a busy fighter, and resent; moving and reordering matches; which screen may score which ring; the overview's layout chooser, page rotation and announcements; the live page's fighter filter; that the public address never carries a private field; and a data file from the first version upgrading.
- **A scripted pass** (`npm run smoke`, 70 checks) against the built app and against the Docker container: everything in the first version's pass, plus a second ring scoring at the same time, a match passed over because its fighter is busy and coming back, the overview and live page data, the "nothing new" answer, a final call started, resent, cancelled and confirmed as a forfeit, one computer holding two rings, moving a match up and to another ring, and the overview's page time.
- **By hand in a Chromium browser:** three scorekeepers for rings 1, 2 and 3 open at once in three tabs of one browser, with the overview and the live page in two more. Ring 2 passing over its first match while that fighter was on ring 1, and going back to it afterwards. A final call started on ring 3, seen on the scorekeeper (1280 by 800), on the overview, on the live page and on the ring's own scoreboard, still there after the page was reloaded, then run out and confirmed as a forfeit. A result confirmed and the winner announced on the overview. A waiting match moved up and moved to another ring from the desk, with both scorekeepers following. "Overview screen" chosen at start-up landing on the overview, and coming straight back to it.
- **The overview's layouts** at 1920 by 1080, with real rings: three in a row, four as two by two, nine as three by three, and ten split over two pages of five. The "Up next" page with three rings and with five. A ring with no connected screen showing "Not connected".
- **Losing the server:** the server was stopped with the overview and three scorekeepers open. The overview showed "Reconnecting" and "Not connected" for every running match, and carried on by itself when the server came back. A final call cancelled and another started while the server was down were both sent, in order, when it came back, and the overview then showed the right time left.
- **Phone width (375px):** the live page, the desk, the scorekeeper with a final call showing, the scoreboard and the overview had no sideways scrolling, and no control on the live page, desk or scorekeeper was under 48px high, measured by script. The overview is far too small to read on a phone, which is what the live page is for.
- **Docker on a PC (amd64):** `docker compose build` built the image with this version's code, `docker compose up` created a fresh data file, and the scripted pass ran against the container. The container used about 175 MB of memory just after that pass.
- **A first-version data file:** a real file written by the first version's own code (finished matches, a match under way, a private note, a forfeit and three screens) is upgraded in the test suite and checked afterwards: nothing lost, the same scores, the match under way still scorable, and each screen still on its ring. It was not also done by hand through the browser.

**Checked in the first version, and not gone through by hand again:**

- **Unit tests** of the scoring function under three differently configured rule sets, the three recording levels, the clock and its adjustments, match endings, the offline queue, the address that receives entries, the people import, rule set files, sign-in tokens and first start. These still run and pass.
- **By hand in a Chromium browser** at 1280 by 800: setup, sign-in, the desk, pasting people in and saving after the preview, entering the event code (wrong, then right) and choosing a ring, scoring by points and by category, adding detail, an afterblow, a penalty, undo, a medical hold, a match ended because a fighter could not continue (with a private note), a forfeit, adjusting the clock, finishing a match, changing what a division records, and the scoreboard following along and showing the winner.
- **A dropped connection:** the server was stopped while the scorekeeper page was open. The page showed Offline, kept its clock running and took an entry. When the server came back the entry arrived once.
- **The backup download** returned a complete data file (checked by request, not by clicking the button).
- **Phone width (375px):** the desk, scorekeeper and scoreboard had no sideways scrolling and no control under 48px high, measured by script.
- **Docker on a PC (amd64):** `docker compose up` built the image, created the data file and secret in the mounted folder, and the app ran as an ordinary user inside the container.
- **The arm64 image (the kind a Raspberry Pi 5 uses):** built on the PC under emulation, which took about 50 minutes there, and passed the same scripted pass while running under emulation. This shows the image builds and runs for that kind of processor. It is not the same as trying it on a real Pi.

**Not checked:**

- **Firefox.** Only a Chromium browser was used. The overview sizes its type from each panel's own size (CSS container query units), which Firefox has supported since version 110 and Chrome since 105, but it has not been looked at in Firefox.
- **Three separate devices.** Three rings were scored from three tabs of one browser on one computer, which share one sign-in. Three ring stations, each with its own, are covered by the unit tests and the scripted pass only.
- **A real TV across a real hall**, for whether the overview's type is large enough, and a real phone for the live page. Both were looked at in a browser window set to the right size.
- **The overview left open all day.** It was watched for some minutes, through two stops of the server. Nothing was measured over hours.
- **Many phones at once** on the live page. The sharing of one reading between many requests is tested, but no load was put on it.
- **Five to eight rings** on the overview's grid were not looked at one by one (four, nine and ten were).
- **A real touchscreen**, a Raspberry Pi as a ring station, and one Pi driving two screens.
- **A Raspberry Pi as the server.**
- **A TV as a second screen:** the button that opens the scoreboard in a new window and the Full screen button are there, but dragging the window to a second screen and going full screen were not exercised.
- **Some buttons were not clicked by hand**, though most of the logic behind them is covered by the unit tests: Double, Ring-out and No exchange on the scorekeeper, recording by target as a division's setting, Reopen on the desk, importing people from a file (pasting was tried), exporting and importing a rule set, adding a match or a division by hand, and removing a screen.
- **A real Wi-Fi drop.** The dropped connection was imitated by stopping the server.
- **A full day of matches.**
- **The arm64 image** (the kind a Raspberry Pi 5 uses) was not built again for this version.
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
- **Which match a ring is on**, including passing over a match whose fighter is busy, is one small function used by the server and the scorekeeper page alike: [`src/lib/queue.ts`](src/lib/queue.ts).
- **Colours and logos:** the colour sums, warnings and ready-made pairs are [`src/lib/look.ts`](src/lib/look.ts) (it also gives the CSS settings a page uses to colour a match). Saving corners, logos and saved looks is [`src/lib/server/looks.ts`](src/lib/server/looks.ts), and checking an uploaded logo is [`src/lib/server/logo-file.ts`](src/lib/server/logo-file.ts). Screens colour the two corners with the classes `corner-red`, `corner-blue`, `dot-red`, `dot-blue`, `btn-red` and `btn-blue`, which read the colours from the element around them, so "red" and "blue" in the code always mean the first and second corner.
- **What the public may see** is decided in one place, field by field: [`src/lib/server/public-state.ts`](src/lib/server/public-state.ts), served at `/api/live`. Its shape is in [`src/lib/public-types.ts`](src/lib/public-types.ts). Add nothing private there.
- **The tournament engine** is plain functions with no database in [`src/lib/tournament`](src/lib/tournament): the pool draw (`pools.ts`), the round-robin order (`round-robin.ts`), the ranking choices (`ranking.ts`), the tables and tie-breaks (`standings.ts`), who advances and seeding (`advancement.ts`), the bracket's shape, byes, winners moving on and placings (`bracket.ts`), the losers bracket, the grand final and its second match (`double-elimination.ts`), a whole division from plain facts (`division.ts`), and the results file (`results-csv.ts`). The server side that reads the data file for them and saves what changes is [`src/lib/server/divisions.ts`](src/lib/server/divisions.ts), with [`division-data.ts`](src/lib/server/division-data.ts) and [`bracket-matches.ts`](src/lib/server/bracket-matches.ts).
- **Which match is on deck** is `pickOnDeck` in [`src/lib/queue.ts`](src/lib/queue.ts), worded in [`src/lib/on-deck.ts`](src/lib/on-deck.ts). Rest between fights is part of the same rule: `restingFighter` there, fed from `loadRestInfo` in [`src/lib/server/ring-state.ts`](src/lib/server/ring-state.ts).
- **Check-in and the gear checklist** are words and lists in [`src/lib/check-in.ts`](src/lib/check-in.ts) and saving in [`src/lib/server/check-in.ts`](src/lib/server/check-in.ts). **Withdrawals** are [`src/lib/server/withdrawals.ts`](src/lib/server/withdrawals.ts), and the matches they settle (forfeits, or taken off) are [`withdrawn-matches.ts`](src/lib/server/withdrawn-matches.ts), called whenever pool or bracket matches are made. Set-aside results are filtered out in `computeDivision`.
- **The website link** follows [`docs/website-link/SCORING-LINK-v1.md`](docs/website-link/SCORING-LINK-v1.md). The plain parts are in [`src/lib/website-link`](src/lib/website-link): the agreement's limits and shapes (`contract.ts`), the outbox with its sequence numbers, tombstones, batches and catching up (`outbox.ts`), and what fetching entrants would do (`entrants.ts`). The server side is [`src/lib/server/website-link`](src/lib/server/website-link): the requests (`client.ts`), the settings and status (`settings.ts`), entrants in (`entrants.ts`), the objects sent, built field by field like the public picture (`build.ts`), and the background sender (`sender.ts`), started from [`src/instrumentation.ts`](src/instrumentation.ts). Its tests run against the made-up website in [`scripts/fake-website.mjs`](scripts/fake-website.mjs). Add nothing private to `build.ts`: its allowed field names are listed in a test.
- **The day planner** is plain functions in [`src/lib/planner.ts`](src/lib/planner.ts) (`planDay`, `clashTable`, `matchLength`), fed by [`src/lib/server/planner.ts`](src/lib/server/planner.ts).
- **Which ring each bracket match goes on** is [`src/lib/tournament/bracket-rings.ts`](src/lib/tournament/bracket-rings.ts). **What one overview screen shows** is [`src/lib/overview-view.ts`](src/lib/overview-view.ts), stored per screen on its Device row.
- **The overview's layout, page rotation, bracket sections, announcements and scorecard queue** are plain functions in [`src/lib/overview.ts`](src/lib/overview.ts). A kind of page is an entry in `PAGE_MAKERS` there and a way to draw it in [`src/components/overview/Overview.tsx`](src/components/overview/Overview.tsx). Pool tables and brackets are two such kinds.
- **Find a fighter**, including a person's pool standing and bracket path, is [`src/lib/live-view.ts`](src/lib/live-view.ts).
- **The data model** is [`prisma/schema.prisma`](prisma/schema.prisma). The app applies the files in `prisma/migrations` itself when it starts. After changing the schema, run `npx prisma migrate dev --name what_changed` to write a new one.

If the development server ever reloads a page over and over, stop it, delete the `.next/dev` folder and start it again. This was seen after the development server was killed while it was running, and went away with a fresh `.next/dev`. The built app (`npm start` or Docker) is not affected.

`npm run smoke` runs a scripted pass against a running copy. Only point it at a freshly started copy with an empty data folder: it sets the event up.

The folder this project lives in may have a different name from the project. That is fine.

## Licence

MIT. See [LICENSE](LICENSE).
