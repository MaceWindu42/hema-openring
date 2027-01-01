# Using HEMA OpenRing

How to run an event with OpenRing, screen by screen. To build the kit for an event, see the [setup guide](setup/README.md).

## What it does

- **Setup in the browser.** The first time you open it, it asks for the event name, an organiser sign-in and an event code. Nothing about any club is built in.
- **Try it with a made-up tournament.** One button loads invented fighters and matches on three rings, so you can score a match within a minute, with no ring hardware. **Add made-up fighters** puts up to 200 more invented people into any division, to try big pools and brackets. One button clears it all again. See [More made-up fighters](#more-made-up-fighters).
- **Scorekeeper screen.** Tap the fighter, tap what the referee called, check the points, confirm. Clock with start, stop and adjust. Afterblow, double, no exchange, ring-out, penalty, undo, medical hold, "not here" (the final call), and confirming the result, after which the next match loads. The last line of each corner card, all through the match, is "Next:" and who fights in that corner in the next match, so the table can call fighters up without leaving the match; with nobody on deck the two cards say why in a few words ("Next: nobody yet", then "Ines Carvalho is on ring 2", "Wren Hollis is resting", "Still to come: the final" or "No more matches here"). The last entry sits at the bottom left as a button: tap it for **This match and what's next**, every entry of the match so far, newest first (an entry taken back with Undo is struck through and says what it was: "Blue: high priority, 3 points, taken back"), and the full "On deck" and "After that" lines, then **Back**.
- **Scoreboard screen.** Names, clubs, colours, score, clock, the last exchange in plain words, penalties and doubles, which pool or bracket round the match belongs to, just under each corner's panel while a match is on, who fights in that corner next ("On deck: Linnea Storm", in the next match's corner colour, with the club when it fits; one centred line instead when nobody is on deck, saying why), the pair on deck one corner per line while the fighters get ready, and the winner for a few seconds when a result is confirmed.
- **Pools and brackets.** Each division is "Pools only", "Pools, then elimination", "Elimination only", a "Round robin" (everyone fights everyone) or "Pools, then a final pool". The pool draw keeps clubmates apart (a switch the organiser can turn off), the pool matches go on the rings in a fair order, the tables rank by the rule set's own recipe, and a bracket follows with byes, an optional bronze match and final placings. The bracket can be **single or double elimination** (a losers bracket and a grand final, with an optional second grand final). A big bracket can be shared by several rings. See [Running a division](#running-a-division-pools-and-a-bracket).
- **Sudden death.** A bracket match or a tie-break match that is level when time runs out goes to sudden death: the first clean exchange wins. See [Sudden death](#sudden-death).
- **Several rings at once.** Each ring has its own list of matches, its own scorekeeper and its own scoreboard. Nobody can be in a match on two rings at the same time: a ring passes over a match whose fighter is busy elsewhere and offers the next one that can start.
- **Rest between fights.** A ring also passes over a match whose fighter has just finished another one, until the event's rest time is up (5 minutes unless you change it). The ring's scorekeeper (**Start anyway**) or the organiser (**Put on now**) can start it before the rest is over. See [Rest between fights](#rest-between-fights).
- **An organiser desk in pages.** Today (the next step, every ring at a glance and what needs attention), Rings and screens, Matches, Check-in, Day planner, Pools and brackets, Divisions, Schedule, Fighters and Settings, in a side menu, or behind a Menu button on a phone. See [The organiser desk](#the-organiser-desk).
- **Check-in and gear check.** A check-in page for a phone or a laptop at the door: find a person, filter by division, check them in with one tap, then check their gear for each division they are entered in, against that division's checklist. The draw only takes people who are ready, and says who it left out and why. See [Check-in and gear](#check-in-and-gear).
- **Gear checked again at the ring.** A division can have the scorekeeper confirm each fighter's gear sticker, or run the whole gear checklist, once per fighter, in a gear check round before the ring's matches begin. A match starts as soon as both of its fighters are checked. A fighter with no sticker is sent to the gear table and the desk is told. See [Gear at the ring](#gear-at-the-ring).
- **Withdrawals.** Injury, leaving, disqualification: the organiser withdraws a person with a private reason, and the app does the right thing for how far the division has got, in the pools and in a single or double elimination bracket. It can be taken back. See [Withdrawals](#withdrawals).
- **Day planner.** Every ring's list as a timeline with rough start times, the bracket matches still to come marked "predicted", and a clash table of the people entered in several divisions. Matches can be moved from it. See [The day planner](#the-day-planner).
- **Schedule.** A rough timetable for each division, made weeks ahead from the number entered (or expected), the format and the rings, with warnings when two divisions share a ring or people at the same time. Share it as text, a printed page, a PDF or a picture; a few days before, print each fighter's own times by name or by club. On the day the live page gives "about 11:40" beside each fighter's next match. See [The schedule](#the-schedule).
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

## Walkthroughs with the made-up tournament

Start with [Try it in a few minutes](../README.md#try-it-in-a-few-minutes) in the README, then:

### Try three rings and the overview

The made-up tournament has twelve invented fighters in two divisions, with matches waiting on rings 1, 2 and 3. Three of the fighters are in both divisions, which is what lets you see the rule about being in two places at once.

1. On the desk's **Today** page, the **Made-up tournament loaded** card has a **Scorekeeper** and a **Scoreboard** button for rings 1, 2 and 3. Open the three scorekeepers, each in its own window, and **the overview screen** in another. One computer can score all three rings for a try-out.
2. On ring 1, press **Start clock**. Now look at ring 2: its first match needs Marit Solberg, who is fighting on ring 1, so it says "Waiting for Marit Solberg, fighting on ring 1" and shows the next match that can start instead. Start that one too.
3. Score a few hits on each. The overview follows all three rings, each in its own tile with who is next underneath.
4. On ring 3, tap **Not here** beside a name. A 60 second countdown starts on the scorekeeper, and "Final call" appears on the overview. Cancel it, or wait for it to run out and give the match as a forfeit.
5. Confirm the result on ring 1. The winner is announced on the overview. Ring 2 keeps passing over Marit Solberg's match while she rests (5 minutes in a new event), says "Marit Solberg is resting until" and the time, and goes back to it by itself when the rest is over. **Start anyway** beside that line on ring 2's scorekeeper, or **Put on now** in that match's **More** menu on the desk's **Matches** page, starts it straight away.
6. Ring 2 is the women's division, which checks the gear sticker at the ring. Its scorekeeper opens with **Gear check before the first match**: everyone due to fight on ring 2, once each. Tap **Sticker seen** for a pair and their match can start, while the others wait for their turn on the list. Or tap **No sticker** for one: their matches wait, and the desk's Today page shows who was sent to the gear table, with a **Gear passed** button. Once passed, the ring checks them again and their matches go ahead.
7. Open **the live page for phones** from the same card, type a few letters of a name into **Find a fighter**, and pick the person. You see only their matches, on every ring, and how many matches are ahead of each.

To stop it, press Ctrl+C in the terminal. To start it in the background instead, use `docker compose up -d`, and `docker compose down` to stop.

There is nothing to configure for a try-out. The data file and the secret used to sign cookies are created in a folder called `data` next to the project the first time it starts.

### More made-up fighters

Under **Settings**, **Try it** (and on Today while the made-up tournament is loaded), **Add made-up fighters** adds as many invented people as you choose, 1 to 200 at a time:

- **Into which divisions:** tick one or more. Each person is entered in every division ticked.
- **They arrive checked in, with their gear passed** (ticked unless you untick it), so they go straight into the draw. Untick it to try the check-in desk with a crowd.
- **Invented names only:** first names and made-up family names, with invented club names. A name already on the list is never used again, however many times you add more.
- **Marked as made up:** **Clear the made-up tournament** removes every one of them, with any matches they are in. They can go into a real division too, for a rehearsal: the page warns you, and you should clear them before the real event.

64 people in one division draw into eight pools of eight, and an elimination-only division of 64 makes a full bracket, single or double elimination.

### Try a division from the draw to the final

The made-up tournament has two divisions, each with a format and a look of its own: **Try-it longsword** (eight people from four clubs: two pools, then the best four in a bracket with a bronze match) and **Try-it women's longsword** (seven people, elimination only, no bronze match). Not everyone has arrived: Oscar Whitlow and Yuki Tanabe are not checked in yet, and Rowan Pike's mask needs fixing before his gear passes. The longsword division keeps the event's corners (red and blue unless you change them) with a shield logo. The women's division fights in black and white with a flower logo. Both logos are invented for the try-out. The eleven matches already on the rings were added by hand for scoring straight away. They count towards no pool and no bracket.

1. In the desk's menu, choose **Check-in**. Type "osc", press **Check in** for Oscar Whitlow, then tap his name and press **Passed** under his gear. Type "rowan", tap his name and press **Passed** for his gear too (or **Needs fixing** to see the note).
2. On **Today**, in the made-up tournament card, press **Run Try-it longsword**. The division's page opens at **Make the pools**. Keep the choice with 2 pools and press **Show me the pools**. If you skipped step 1, the draw has six people and says who was left out and why. Look at it: no pool has two people from the same club. Press **Shuffle again** for different pools, or **Use these pools**.
3. Press **Put the pool matches on the rings**. Pool A goes on ring 1 and Pool B on ring 2, after the matches already there. Open **Day planner** from the desk's menu to see them with rough times.
4. Score a pool match on a ring if you like (the scorekeeper says "Pool A" at the top), then press **Fill in the rest of this pool with made-up results** under each pool. That button exists only in the made-up tournament.
5. At **Confirm who goes through**, read the seeding order and how the cut was made. If people are level, the page says so and offers **Draw lots** (this rule set's last resort) or **Add tie-break matches**. Pick the ring or rings for the bracket and press **Confirm who advances and make the bracket**.
6. Score the semi-finals on their rings. Let one run out of time level to see **Level at time. Go to sudden death**. When both are confirmed, the bronze match and the final appear by themselves. Score those too.
7. The placings appear under **Placings and results**. Press **Mark this division final**, then **Download the results (.csv)**.

The overview screen and the live page follow along: pool tables while the pools are on, then the bracket, then the placings.

## The organiser desk

`http://<server>:3400/desk`, with the organiser sign-in. The desk is a set of pages with a menu down the left side, in the order of an event: **Today**, then **Set up** (Divisions, Fighters, Rings and screens, Schedule), **On the day** (Check-in, Matches, Pools and brackets, Day planner) and **More** (Ring stations, Settings, Help). On a phone the menu is behind the **Menu** button at the top. Each page starts with one line saying what it is for; the longer explanations are behind **How this works**.

| Page | What is there |
| --- | --- |
| **Today** | The **Next step** guide: the one next thing to do as a big card with one button that opens the right page, and **Every step** of the event below it (see [The Next step guide](#the-next-step-guide)). Every ring as a small tile (screen connected, on now or next, how many more are waiting, and a medical hold or sudden death on the match on now), four numbers (rings on, matches waiting, people checked in, gear checks to do), **Needs attention** (two screens on one ring, rings with matches and no screen, a medical hold, final calls, fighters busy, resting or waiting for a gear check, people sent to the gear table), each division's progress, recent activity, and the made-up tournament while it is loaded. A new event shows only the next step and what comes after it, until there is something to report. A calm note says when the server's storage is slow. |
| **Rings and screens** | **Set up the rings**, a page that talks you through it (see [Setting up the rings](#setting-up-the-rings)). The start-up address and the event code, the number of rings (up to 20), every ring as the same tile as on Today with its **Scorekeeper** and **Scoreboard**, the screens that entered the code (each can be given a name of your own with **Rename**, such as "TV by the door", and an overview screen has **What it shows**), and the overview and live page addresses. |
| **Pools and brackets** | Each division's placings, bracket (every part of a double elimination bracket) and pool tables, one division at a time from the tabs, following results as they are confirmed. **Print** and a link to the live page for phones. |
| **Matches** | One ring at a time from the tabs, or **All rings** as a short list. Each match has one **More** menu: Put on now, Move up, Move down, Move to ring, Remove (or Reopen once finished). **Add a match** is at the top. |
| **Check-in** | See [Check-in and gear](#check-in-and-gear). |
| **Day planner** | See [The day planner](#the-day-planner). |
| **Schedule** | See [The schedule](#the-schedule). |
| **Divisions** | Each division with its status and progress, a button to open its page, its check-in, and **Add a division**, which opens a short wizard (see [Adding a division](#adding-a-division)). On an event of several days each card says its day in one line ("Day 1, from 09:30.") with **Edit day**. A division's page is a step tracker (see [Running a division](#running-a-division-pools-and-a-bracket)): its steps at the top with the current one open, then the parts it has reached, and **All settings** folded at the end. |
| **Help** | Starts with **What do you want to do?**, a button for each common job. Then **How a tournament runs**, the whole event on one page: set up, people, schedule, check-in, pools, bracket, results, with who does each (organiser at the desk, volunteer at the door, scorekeeper at the ring) and where. **Print the role cards** gives one printed page each for the door and check-in volunteer, a ring scorekeeper and the desk organiser. **The guides** are these pages, kept on the server, so they can be read with no internet. |
| **Fighters** | Find a person, show one division, the list, **Add a person** and **Import from a spreadsheet**. **Edit** on a person's row corrects their name, club, HEMA Ratings id and the divisions they are entered in. A division they are already drawn into stays ticked: leaving it is a withdrawal, on the division's page. Someone with matches cannot be removed. |
| **Ring stations** | Under More. Every Raspberry Pi ring station that has reached this server: its name, its ring, when it was last heard from, its version, its network and the screens it found, and its settings. **Change the Wi-Fi**, **Change the screens**, **Change the server address** and **Rename** change them from here (see [Ring station settings](#ring-station-settings)). |
| **Settings** | Tabs for the event (name, rest time and the overview's timings with one **Save the event settings**, the event code, the time zone, clock times on the 12-hour or 24-hour clock, the days), colours and logos, rule sets, the website link, the organisers and your password (see [Organisers and passwords](#organisers-and-passwords)), backups, the made-up tournament, updates (with the choice of releases only or test versions too: see [Trying test versions](#trying-test-versions)), and **Send a report** (see [Sending a report to the developers](#sending-a-report-to-the-developers)). |

On an event of several days every page says at the top which day is running, and Today, Matches, Check-in, the planner and Pools and brackets show one day at a time (see [Events over several days](#events-over-several-days)).

Old links still work: `/desk` is Today, and `/desk/check-in`, `/desk/planner` and `/desk/division/<id>` are where they were.

### The Next step guide

The big card at the top of **Today** always shows the one next thing to do, from setting the event up to downloading the backup at the end, with one button that opens the right page. [Running your first tournament](FIRST-TOURNAMENT.md) walks through every step.

- **Four stages:** before the day (event, rules, divisions, fighters, the number of rings, setting up the rings, a rehearsal on every ring, the website link), at the door (overview screens, check-in, gear), running the divisions (for each division: make the pools, put them on rings, the gear check round at the ring when it has one, fight the pool matches, confirm who goes through, fight the bracket, finish the division), and the end (results and a backup downloaded, then, once every division is final, an optional report to the developers).
- **Worked out from what happened** wherever it can be: screens that joined, people checked in, pools drawn, a confirmed result on each ring for the rehearsal, the results file and the backup downloaded from the desk.
- **Ticked where it cannot know:** that the empty starter division is the one you want to use, that the number of rings is right, and a rehearsal held another way. The card shows the tick button.
- **The rehearsal division:** see [Rehearsing every ring](#rehearsing-every-ring) below.
- **Several days:** before the day and the end cover the whole event; at the door and running the divisions are for one day, with a line for each other day (see [Events over several days](#events-over-several-days)).
- **Each step checks what it needs first.** A step that cannot be done yet says why on the card and its button opens what fixes it: a division with nobody, or one person, entered is never offered its draw; people entered but not checked in, in a division that draws only those checked in, lead to that division's check-in.
- **A running event comes first.** Once a division is under way, an optional setup step left undone never takes the card: it moves to a quiet "Optional setup left" line under it, with **Skip**.
- **Optional steps** (the rules, the website link, overview screens) have **Skip this**. Ticks and skips are kept on the server, so every desk sees the same guide. **Every step**, below the card, lists them all with where each stands, and **Undo** takes a tick or a skip back.

### Setting up the rings

**Set up the rings**, on **Rings and screens** and on the guide's card, talks you through it from nothing, one ring at a time. No technical knowledge is needed.

1. **How many rings** you have.
2. **What each ring will use:** a ring station (a Raspberry Pi with a touchscreen, and a TV), a laptop and a TV, or a tablet or phone only, which has no TV scoreboard. A drawing shows what plugs into what.
3. **Plug in and join:** the steps for that kind, in order, with the address to open, a code to scan and the event code to enter.
4. **Ring by ring**, the page says what you should see, watches for the screen and turns green when it has joined. If nothing happens, it says what to check.

**Print the cards** gives a card for each ring to put on its table. The event code is left off them unless you tick it, because anyone who has it can record scores.

### Rehearsing every ring

Before the day, every ring should score one match from start to finish, with its scorekeeper and scoreboard where they will be on the day. A real match cannot be taken back once it is scored, and its result would show on the live page, so the guide's **Rehearsal** step makes a division for it instead.

- **Make a rehearsal division** (on the guide's card) makes one division called "Rehearsal", two made-up fighters for each ring ("Practice Red 1" and "Practice Blue 1", and so on) and one practice match on each ring, first in the ring's list so the ring offers it next. It uses the rule set most of your divisions use and the strictest gear check at the ring any of them has, so each ring practises what it will do on the day. It can be made until the first division is drawn.
- **Score it at each ring** as on the day: the gear check (when your divisions check gear at the ring), the clock, the scoring and the result. The scorekeeper shows a **Rehearsal** label and a line saying the result is not real; the ring's scoreboard says **Rehearsal: not a real match**.
- **Nobody else sees it.** The rehearsal and its made-up fighters are left out of the live page, the overview screens, the website link, the results files, the event report, Check-in and its counts, the counts on Today, the people list and its download, the planner and the schedule. The desk's **Matches** page lists its matches, marked "Rehearsal, not public", and each ring tile on Today says how its rehearsal stands.
- **Its page** (the guide's **Open the rehearsal**) shows each ring's practice match, with links to that ring's scorekeeper and scoreboard.
- **The step ticks itself** once every ring has finished its practice match. A match scored on a ring before this existed, in any division, still counts.
- **Remove the rehearsal** (on the guide's step and on the rehearsal's page) deletes the rehearsal division, its practice matches with their scores and the made-up fighters, after you confirm. No real division or result is touched, and the guide remembers which rings rehearsed, so the step stays done. A practice match still being fought can be removed too: the confirm names the ring, and that ring's scorekeeper is told the match is gone when it next sends a score. Today reminds you to remove it once every ring is done, and warns if it is still there once a division has started, because its practice match would go before the real ones on its ring.

### Times and the time zone

Every time of day on the desk and the screens (the ring scorekeepers, the scoreboards, the overview screens, the live page, the schedule and its printouts) is in the event's time zone, never the zone of the computer or ring station showing it, and on the event's clock.

- **12-hour or 24-hour.** Under **Settings**, **Event**, **Clock times** chooses how times are written: **12-hour, with am and pm** ("3:01 pm", the usual choice and what a new event and an event from an earlier version use) or **24-hour** ("15:01"). Press **Save the clock times**. Every screen writes times the new way from its next update. Match clocks count minutes and seconds, so they do not change. Times you type (a planned start, when the hall closes) can be typed either way, such as "9:30 am", "2 pm" or "14:00", and are shown back the event's way.
- **The time zone.** A new event takes the time zone of the browser it was set up in. Under **Settings**, **Event**, **Time zone** changes it, chosen from a list of every zone the browser knows with this computer's own zone first, for a server whose own clock is set to another zone (a server in a box is often set to UTC). An event from an earlier version uses the server's own zone until one is chosen. The running day follows the same zone, so it changes at midnight where the event is, not where the server thinks it is.

### Renaming

- **A division:** on its page, under **All settings**, **Name and day**, at any time. The name is only what is shown: its people, pools, matches, screens and the website link all point at the division itself, so nothing else changes. Two divisions cannot share a name. A spreadsheet made before the rename has the old name as a column heading: download the template again, or rename the column.
- **The event:** under **Settings**, **Event**.
- **What else can still change:** under **All settings**, each setting can be changed in place, or says in one line why it is fixed now, such as "Fixed now: the pools have been drawn. Discard them to change the format."

### Organisers and passwords

**Settings**, **Organisers**:

- **Your password**: type the current one, then the new one twice. At least 8 characters, the same rule as at setup. Changing it signs you out on every other computer; the one you are using stays signed in.
- **Organisers and check-in helpers**: everyone who may use the desk, each with what they can do under their name. **Add a person** with a sign-in name, a starting password and what they can do, and tell them the password:
  - **Organiser (everything)**: the whole desk, as before. An organiser changes their password on this page.
  - **Check-in helper (check-in, gear and Today only)**: for a volunteer's phone at the door. They can check people in, check gear and look at Today, and nothing else: their menu shows only **Check-in** and **Today** (with **Help** and **Sign out**), Today has no buttons that change things, and the server refuses them every other page and action, so a phone left at the door cannot delete a division or change the event code. They do not see the event code. Withdrawing someone from the event stays with the organisers. A helper changes their own password under **Change my password** at the bottom of Check-in. Signing in takes them straight to Check-in; another desk page tells them a check-in helper cannot open it, with a link back to Check-in.
- **Make a check-in helper** and **Make an organiser** change someone's role; it counts from their next tap, with no need to sign in again. **Remove** signs that person out on every computer at once. Nobody can remove themself or change their own role, and the last organiser can be neither removed nor made a check-in helper.
- **Signing in** asks for your own sign-in name and password. The bottom of the desk's menu says who is signed in. Everyone who signed in before this version is an organiser and keeps the whole desk.

**Forgot the password?** If nobody can sign in, someone at the server itself makes a one-time reset code. On the sign-in page, choose **Forgot the password?**, which says where to get the code:

- **On the server stick:** press **Show a code on the server's screen**, then read the code on the server computer's own screen, under the server address. It shows within about 10 seconds. Or, at the server's keyboard, sign in as `openring` and type `sudo openring-reset-password`.
- **With Docker:** in a terminal, in the OpenRing folder: `docker compose exec openring openring-reset-password`.
- **Without Docker:** in the OpenRing folder: `npm run reset-password`.

Then type the code, the sign-in name of the organiser to reset and a new password twice. The code works once, for 15 minutes; making another one replaces it. That organiser is signed in on this computer and signed out everywhere else. If the name is wrong, a right code lists the organisers' names. Wrong codes are slowed down: after 8 in a minute, from one computer or from everyone together, the page asks you to wait a minute.

Being at the server is what makes a code safe to trust, so keep the server where the organisers are, not where the public can read its screen.

## Events over several days

A club event is one day, and nothing on this page changes for it: the setup page asks for the date (today unless changed) and **How many days** (1 unless changed), and with one day no day picker, day name or day setting appears anywhere. A big event of three or four days, with a dozen rings and dozens of divisions, is set up the same way with more days, or given more days later.

**The days.** Under **Settings**, **Event**, **Days** lists each day by its place ("Day 2") or a name of your own ("Saturday", "Finals"), with its date. **Add a day** adds the day after the last one. Each day can be renamed and re-dated, and given:

- **Rings in use:** every ring unless you choose fewer, because the last day often runs fewer rings. The planner plans the day on these rings, and Today marks a ring not in use that day.
- **Hall open until:** when the hall closes that day, for the planner's warning.

A day's date stays once matches have been fought on it, and such a day cannot be removed. The day the event was set up with is always kept: change its date or name instead. Removing a day moves its divisions to the first day.

**Divisions on their days.** On **Divisions**, the divisions are grouped by day, and each card's **Edit day** has **Pools on** (or **Day**), an optional **Planned start** (such as 9:30 am, or 09:30 on the 24-hour clock), and for pools then a bracket, **Bracket on**: the same day unless you choose a later one (pools on Day 1, the bracket on Day 2). **Add a division** asks for its day. A division's day stays once matches of that part have been fought. A match belongs to a day through its division: pool, tie-break and hand-added matches to the division's day, bracket matches to the bracket's day.

**The running day.** One day is running at a time, and the desk says which at the top of every page: "Day 2 of 3, Saturday". It is the day whose date is today. When today's date is none of the event's days, or a day runs past midnight, choose it at the top of **Today** (**Run Day 2 now**); the choice is kept on the server for the rest of that date and after, until the next day's date comes round or you choose again.

- **The rings only offer the running day's matches.** Tomorrow's pool matches can be put on the rings early, and they wait: no scorekeeper, scoreboard, overview or live page offers them, and **Put on now** refuses them, until their day is running. A match already on carries on whatever the day.
- **Every page shows the running day by default,** with a day picker to look at another: **Today** (the guide, check-in numbers and the day's divisions; the ring tiles always show the rings now), **Matches** (each ring's matches of that day), **Check-in**, **Day planner** and **Pools and brackets**. A link with `?day=` keeps the day picked.

**Check-in by day.** People check in once on each day they fight. **Check-in** lists the day's divisions only, and the second day starts with nobody checked in. Gear is kept per division as before: gear passed on Day 1 stays passed on Day 2, unless you switch on **Check gear again each day** under **Settings**, **Event**. A division's draw takes the people checked in on its own day. Each person's row says which other days they fight on.

**The planner by day.** The **Day planner** plans one day: the running day from now, another day from its first planned start (or 9 in the morning). Under the day's name each division that day has its planned start, the part fought that day, and when its matches are expected to start and end; a division not drawn yet is counted as the matches it will have (pools of about six, then its bracket). When the day's matches are expected to end after **Hall open until**, a warning says by how much: start earlier, use more rings or move a division to another day.

**The Next step guide by day.** "Before the day" and "The end" cover the whole event, with one more step: every division on its day. "At the door" and "Running the divisions" are for the day shown on Today: that day's ring screens (its rings in use), check-in and gear, and each division's steps for the part fought that day (a division whose bracket is on a later day has its pool steps on the first and its bracket steps on the second). Under the card, a line for each other day says how far it has got: "Day 3: not started, 6 divisions, 12 of 80 people checked in".

**The overview and the live page.** The overview shows the running day's pools and brackets; a screen set to chosen divisions, or one part of a bracket, shows them whatever the day. On the live page, **Results** and **Brackets** start on **Today** with a button for each day, and list the matches on now above whatever day is picked; final calls show on every tab as before. **My fighters** says which day and division someone fights in next once nothing of theirs is on the rings today: "Sunday: Open longsword, pools on ring 4".

**Results.** Placings stay per division. Each division's results file names its day (and its bracket's day), and every match has its day.

**The website link** sends each division's schedule for each day it is fought on (its date, the day's name, its start and rough finish, and its rings), so the club website can show the timetable. A match itself carries no day: rings only name the running day's matches, as everywhere else, and a waiting match is sent a rough time on the running day only.

**Trying it.** Under **Settings**, **Try it**, **Try a two-day event** loads the made-up tournament over two days: the longsword division on the first day (from 09:30) and the women's division on the second (from 10:00), adding a second day if the event has one. Ring 2 then offers nothing until the second day is running. Clearing the made-up tournament keeps the days: remove one under **Settings**, **Event**.

## Running a ring

A ring is always two separate pages on two separate screens.

- **Scorekeeper:** `http://<server>:3400/start` on the screen at the table. It asks for the event code, then which ring it is. It remembers, so a restart goes straight back to the same ring.
- **Scoreboard:** `http://<server>:3400/ring/1/board` (change the number for other rings) on the screen facing the fighters. It needs no clicks after it loads, shows "Reconnecting" if it loses the server, and recovers by itself.

The **event code** is on the desk's **Rings and screens** page. A screen cannot record scores until it has entered the code, so a spectator who finds the address cannot change a score. Scoreboards need no code: they only show.

On a touchscreen, such as a ring station, the start-up page shows its own keys for the code, with **Delete** and **Continue**, so no keyboard is needed. A keyboard still types in the box. **Hide the keypad** puts them away and **Show the keypad** brings them back (a laptop starts with them hidden); the screen remembers. Phones use their own keyboard.

On the scorekeeper page, every step of entering something (which call, check then confirm, a penalty, Adjust clock, a medical hold, a final call, confirming the result, undo, the gear check list) fills the whole screen, with the two scores and the clock in a strip along the top and the way back (**Cancel**, **Go back**) at the top right. Nothing on the page needs scrolling, a mouse or a keyboard, on screens from 800 by 480 up, with long names and clubs too.

- **Penalty:** after choosing the fighter, the check shows every step of the penalty ladder with the next step chosen. For a serious foul, tap a later step (for example 3 points straight away) before **Confirm**. The ladder then carries on from the highest step given.
- **Adjust clock** with the clock running says so and offers **Stop it and adjust**. On a ring station there is no box for a reason (it has no keyboard), and no private note when a fighter cannot continue.
- **Medical hold** says how long the match has been on hold ("On hold for 2:14"). So do the scoreboard, the overview's ring tile and the desk's Today page.
- **A hit entered before the clock started** says "The clock has not started" on the check. If it was a mistake, **Undo** takes it back, and with nothing left and the clock never started, the match is not started again: **Not here** and the gear check come back.
- **After Confirm result** the next match loads with "Result saved: Rowan Pike won 3 to 1" above its scoring buttons until it starts. For a moment after any step closes, taps are ignored, so a double tap on **Confirm result** cannot press anything on the next match. A result that was confirmed by mistake is reopened at the desk (**Matches**, the match's **More** menu, **Reopen**).

The desk's **Rings and screens** page lists every screen that has entered the code, which ring it claims, and whether it is connected. It warns when two screens claim the same ring, and so does Today.

## Several rings at once

Set the number of rings on the desk's **Rings and screens** page (up to 20). Every ring then has its own start-up button, its own list of matches, its own scorekeeper and its own scoreboard. What one ring does never changes another ring's score.

- **Each ring at a glance.** **Today** and **Rings and screens** show every ring as a small tile: whether its screen is connected, the match that is on now (or the one that will start next), and how many are waiting. Twenty rings fit on a laptop screen.
- **Moving matches.** On the **Matches** page, pick a ring from the tabs (or **All rings** for a short list of every ring). Each waiting match has one **More** menu with **Put on now**, **Move up**, **Move down**, **Move to ring** and **Remove**. A moved match goes to the end of the other ring's list. A match that is on now stays where it is, and so does one with a final call out.
- **One person, one match at a time.** A person is stored once however many divisions they enter, so the app knows when the same fighter is wanted on two rings. A match cannot start while one of its fighters is in a match on another ring that has started and not finished.
- **Skipped because busy.** When the next match on a ring needs a fighter who is busy, the scorekeeper sees it in plain words ("Waiting for Marit Solberg, fighting on ring 1") and is shown the next match on that ring that can start now. The skipped match keeps its place in the list and comes back by itself as soon as both of its fighters are free. If the ring has already started the other match, that one is finished first.
- **Nothing on the ring can start.** If every waiting match needs a busy fighter, the scorekeeper and the scoreboard say who they are waiting for.

### Rest between fights

- **The event's rest time** is under **Settings**, on the **Event** tab: "Rest between a person's fights, in minutes". A new event starts with 5. 0 turns it off. An event from an earlier version has it off until you set it.
- **A ring passes over a match whose fighter finished another match less than that long ago**, the same way it passes over a busy fighter, and comes back to it by itself when the rest is over. Only a match that was really fought counts: a forfeit before the start gives nobody rest.
- **Everyone says so in plain words.** The scorekeeper: "Marit Solberg is resting until 10:42 am", in the event's time zone and on its clock (see [Times and the time zone](#times-and-the-time-zone)). The desk, the planner and the scoreboard: "Waiting for Marit Solberg, resting between fights". The live page says the same, without the time.
- **Start anyway at the ring.** Each "resting until" line on the scorekeeper (in the warning above an offered match, and under "Nothing on this ring can start yet") has a **Start anyway** button. It opens a step that fills the screen and says who is resting, until when, and how long they have rested of the event's rest time ("Marit Solberg has rested 3 minutes of the 5 minutes the event gives between fights"), with **Start anyway** and **Cancel**. Start anyway makes that match the next one on the ring, as **Put on now** does on the desk, and the desk's **Recent activity** says "Ring 2 started Marit Solberg against Freya Lindqvist before the rest was over". A ring can only do this for its own matches, only while the fighter is still resting, and only with a connection to the server: with none it says so and nothing changes.
- **Rest is never a reason to refuse a match.** A scorekeeper that starts a resting match anyway is not stopped. **Put on now**, in a waiting match's **More** menu on the Matches page or beside it on the planner, makes it the next match on its ring and lets it start rested or not. A fighter who is in a match on another ring still holds it up.
- **With no connection** the scorekeeper still knows when a rest ends, because it was sent the time, so the match comes back by itself.

### One computer, several rings

A ring station is one ring. Choosing a ring on the start-up screen replaces whatever that screen was before. The **Scorekeeper** buttons on the desk's ring tiles work differently: each one adds its ring, so the organiser's computer can score several rings in several browser windows. That is meant for trying the app out, and for covering a ring whose station has failed. The desk then lists that one screen with every ring it holds.

## The overview screen

Open `http://<server>:3400/overview` on a TV away from the rings, or choose **Overview screen** on any ring screen's start-up page. It needs no code and no clicks.

- **One page of rings.** Every ring with something on, waiting or just finished has a tile, sized so the names read from across a hall: about 36 pixels high on a 1080p TV, the score larger. Up to twelve tiles fit one page (four by three). With more, they are split evenly over two pages, so 20 rings make two pages of ten. A screen with fewer rings draws each tile larger and lists more of what is to come on it. A ring with nothing on and nothing waiting gets no tile: such rings share one quiet line at the bottom ("Rings 4 to 20: no matches waiting").
- **A match under way** is the biggest thing on its tile: the ring number, the division and stage ("Pool B", "Quarter-final"), both fighters with a bar in their corner's colour, their clubs, the scores in the corner colours and the clock. "Sudden death", "Medical hold", "Overtime", "Time is up" and "Result to be confirmed" show as a yellow label that is hard to miss.
- **Between matches** the tile shows the result just confirmed for 30 seconds ("Just finished", the winner marked, how it ended), then the next pair as the main thing ("Next, get ready"). A final call goes straight to the pair being called, with the called fighter outlined and the countdown.
- **Long names on a roomy tile.** With a few rings on the screen, a long name and the division and stage ("Try-it longsword, Bronze match") take up to two lines instead of being cut short. With many rings they stay on one line.
- **Underneath each tile**, small: "Next" and "Then" (and "Later" when there is room), the same pairs the ring's own screens show on deck. A pair passed over says why in a few words: "Wren Cindershaw is on ring 4", "Marit Solberg is resting", "Marit Solberg: gear check", or "Waiting for" a fighter sent to the gear table. When nothing can start the tile says "Waiting" with the reason.
- **Who goes where next.** When there is room under the tiles (up to about eight rings on a 1080p TV) a strip lists the pair due next on every ring, so a fighter can find their name and their ring at a glance. With more rings the tiles take the room and the strip is left off.
- **A ring whose screen has gone quiet** shows "Not connected" in place of its score, so nobody reads a stale score as the current one. If the overview itself loses the server it says "Reconnecting", shows every running match as not connected, and carries on by itself when the server is back.
- **It turns its own pages:** the rings, then the pools and brackets. How long each page stays up is **Overview screen: seconds on each page** under **Settings**, **Event** (12 seconds unless you change it). Every overview screen turns the page at the same moment.
- **Announcements** run along the bottom: "Final call: Kaveh Darzi to ring 3" with its countdown, and the winner of a match for about fifteen seconds after the result is confirmed. With more than one thing to say, they take turns.

- **Pools** join the rotation after the rings, for every division whose pools are drawn. Each pool is a card: its name and ring ("Pool B, ring 2"), how many of its matches are fought with a thin bar, and its table (place, name, club, wins, losses and the first number the rule set ranks by). The people fighting a match of that pool right now are picked out with "on now", and someone who has withdrawn is marked "withdrawn" (they do not go on: the next person does). A finished pool says "Pool finished", and when the division takes the same number from each pool it marks who goes on (or says the desk settles it, when two people are level at the cut). As many cards as fit share a page, in two columns, each card as tall as its pool: four pools of five or six on a 1080p TV. The clubs are shown under the names unless leaving them out saves a page. With many pool and bracket pages, the rings page comes round again after every two of them.
- **Brackets** take the place of the pools once the bracket is made, drawn as a real bracket: a column per round, each match half way between the two that feed it, joined by lines, the winner marked and the loser dimmed, a match under way outlined in yellow with its ring, and places not known yet saying where they come from ("Winner of quarter-final 2"). The bronze match sits under the final. A double elimination bracket is the winners bracket, the losers bracket (drawn as it is really fought, with the losers who drop in from the winners bracket) and the grand final with its "If needed" second match. A division marked final stays in the rotation for ten minutes with its first three places, then drops out. The desk and the live page draw the same bracket; there it scrolls sideways in its own box, with **Earlier rounds** and **Later rounds** buttons on a phone.
- **Brackets in sections you can read across a hall.** A bracket of eight fits one page. A bigger one is shown in sections of at most four first-round matches, each followed for as long as its matches stay inside it, then a page with the closing rounds. When the bracket is shared by several rings, each ring's part is a section ("Open longsword bracket, ring 2"). On one ring it is cut into halves, quarters and so on. A section with more than four rounds (a losers bracket has twice as many as the winners bracket) is shown three rounds at a time, every match where it sits in the whole tree, so names stay about 28 pixels high or more on a 1080p TV.
- **Scorecards.** When a result is confirmed, every overview screen showing that ring or that division pops up the match's scorecard: both fighters in their corner colours, the score, the winner, how it ended ("Sudden death", "Forfeit", "Winning lead"), and the division and stage. Several at once wait their turn. While the screen is showing a match under way, a card never covers it for longer than one card's time: the screen stays clear for that long before the next card. A result only pops up within a minute of being confirmed, so a screen switched on later does not replay old ones. How long a card stays up is **Overview screen: seconds a scorecard stays up** under **Settings**, **Event** (8 unless you change it, 0 turns scorecards off).

### Telling each overview screen what to show

An overview screen that was set up from the start-up page ("Overview screen") is listed on the desk's **Rings and screens** page, with what it shows now. Press **What it shows** beside it and choose, with no keyboard at the TV:

- **Everything, in turn** (what every screen does until told otherwise).
- **Chosen rings only:** their tiles (larger, as there are fewer), the pools fought on them, the parts of a bracket they run, and only their final calls, winners and scorecards.
- **Chosen divisions' pools and brackets:** only those pages, and only those divisions' announcements and scorecards.
- **One part of a bracket, all the time:** for example one ring's part, or the closing rounds. Until that part exists, the screen shows the division's own pages.

The screen picks the change up within about four seconds. A screen opened straight at `/overview`, with no start-up, has no setting and shows everything.

**Telling the TVs apart.** **Show its name**, beside an overview screen on **Rings and screens**, makes that TV show its name large for about 10 seconds (it hears within about four). **Rename** gives it a name you will know, such as "TV by the door".

## The live page for phones

`http://<server>:3400/live` is for spectators and fighters. The desk shows the address on the **Rings and screens** page, under **Screens for everyone**, with the server's number (not `openring.local` or a secure `https://` address, which some phones cannot open or warn about), and **Make a poster with a QR code**: a printable poster with the address in large letters, a QR code made in the browser with no internet, and a line for the spectator Wi-Fi's name. If the server does not know its number yet (the desk was opened at a name and no phone or screen has used the number), type it on the poster page from the server's own screen. The printed fighter schedule carries the same address and QR code.

The page has five tabs, which stay at the top while you scroll:

- **Now:** one card per ring, every ring once, in ring order. A ring with a match on shows both fighters with their corner colours, the score in large figures, and the clock or how the match stands ("Sudden death", "Medical hold"). A match the rules have ended but the table has not confirmed says so: "Match over: Rowan Pike wins by 8. Waiting for the table to confirm." A ring between matches names the next pair ("Next: Kaveh Darzi against Oscar Whitlow"), with a final call or the reason a pair is held back (a fighter on another ring, resting, or waiting for a gear check). A ring with nothing at all says "No matches waiting".
- **Next:** each ring's next few pairs, on deck first, with a button for the whole list. Matches go in this order. Each match after the one on deck says about when it may start ("About 11:40", or "Soon" once that time has come round), with the note "Times are a guess and can run early. Be at the ring 30 minutes before." (see [On the day: rough times on the live page](#on-the-day-rough-times-on-the-live-page)).
- **Results:** final placings for each division the organiser has marked final, then every confirmed result, newest first, worded shortly ("Freya Lindqvist beat Marit Solberg 12 to 4", with "Sudden death" or "Forfeit" when that is how it ended). A division filter narrows the list. Tap a result to open its scorecard: how it ended and every exchange that counted, in order, with the clock reading for each, in the division's corner names. An exchange that was taken back is left out, and nothing private is shown.
- **Brackets:** every division, including those not drawn yet, each with a plain status ("Pools under way", "Bracket not drawn yet", "Final placings"). Pick one to see its placings, its bracket (slide it sideways inside its box) and its pool tables, with the people fighting now picked out.
- **My fighters:** search by name or club and star up to five people. For each, the page says when and where they fight next ("On now on ring 2", "Next on ring 3", "Ring 3, 2 matches before theirs, about 11:40", or "Final call: go to ring 3 now"), what they still fight today by division and pool ("Longsword, Pool A: 4 matches on ring 2, about 10:30 to 11:15") with the same note about times, and under **Pool, bracket and results** their place in their pool with the table, their path through the bracket in plain words ("Semi-final: beat Rowan Pike 7 to 3"), their placing and their results. A person who has withdrawn shows only "Withdrawn". The stars are kept on the phone.
- **Corner colours:** every name has a small square in its corner's colour, outlined so a black or a white corner still shows. Screen readers hear the corner's name.
- **Several days:** Results and Brackets start on **Today**, with a button for each day, and **My fighters** says which day someone fights next (see [Events over several days](#events-over-several-days)).
- **Final calls** show under the tabs on every tab.
- **The top of the page** shows the event's logo, if it has one, its name, and "Updated a few seconds ago", or that the page is not connected and keeps trying.

**Linking to one tab.** Add the tab to the address: `/live#now`, `/live#next`, `/live#results`, `/live#brackets` or `/live#my-fighters` (or `/live?tab=next`). A poster's QR code can open straight on the tab you want. Otherwise the page opens on the tab last used on that phone, or on **Now**.

It only reads. It has no buttons that change anything and needs no sign-in. It asks the server for news at the pace the server sets (every five seconds, up to fifteen while the server is busy) and stops asking while the phone's screen is off or the page is in the background. The overview and the live page read the same small address, which the server works out at most once a second however many phones ask, and a phone that already has the latest picture is told "nothing new" instead of being sent it again.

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

Both in Chrome or Firefox. A tablet or phone can be the scorekeeper's screen too, with no TV scoreboard, but none has been tried at a real event: score a practice match on it first. The browsers built into TVs are not supported.

### Finding the server

Ring screens never have an address typed into the app: every page talks to whichever server it was loaded from. Nothing in the code names a host.

You type the server's address into each ring screen's browser once (for example `http://192.168.1.20:3400/start`). The [setup guide](setup/2-server.md) shows how to give the server the name `openring.local` so nobody types a number at an event. The [ready-made images](setup/0-easy-install.md) do this for you: the server stick answers to `openring.local`, and a ring station written from the ready-made SD card looks for it by itself, with the server's number as the fallback (shown on the server's own screen).

### Ring station settings

A ring station's Wi-Fi, server address and screens can be changed without taking its SD card out, in two ways:

- **From the desk**, while the station reaches the server: **Ring stations**, under More. Each station shows its name, its ring (from the screen heard from at its address; change the ring on the station's own screen with **Change ring**), when it was last heard from, its version, its network, the screens and touch devices it found, and its settings, each explained on the page. **Change the Wi-Fi** (network name, password and country), **Change the screens** (which touchscreen, which ribbon cable socket, which screen shows the scorekeeper page, which way round the picture is, and whether the TV shows the scoreboard), **Change the server address** and **Rename**. The station collects the change within a few seconds and says on the page what came of it. **Take the change back** works until it has. A Wi-Fi password is sent to the station once and never shown again, on the page or anywhere else.
- **On the station itself**, when it cannot reach the server (the wrong Wi-Fi at a new venue, say): tap **Station settings**, at the top right of its "Looking for the OpenRing server" screen, or **Settings** in the top bar of its scorekeeper page (beside Change ring, at any time, even during a match), or small at the bottom of its start page. If the station loses the server while it shows the scorekeeper page, it offers **Station settings** itself after about half a minute, in a small window in the top right corner of the touchscreen saying **Cannot reach the server**; the scorekeeper page stays open underneath, and the small window goes once the server answers again. The settings screen fills the touchscreen and needs no keyboard: it shows the station's version, address, Wi-Fi, server address and screens, then **Wi-Fi**, **Server address** and **Screens**, one step at a time, with its own keys for typing and a big **Back** and **Close** on every step. It asks for no event code, so a station that has lost the server can always be fixed by whoever is at it; nothing changes until **Save** is tapped.

Either way the change is written into `openring.txt` on the station's SD card, which stays the record of its settings, and a new touchscreen restarts the station once (about a minute).

**Finding the Wi-Fi on the station.** The settings screen's **Wi-Fi** step searches for networks when it opens and when you tap **Search again**, and lists them strongest first, with the signal, a lock on those with a password and **in use** on the station's own. An open network needs no password. A Raspberry Pi keeps its Wi-Fi off until it knows its country, so if none was set (in Raspberry Pi Imager or `openring.txt`) the step asks for the country first, with buttons for the usual ones; tapping one sets it at once and the station searches.

**A new Wi-Fi never cuts a station off.** It is added beside the network the station is on, never in place of it. If it is in range, the station tries it: with a wrong password, the station goes back to the network it was on and says so. From the desk, the station also goes back if this server does not answer on the new network. If it is not in range (the next venue's, say), the station keeps it and joins it by itself when it is. The network before is kept too, to go back to; only an older one is removed, and only once the new one has connected.

### Updating, restarting and checking a ring station from the desk

After you update the server (Settings, **Updates**), its ring stations follow by themselves: each one hears within a few seconds that the server holds a newer ring station update, and updates within a minute or two. **Stations update when no match is running on their ring. A station in the middle of a match updates as soon as the match ends.** The station's screen says "Updating this station" for about a minute.

On the **Ring stations** page each station's version shows with how its update is going: **Up to date**, **Behind** (with the version the server offers), **Waiting for its match to end**, **Updating**, or **Update failed** with the reason (it tries again by itself, waiting longer each time).

- **Update now**, on a station that is behind, asks it to look for its update straight away instead of in a minute or two (or after a failed try). It still waits for a match on its ring.
- **Update all stations**, at the top of the page, shows only while some station is behind, and asks all of them at once.
- **Restart** restarts a station after asking you to confirm. It is refused while a match is running on the station's ring, with **Restart anyway** for when you must (the match cannot be scored for about a minute; entries waiting on its scorekeeper page are kept). The page then says **Restarting** and **Restarted**.
- **Diagnostics** asks a station for a report on how it is: its version, Raspberry Pi model, system, how long it has been running, its addresses and Wi-Fi signal, the screens and touch devices it found, its last 200 log lines, its last update and change of settings, its `openring.txt` and `config.txt` lines, and its disk space. It arrives within a few seconds; **Show the report**, then **Copy** or **Download as a text file** to send to whoever helps you. Passwords are never in it, and it is kept on the server only until the server restarts.

Every one of these needs the organiser sign-in.

**Stations from before 0.4.0** (such as 0.3.0) do not report to this page, so these buttons cannot reach them. The page still lists them, under **Other ring stations and screens**, with their address, version, ring and when they were last heard from: restart such a station (switch it off and on) when no match is running on its ring, and it updates itself from the server; then its settings appear on the page. Without a restart it updates within the hour. The same list shows a scorekeeper screen at an address where no ring station reports, such as a laptop or tablet used as a ring.

### When the connection drops

The scorekeeper screen keeps working. It shows **Offline** and how many entries are waiting, keeps the clock running, lets you finish a match and start the next, and sends everything in order when the connection returns. Entries are saved on the device as they are made, so they survive the page being reloaded or the browser being restarted.

Two honest limits:

- If the page is reloaded **while** the server cannot be reached, the browser shows its own error page until the connection is back. Nothing entered is lost: open the page again once the server is reachable and the waiting entries are sent.
- Entries are saved in the browser's own storage on that device. Do not use a private or incognito window for scoring, and do not clear the browser's site data during an event.

Keep a paper score sheet at every table anyway.

## Running a division: pools and a bracket

Every division has a page of its own: on the desk's **Divisions** page, press **Open the division**.

- **The steps** come first: set up the division, add the people, check people in, make the pools, put the pools on rings, fight the pool matches, confirm who goes through, fight the bracket and finish the division (a pools only or bracket only division shows only its own). Done steps are one line with a tick; the current step is open with what it means, why it matters, what to do now and one main button; later steps are one grey line. When the current step cannot be done yet it says exactly why and links to what fixes it ("Only 1 person is entered. A pool needs at least 2." with **Add people**).
- **Below the steps**, only what the division has reached: its people and seed numbers before the draw, the pools as a compact grid (each card has its name, ring, progress and top rows; open one for its whole table, with **Previous pool** and **Next pool**, or jump with **Go to a pool**), the bracket, the placings, and its matches: by default only what is on now, next on each ring and the latest results, with **Waiting**, **Finished** and **All**, a pool filter, and 25 at a time.
- **All settings**, folded at the end: name and day, rules, format, gear and check-in, people and seeds, withdrawals.

### Adding a division

**Add a division** on Divisions (and the Next step guide's button when there is none) opens a wizard, one screen a question, with **Back**, **Next** and "Step 2 of 6". The usual answer is already picked and marked "(most events)", so pressing **Next** on every screen gives a normal division: pools of about 6, then the best 8 overall into a single elimination bracket with a bronze match, gear checked at the check-in table.

1. **Name and day.** The day only on an event of several days.
2. **Rules.** Each rule set in one line, such as "First to 7 points, or 90 seconds." **What scores what** opens the detail, and **What the scorekeeper taps** shows a picture of their buttons. If none fits, **Make your own rules** opens the rules editor (see [Making your own rules](#making-your-own-rules)). A division named for a weapon ("Rapier round robin", "Sabre, beginners") starts with the newest rule set named for the same weapon, when there is one; with none, the usual rule set is picked and the step says so.
3. **Format.** Pools then a bracket, pools only, a round robin (everyone fights everyone), pools then a final pool, or a bracket only, each with a small picture and a line about it. Under **Change the details**: about how many people in each pool, with what it means ("Pools of 6 mean 15 matches each", and a warning above 8); for a round robin, how many matches it means; single or double elimination; the bronze match or the bracket reset; how many go through.
4. **Gear checks.** At the check-in table, at the ring with a sticker, a full check at the ring, or no gear check in OpenRing. Each says what the volunteers will do. "No gear check" also means the draw takes everyone entered, checked in or not.
5. **People.** Tick people already in the event (find them by name or club) or type new ones. Optional: **Skip for now**.
6. **Summary.** The division in plain sentences, each with **Change**, and **Create the division**, which opens its page.

A new event starts with one empty division called "Open". Rename it, fill it or remove it. It does not count as one of your divisions until you say so: on Today press **Use the starter division**, or on Divisions **Use it** or **Remove it**. **Remove the division** (on Divisions, under **More**, for a division with no matches) says how many entries go with it before it does anything.

Nothing is saved until **Create the division**. With the same name, rule set and format, the wizard makes exactly the division the old one-card form made.

### Format

- **Pools only:** everyone in a pool fights everyone else in it. The pool tables decide the placings.
- **Pools, then elimination:** the pools first, then the best go on to a knockout bracket. The usual choice.
- **Elimination only:** a knockout bracket from the start.
- **Round robin: everyone fights everyone.** The whole division is one pool, and its table decides the placings. See [Round robin](#round-robin).
- **Pools, then a final pool:** the pools first, then the best few (usually 4 to 6) fight a final pool, everyone against everyone, whose table decides 1st, 2nd, 3rd and onwards. See [Final pool](#final-pool).

Choose the format when you add a division, or on its page until the pools are drawn. With a bracket you also choose the **kind of bracket**, single or double elimination (see [Double elimination](#double-elimination)), whether a single elimination bracket has a **bronze match** (the two beaten semi-finalists fight for third; without it they are both third) and **how many advance**: a number overall (the best across every pool) or a number from each pool. The kind of bracket can change until the bracket is made. Swiss is not built yet. The division's format is stored as plain text so it can be added later without changing the data file.

### Round robin

Everyone in the division fights everyone else once, in one pool called Pool A, and its table decides the placings, exactly as a pool table does (the same ranking, the same ties, the same lots or tie-break matches). People x (people - 1) / 2 matches: 6 people fight 15 matches, 8 fight 28, 12 fight 66.

- **All its matches are on one ring**, because a pool has one ring. That is what limits it: a round robin takes **at most 16 people** (120 matches, about 8 hours at 4 minutes a match before any rest). The draw says how many matches it means, and above 10 people it warns that the day is long and suggests pools, then a final pool. With more than 16 people ready, the draw step says why it cannot be made and links to the format.
- **The draw** has nothing to choose: everyone goes into the one pool, in an order drawn at random (the order only decides who fights whom first). Seeds and clubs make no difference.
- The steps are those of pools only: round robin drawn, matches on the ring, round robin finished, placings and marked final. There is never a bracket step.

### Final pool

"Pools, then a final pool" runs the pools as usual. Who goes on is chosen exactly as for a bracket: a number overall or from each pool, the cut shown and explained, a tie across the cut settled by lots or a tie-break match, and nothing made until you confirm. Unlike a bracket, the order the finalists go in decides nothing (everyone fights everyone), so only a tie **across the cut** has to be settled. 4 to 6 is usual (4 make 6 matches, 6 make 15); at most 16.

- **Confirm who goes through and draw the final pool** puts every final pool match on one ring, chosen in the step (the ring with the shortest queue until you choose). Until one of its matches starts, the final pool can be taken back on the division's page, so a pool result can be corrected.
- **The final pool is shown like any pool**, named "Final pool": on the division's page, on Pools and brackets, on the overview's pool pages (once it is drawn the overview shows it instead of the pools) and on the live page. The scorekeeper and scoreboard say "Final pool". The results file has its table after the pools, and its matches named "Final pool".
- **Placings:** the final pool's table decides 1st, 2nd, 3rd and onwards. Everyone else is placed after them by the overall pool standings.
- **A tie in the final pool**, for 1st or any place, follows the same ranking as every pool table. People still level on everything **share the place** ("1=") unless you settle it: **Add tie-break matches** (sudden death unless you untick it) puts a tie-break match for every pair on the final pool's ring, and the table says "Placed by a tie-break match". Lots are not drawn in the final pool, and lots drawn in the pools never carry over into it.
- **A finalist who withdraws:** before any final pool match starts you can take the final pool back, so the next person in the standings moves up. After that their matches go to their opponents as forfeits, and they keep the place their results earn, marked withdrawn.
- **Over the website link** the final pool is sent as one more pool table, named "Final pool", after the pools; the placings say who won.

### Drawing pools

- **Pick one of the ready-made choices.** Each says how many pools and people, how many matches, how many fights each person gets and about how long it takes on your rings: "2 pools, 6 or 7 people each. 36 matches, 5 or 6 fights each, about 1 hour 25 minutes on 2 rings". The best for most events is marked and already picked. The time is the fighting on the busiest ring, before any rest. For any other number, open **A different number of pools**; it warns above 8 in a pool. Then press **Show me the pools**.
- **Who is drawn.** Only people entered in the division (not withdrawn) are drawn, and, unless the organiser switches it off on the division's page, only those who are checked in with their gear passed for this division. The draw lists who it left out and why ("Not checked in", "Gear needs fixing: gorget missing"). Pool sizes never differ by more than one.
- **You see the pools before anything is saved.** Press **Use these pools** to keep them, or **Shuffle again** for others. The page says the pool sizes, and any pool where clubmates could not be kept apart.
- **Clubs are spread** across the pools as evenly as possible, unless the organiser switches **Spread clubmates** off on the division's page (it is on unless changed). People with no club are never treated as clubmates. It is best effort and never stops a draw. Switched off, the draw is seeded and otherwise random, and says nothing about clubmates. Changing the switch only changes the next draw, never pools already accepted.
- **Seed numbers** are optional, on the division's page before the draw: 1 is the strongest. Seeded people go in first, strongest first, in a snake (pools A, B, C, then C, B, A), which keeps the strongest apart. Everyone else is drawn at random around them.
- **Each draw has a draw number.** The same people, the same number of pools and the same draw number always give the same draw, so **Shuffle again** gives a new one, and **Repeat an earlier draw** brings back one you saw before.
- **Until the first pool match starts** you can move a person to another pool (open the pool, then **Move** at the end of their row in its table), draw again, or discard the pools (under **Change the pools** in the step), also once the matches are on the rings: drawing again takes them off and puts the new pools' matches on. After that the pools are locked, and the page says why: results already depend on who is in which pool. A final call counts as a start.
- **Arrived after the draw.** Someone entered who checks in after the draw was made is not in it. The check-in message says so ("... is checked in, after the draw for Open longsword, so they are not in it"), the division's page lists them under **Arrived after the draw** with what can still be done (draw again until a pool match starts; with a bracket only, take the bracket back until a bracket match starts), and Today lists them under **Needs attention**. The fighter schedule says "not in the draw" for anyone entered who was left out of it.

### Pool matches

**Put the pool matches on the rings** makes every pairing in each pool exactly once and adds them to the end of the pool's ring, in round order. Each pool has its own ring, chosen on the page, which says what each ring will have to do: "Ring 1: Pool A. 15 matches, about 1 hour." When one ring has much more than another, **Share them out evenly** moves the pools for you. Inside a pool the order spaces each fighter's matches out: in pools of five or more nobody fights twice in a row, and in pools of three or four only as often as the size makes unavoidable. Red and blue are shared out so nobody is red more than once oftener than blue. Pools that share a ring take turns round by round. Pool matches are scored at the rings like any other match, and the scorekeeper and scoreboard say "Pool B".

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

A rule set can also **average by matches fought**, for pools of different sizes (both rule sets that come with the app do, from priority targets version 6 and fixed afterblow version 4: every number in the table is then per match fought, and wins get a column of their own), and names its **last resort** for people still level on everything: a tie-break match, or drawing lots. Neither is ever used by itself: the organiser presses **Draw lots** or **Add tie-break matches**, and the table then says "Placed by drawing lots" or "Placed by a tie-break match". People still level share a place ("2="). Tie-break matches are **sudden death matches** unless the organiser unticks that box: the scorekeeper presses **Start sudden death** and the first clean exchange wins. A full tie-break match that ends level at time goes to sudden death like a bracket match.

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

Once the division's last match is confirmed: first, second, third and fourth (two thirds when there is no bronze match), then everyone else who was in the bracket by the round they went out in, then everyone who did not reach the bracket in the order of the overall pool standings. A division with pools only, or a round robin, takes its placings straight from the pool tables. A division with a final pool takes its top placings from the final pool's table, then everyone else from the overall pool standings. The placings are shown as **provisional** until the organiser presses **Mark this division final** (which can be taken back). When a place from 1st to 3rd is shared, the step says so plainly above the button ("1st place is shared by Ana Reyes and Bo Lind."), and so does the confirm; where the ranking can still settle it (pools only, a round robin, a final pool), **Add tie-break matches** is right there. Two thirds with no bronze match are by design, and the step says that instead. A final division's results cannot be reopened until "final" is taken back.

### Results as a file

**Download the results (.csv)** on the division's page gives one file with three parts (its columns are named after the division's corners, see [Colours and logos](#colours-and-logos)): the placings, the pool tables (every number behind the ranking), and every pool and bracket match with its stage, ring, both fighters and clubs, the score, the result, how it ended (as a code and in words), start and finish times, the rule set, and each fighter's HEMA Ratings id and consent. Private notes are never in it. The HEMA Ratings layout is later work, and can be made from this file.

## Sudden death

A match that needs a winner (a bracket match, the bronze match or a tie-break match) can be level when time runs out. What happens then is the rule set's **sudden death** setting. Both bundled rule sets use sudden death. Pool matches are not affected: they may end level, as the rule set's "level scores" setting says.

- The scorekeeper sees **Level at time. Go to sudden death** and presses **Go to sudden death** when the referee says so. That is an entry in the match record like any other: it can be taken back with **Undo**, it survives a reload, and one made while the ring was offline is sent once the connection is back.
- **The first clean exchange wins:** a hit with no afterblow. A double or an afterblow exchange scores nothing and the match goes on. A ring-out or a penalty point that puts one fighter ahead decides it too. The winning hit adds its points, so a sudden death win at 1 all on a 3 point hit shows 4 to 1.
- **The clock** has no time limit in sudden death unless the rule set gives one (`suddenDeath.timeLimitSeconds`). With none, the clock counts up from where sudden death began, so the scoreboard shows how long it has gone on.
- **A doubles limit** can be set (`suddenDeath.doublesLimit`, none unless set). When it is reached, or sudden death's own time runs out, sudden death stops and **the referee decides the winner**. The scorekeeper taps the winner (two large buttons in place of the scoring buttons, as nothing more scores) and confirms. The result says "wins on the referee's decision after sudden death". This was chosen over "both fighters lose" because a bracket needs someone to go through.
- The scoreboard shows **Sudden death, the first clean hit wins** in large type over the scores, and the overview's ring tile says "Sudden death".
- The result is confirmed the same two-step way as any result.

## How a match can end

- **As the rules decide:** on a lead, a points cap or time. Time running out does not make a match final: the scorekeeper confirms the result, and until then the clock can be put back and the match carried on.
- **In sudden death:** see [Sudden death](#sudden-death), including the referee's decision when sudden death runs its course.
- **Forfeit:** "Not here" beside a fighter before the match starts, then confirmed by the scorekeeper once the final call has run out. See [A fighter who is not here](#a-fighter-who-is-not-here).
- **Could not continue:** from a medical hold. Who wins is a rule set setting: the referee decides (the default), the fighter who can continue, or the score as it stood. An optional private note is kept for the organiser and never shown on a scoreboard.
- **Disqualification:** when a penalty step in the rule set says so.

After a result is confirmed, only the organiser can reopen the match, from the desk.

A match cannot be started while one of its fighters is in a match on another ring that has started and not finished. See [Several rings at once](#several-rings-at-once).

## Rule sets

A rule set says what each kind of hit scores, how afterblows, doubles, ring-outs and penalties work, how a match ends, and what happens on a tie. Two come with the app, and you can make your own in the browser.

### Making your own rules

Under **Settings**, **Rule sets**, find the rules nearest to yours and press **Make your own from this**. Seven short screens follow, with every answer already filled in, so **Next** keeps it:

1. **Name.**
2. **What a hit scores.** Groups of hits, the points for each, and the places on the body in it.
3. **Both hit.** What an afterblow and a double score.
4. **Ring and penalties.** Stepping out, and what each penalty costs the first, second and third time.
5. **End of a match.** Time, points, a lead, and what happens when it is level.
6. **Pool ranking.** What puts one fighter above another.
7. **Check and save.** What you changed, before and now. If something cannot work, such as a match that could never end, the screen says what and takes you to it.

The rules you started from stay as they are. Your own can be changed later with **Change these rules**, which saves a new version. After saving, the page lists the divisions still on the old rules, so you can move them over. Matches already started keep the rules they began with, so a change never alters an old result.

### Reading a rule set

Every rule set has a **Read this rule set** page: on the division's page under **Rules and scoring**, or under **Settings**, **Rule sets**. It explains the rule set in plain words, worked out from its settings, so it always matches what the scorekeeper's screen does:

- where the rules come from (its description and source, with a link when the file has one),
- what each call or target scores, and what the scorekeeper records unless a division chooses otherwise,
- afterblows, doubles and the doubles limit,
- ring-outs, each kind of penalty step by step, and where penalty points go,
- how long a match lasts and how it ends (time, a points cap, a winning lead, a level score, an injury, a fighter who does not appear),
- sudden death,
- how pools are ranked, in order, and the last resort.

**Print** gives a clean black on white copy for the ring table, with no menu. **Compare** (on the same page, or under **Settings**, **Rule sets**) shows two rule sets side by side, every line marked **Same** or **Differs**.

### The two that come with the app

Both are written for this app, in the style of common longsword rules. They are not any event's official rules: check the organiser's own rules before relying on one, and change a copy if they differ.

- **Priority targets longsword** ([`rulesets/priority-targets-longsword.json`](../rulesets/priority-targets-longsword.json)): a high priority hit scores 3, a low priority hit 1, a clean disarm 3, a ring-out gives the opponent 1, one afterblow is compared by priority (the higher priority hit scores 1), penalties go warning, 1 point, 3 points, and a match ends at 120 seconds or on a 7 point lead. Pools are ranked by **wins minus losses, then clean exchanges minus dirty ones**, each per match fought, and anything still level is settled by drawing lots. Penalty points going to the opponent, a clock that runs until stopped and the 60 second final call are this app's own choices.
- **Fixed afterblow longsword** ([`rulesets/fixed-afterblow-longsword.json`](../rulesets/fixed-afterblow-longsword.json)): first to 7 points or 90 seconds, a pool match level at time plays on until the next point and a bracket or tie-break match goes to sudden death, an afterblow takes 1 point off the first hit, a double scores nothing, a 1 point white card and escalating safety cards. Its pools are ranked by an **indicator**: wins, then points difference, then fewest doubles, each per match fought, with a tie-break match as the last resort. It is in the style of events that fence with a fixed cost for the afterblow, not a copy of any one event's rules.

The priority targets rule set is now **version 6**, and the fixed afterblow one **version 4**: both average pool rankings by matches fought, so pools of different sizes compare fairly. A division made before keeps the version it was made with, and ranks by totals as it did, until you choose the newer version for it under **Rules** on its page; when its pools are not all the same size, its page says so. Version 5 and version 3 added where the rules come from (rule set file format 4, with the optional settings `source` and `sourceUrl`). Version 4 and version 2 added sudden death for matches that need a winner (file format 3). Version 2 of priority targets added the 60 second final call, and version 3 added how pools are ranked. A rule set file from before sudden death existed has none, so it behaves as it always did, and a file from before sources existed simply has none to show. A data file from an earlier version keeps its older versions beside the new one, and its divisions and matches stay on them until you choose the newer version for a division on the desk. A rule set saved before rankings existed (file format 1) is ranked the usual way: wins, then points difference, then points scored, then head to head, then lots.

**Moving rules between servers.** Under **Settings**, **Rule sets**, **Move rules between servers (files)** saves a rule set as a file and reads one in. The app checks the file and explains problems in plain words. In a file, `source` says where the rules come from and `sourceUrl` holds a link to them. A file that changes rules already on the server needs a higher `version` number; the editor does that by itself.

### What the scorekeeper taps for a hit

Referees do not all call a hit the same way, so each division chooses how much is entered for a hit, on its own page under **Rules and scoring**. Each choice shows a small preview of the scorekeeper's buttons under the division's rule set, and how the scoreboard words a hit:

- **Points only:** the scorekeeper taps who scored and how many points. Fastest. ("Red: 3 points")
- **What the referee called** (the usual choice for the bundled rule sets): the scorekeeper taps the call the referee makes, such as "high" or "low", and the points come from the rule set. ("Red: high priority, 3 points")
- **Exactly where the hit landed:** the scorekeeper taps where the hit landed: head, arm, body, leg and so on. The points come from the rule set. The most detail, kept for looking back at later, and the slowest to enter. Only offered when the rule set lists targets. ("Red: hit to the head, 3 points")

The points are the same whichever is chosen, because the rule set maps a target to its call and a call to its points. Only what was actually entered is stored, and the scoreboard words the exchange from that. With a quicker choice the scorekeeper can still add the detail to one exchange when wanted.

## Colours and logos

On the desk, under **Settings**, on the **Colours and logos** tab.

- **The two corners.** Each has a name and a colour: "Red" and "Blue" in the colours the screens have always used, until you change them. Pick a ready-made pair (red and blue, black and white, yellow and blue, orange and blue, green and purple) or set your own names and colours with the colour picker. Every pair offered is checked to read on a TV and to stay easy to tell apart for the common kinds of colour blindness.
- **Warnings, not refusals.** The desk says in plain words when two colours look alike, when they may look alike to people who are colour blind (red with green is the usual problem), or when a colour is a mid tone where neither black nor white writing stands out. It still saves them. Writing on each colour is made white or black, whichever reads better, and a colour as dark as the screens' background gets a light edge so it still shows as a box. Two corners with the same name are refused, because nobody could tell from the words which side is meant.
- **Everywhere the corners show.** The scorekeeper ("Gold scored", "Penalty against Silver"), the scoreboard, the overview, the live page, the division page and the desk all use the names and colours, and so do the words for each exchange and each result ("Rowan Pike (Gold) wins by a 7 point lead"). The scoring record itself always says red for the first corner and blue for the second, so changing the look never changes a score or an old result.
- **The results file** names its columns after the corners ("gold score", "silver club") when they are not red and blue, and says at the top which corner is which in the data file.
- **A logo** for the event: a PNG, JPEG, WebP or SVG file up to 1 MB. It is kept inside the data file, so a backup carries it and it shows with no internet. It shows small at the top of each scoreboard (above the scores, never over them), in the overview's and the live page's headers, and on the desk. An SVG file with a script in it, or one that loads anything from elsewhere, is refused with the reason.
- **A division's own look.** A division can have its own corners, its own logo, both or neither. Whatever it does not set comes from the event. The overview shows a division's own logo beside the ring number on that ring's tile.
- **Saved looks.** Save the event's or a division's look (corners and logo) under a name, such as "Club open look", and put it on the event or any division later. Rename or delete it. A saved look is a copy: changing or deleting it later changes nothing that already uses it. **Export** downloads a look as a small file with its logo inside, and **Import a look file** adds one on another event's server.

## People and divisions from a spreadsheet

On the desk's **Fighters** page, press **Import from a spreadsheet**, or download the template from the bottom of the page. The template has the right columns for your event:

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

In the desk's menu, choose **Check-in** (`/desk/check-in`). It is made for one person with a phone or a laptop at the door. It needs a sign-in: give each door volunteer their own **check-in helper** sign-in (under **Settings**, **Organisers**, see [Organisers and passwords](#organisers-and-passwords)) rather than an organiser's. A check-in helper can do everything on this page except **Withdraw from the event**, which is left to the organisers.

- **Find a person** by typing part of a name or a club. The search box stays at the top as the list scrolls, and while a name is typed the filters fold to one line (**Show the filters** opens them), so on a phone the people found sit right under the box, above the keyboard. Choose a **Division** to list only the people entered in it, and **Everyone**, **Not checked in** or **Gear to check**. The three work together: for example the women's division, gear to check. The line under the filters counts what is listed: people, checked in, gear passed and gear to check (for the chosen division, or all). Someone withdrawn from every division listed is still shown, marked withdrawn, but is not counted and is not under **Not checked in**, so the counts here and on **Today** agree. What a tap did shows just under the search box.
- **One row per person**: their name, club, whether they are checked in, and their gear for each division (or the chosen one) as a short status. **Check in** is on the row itself: one tap. It can be undone until the person's first match starts; after that they stay checked in.
- **Where they fight.** Once a division is drawn, the row says, for each of their divisions, their pool (or the bracket), its ring and about when, in the live page's words: "Longsword: Pool A, ring 2, about 10:30", "next", "on now" or "final call". So the door can tell each person where to go.
- **Withdraw from the event**, in a person's open row, withdraws them from every division they are still entered in at once. It first lists what happens in each division, with the usual choices (their remaining pool and bracket matches go to their opponents as forfeits), and takes one reason and one note for the organiser. A division where a match of theirs has started is left alone and named: finish that match at the ring first. A withdrawal is taken back on each division's page, as below.
- **Tap a person** to open their gear controls. Gear is checked for each division they are entered in, because each weapon has its own kit. **Show the checklist** reads it out, then **Passed**, **Needs fixing** or **Not yet**. **Needs fixing** asks what to fix: tap items from the checklist or write a short note. The note shows at the door and on the division's page, never on a public screen. The row also shows the last check (who and where) and the earlier ones.
- **The checklist** is a division setting, edited on the division's page under **Check-in and gear**, one line each. Until it is changed it is the standard list: mask with a back of head cover, jacket, gloves, gorget, knee protection, elbow protection, groin protection, and the weapon checked. It is a division setting rather than part of the rule set because the same rules are fought with different kit.
- **The draw.** The division's page has the switch **Only people who are checked in with their gear passed go into the draw** (on unless changed). Off, everyone entered is drawn as in earlier versions. It also applies to the seeding of a division with no pools. In a division that checks gear at the ring, the switch takes everyone who is checked in (see below).
- **Several days:** people check in once on each day they fight, and the page lists one day's divisions (see [Events over several days](#events-over-several-days)).
- A link such as `/desk/check-in?division=<id>&show=gearToCheck` opens the page already filtered. The desk's Divisions page has an **Its check-in** button for each division.

## Gear at the ring

Some events check gear at a table by the door and put a sticker on it; the ring then only looks for the sticker. Others check the whole kit at the ring. Each division chooses, on its own page under **Check-in and gear**, **Gear at the ring**:

- **None:** gear is checked at the door only, as in earlier versions. A division from an earlier version is set to this.
- **Check the sticker:** the scorekeeper confirms each fighter's gear shows the check sticker, once. One tap per fighter: **Sticker seen** or **No sticker**.
- **Full check at the ring:** the scorekeeper goes through the division's gear checklist with each fighter, once, with **Gear passed** or **Gear failed** (and, if wanted, what failed).

### The gear check round

Gear is checked at the start, before the ring's matches begin, not just before each fighter's match.

- **When a division's matches are put on a ring** (its pool matches, or a bracket's first matches), the scorekeeper's screen opens **Gear check before the first match**: everyone due to fight in that division on that ring, each listed once, in the order of their first match. It shows how far it has got ("9 of 12 checked").
- **Work it in any order.** People who are not there yet can be left for later. While a match is waiting to start, the list takes over the scorekeeper's screen; **Back to the match** folds it to one line with **Open the gear check list** (with no match waiting it is the page itself, and **Hide the list** folds it). It folds by itself while a match is under way.
- **A match can start as soon as both of its fighters are checked.** The ring does not wait for the whole list. Its next match is the first one whose fighters are both checked, the same way it passes over a fighter who is busy on another ring or resting. A match passed over says **Waiting for gear check:** and the name, with a button to open the list.
- **One check per fighter per division.** Someone checked before their pool matches is not checked again before their bracket matches, or on another ring, in the same division. Each division checks its own gear, because each weapon has its own kit.
- **People checked at the gear table before the event** are still checked at the ring when the division says so: with **Check the sticker**, the round is the sticker check. With **None**, nothing changes.
- **No sticker, or a failed check, sends the fighter to the gear table.** The scorekeeper confirms it in one more tap. Every match of that person in that division waits, the ring carries on with matches that can start, and their gear goes back to **Needs checking** with a note ("No sticker at ring 3").
- **The desk is told.** Today shows "... was sent to the gear table" under **Needs attention**, with a **Gear passed** button, the Check-in menu item shows a count, and the person's row on the check-in page says **Sent back from a ring**. Once their gear is passed (on the check-in page or from Today), they are back on the ring's list to be checked again, and their matches go ahead once they are.
- **Passing at the ring counts as passing**, as if checked at the table, and every check is kept with who made it (the ring screen's name), where ("Ring 3") and when. It shows on the check-in page, and the latest ones under **Recent activity** on Today.
- **The draw does not wait for a table gear check** in a division that checks gear at the ring: with the draw switch on, everyone checked in goes in, because the ring checks everyone before they fight. With **None**, the draw still takes only people checked in with their gear passed.
- **Public screens never show a gear problem.** While the round is open and no match is on, the ring's scoreboard says **Gear check**. On the overview and the live page a match waiting for the usual check at the ring says so ("Waiting for Marit Solberg, who needs the gear check at the ring"), so a fighter does not think they are late. A match waiting for someone sent to the gear table only says "Waiting for" the name, on every public screen. Gear notes stay with the organiser.
- **With no connection** the checks are entries in the match record, like a scored hit (each is kept in that fighter's first waiting match on the ring): they are kept on the device and sent when the connection returns, and a fighter checked or sent to the gear table counts on the scorekeeper straight away. A ring with no connection cannot hear that someone's gear was passed again at the table, so their matches wait until it is back online.
- An event from an earlier version that had a division set to check gear before **every match** now checks each fighter once, like the others.
- In the made-up tournament, the women's division (ring 2) checks the sticker, so ring 2 opens with a gear check round.

## Withdrawals

On the division's page, under **Withdrawals**, choose the person, why (injury, left the event, disqualified or other) and an optional note, and confirm. For someone leaving the whole event, **Withdraw from the event** on the check-in page does the same in each of their divisions at once (see [Check-in and gear](#check-in-and-gear)). Nothing happens to anyone's matches until you confirm. The reason and the note are for the organiser only: the live page, the overview and the results file say "Withdrawn" and nothing more. The page says what will happen before you confirm:

- **Before the draw:** they are simply not drawn.
- **After the draw, before their pool matches are done:** choose **Forfeit their remaining pool matches** (the usual choice: each opponent is given the win, counted as the rule set counts a forfeit, and results already fought stay in the tables) or **Set aside all their pool results** (their matches are left out of every table, as if they had never been in the pool, and the ones not fought are taken off the rings).
- **After the pools, before the bracket is made:** their results stay, and they do not go through: the next person in the standings moves up. A page that was showing the old list is asked to look again before confirming.
- **In a bracket, single or double elimination:** every match they would still fight is given to the opponent as a forfeit as soon as it is made, so the opponent goes through. In double elimination that covers both brackets: a forfeit in the winners bracket drops them to the losers bracket, where the next match is a forfeit too. If no bracket match has started yet, you can instead **take the bracket back**, so the next person in the standings moves up, and confirm the bracket again.
- **Someone in a match that has started** is not withdrawn here: finish that match at the ring first (a medical hold, then "could not continue").
- **Placings:** a withdrawn person keeps the place their results earn, forfeits included, marked "Withdrawn". Someone whose pool results were set aside has no results, so they have no place: the live page lists them as withdrawn and the results file lists them after the placings with no place.
- **Taking it back:** **Take back the withdrawal** works while none of the matches it changed has been fought since. Each forfeit is reopened (refused if a match that rested on it has started) and each match taken off is put back at the end of its ring's list. If the bracket was made after the withdrawal without them, take the bracket back first.
- **The people file** never withdraws someone who has been drawn into a pool or a bracket: removing their mark is reported in the preview instead, pointing here.

## The day planner

In the desk's menu, choose **Day planner** (`/desk/planner`).

- **Every ring's list as a timeline**, in the order the ring will take its matches, each with a rough start time and length. On a computer the rings sit side by side; on a phone, one under the other.
- **The times are a guess**, worked out the way the rings really choose: a ring passes over a match whose fighter is due on another ring or resting, and comes back to it. Each match is planned at its division's **minutes per match** (4 unless changed on the division's page, including getting the next pair on). Once matches in the division have finished, it learns from them: their average length from the clock starting to the result, plus a minute to change over, with the starting guess counted as two matches so one odd match does not swing it.
- **Predicted bracket matches.** A bracket match only exists once both fighters are known. The ones still to come are shown, dashed and marked "Predicted", on the ring the bracket will put them on, after the matches they wait for, with "Winner of semi-final 1" in place of a name. In double elimination this includes the losers bracket drop-ins, the grand final and its second match ("If needed").
- **Classes at the club**, when the club website shares them (see [Connecting to a club website](#connecting-to-a-club-website)): a warning, first on the page, whenever a match is now expected to run into a class one of its fighters teaches, assists at or volunteers for, counting 15 minutes either side to change and get there. It says who, which class and by how much: "Marit Solberg teaches Longsword basics (Studio B) from 14:00 to 15:30. Their match on ring 2 (Longsword, Pool A) is expected at about 13:50, which runs into the class by 25 minutes, counting 15 minutes either side to change and get there. Move the match, or ask the club to move the class." A ring does not pass over a match for a class by itself, so a late day can push one in: move it down with its **More** menu, or ask the club. With no clash, the classes of people entered that day are listed quietly instead.
- **People in more than one division:** each with where and when every match of theirs is due, and a warning when one person is due on two rings less than 10 minutes apart. The warnings are one line a person: the first in full, then "5 more times like this" with the times. A ring never starts a match while one of its fighters is on another ring, so a warning means a wait, not a clash.
- **Several days:** the planner plans one day, with each division's planned start and a warning when the day will not fit before the hall closes (see [Events over several days](#events-over-several-days)).
- **Moving matches:** each match's **More** menu has **Put on now**, **Move up**, **Move down** and **Move to ring**, the same as the Matches page. On a computer a waiting match can also be dragged onto another ring. The live page shows the planner's rough times for the running day (see [On the day: rough times on the live page](#on-the-day-rough-times-on-the-live-page)).

## The schedule

In the desk's menu, under Set up, choose **Schedule** (`/desk/schedule`). It is for the weeks before the event, so people can plan, and for the few days before, when each fighter wants to know when they fight.

### Weeks ahead: a tentative schedule

Each division (usually one weapon, such as longsword or rapier) has one line for each day it is fought on: about when it starts and ends, its rings, how many people it is planned for and about how many matches that makes. **Edit** on a line opens its settings:

- **Day** (on an event of several days), **Planned start** ("09:30") and, for pools then a bracket, **Bracket on** a later day.
- **People expected.** Before entries close, type how many you expect. The schedule uses that number until more than that are entered. Leave it empty to go by who is entered. Clear it once entries close if fewer came.
- **Minutes a match**, including getting the next pair on. The same setting as on the division's page. Once matches are finished, the times learn from how long they really took.
- **Rings.** Tick the rings the division uses. None ticked means every ring of its day. **The pool draw puts the pools on these rings in turn**, so the plan and the draw agree. Once the pools are drawn they keep their rings: move a pool on the division's page.
- **Bracket from** (or **Final pool from**): optional. Empty, the bracket starts 10 minutes after the pools end; with a time, at that time or after the pools, whichever is later. A bracket on a later day starts at this time, or when that day starts.

**How the times are worked out.** Each division is worked out on its own, as if it had its rings to itself, by the day planner itself: pools of about the division's pool size shared over its rings, a round robin or final pool on one ring, a bracket round by round with the bronze match and the final on one ring, and fighters resting between fights as the event's rest time says. A division with no planned start starts when its day's first division starts, or at 09:00, and says **No start set**.

**Warnings** at the top of the page, in plain words:

- two divisions on the same day **using the same ring at the same time** ("Longsword and Rapier both use ring 2 from about 10:30 to 11:15. Give one of them other rings or a later start.");
- two divisions on their own rings **at the same time with people in both** ("... and 4 people are in both. They will wait for each other, so both may run late."). This needs entries: before anyone is entered, only rings are compared;
- a day expected to end **after the hall closes** (set under Settings, Event);
- someone entered who **teaches or helps at a class** at the club while their division is expected to run, counting 15 minutes either side (only when the club website shares its class times). For the pools, their matches are kept clear of the class when the pool matches go on the rings; a bracket or final pool is not moved by itself.

### Sharing it

- **Copy the text.** The schedule as plain text, ready to paste into a message, a post or the club website:

  ```
  Made-up Open: schedule
  Times are a guess and may change. Final times are on the day.

  Saturday 14 June
  09:30 Longsword, Rings 1 and 2, about 09:30 to 13:00
  13:30 Rapier, Ring 3, about 13:30 to 15:15
  ```

  On a plain `http://` address some browsers will not copy by themselves: the text is then selected, so copy it with the keyboard.
- **Printable schedule.** One clean white sheet with the event's name and each day's divisions, times and rings. **Print or save as PDF** opens the browser's print window (choose "Save as PDF" there for a file). **Save as a picture** draws the same sheet as `schedule.png` in the browser, with no internet, for Discord, a social post or the club website. A screenshot of the sheet works too.
- **The website link** sends the schedule by itself to a club website on version 1.1 of the link: one entry for each linked division and each day it is fought on, with its planned start, rough finish, the pools and the bracket, its rings and its minutes a match. Until the draw the times are marked as a guess; on the day, once its matches are on the rings, they come from the day planner. A website on version 1.0 does not take it: paste the text there instead.

### A few days before: the fighter schedule

Once the pools are drawn and their matches are on the rings, **Fighter schedule** lists everyone entered with a line for each of their divisions: their pool, its ring and a rough window from the day planner ("Longsword: Pool A about 10:30 to 11:15, Ring 2"), the bracket "from about 13:00 if they go through", and for a division not drawn yet its tentative times "(not drawn yet)". On an event of several days each line starts with the day. **By name** is alphabetical, two columns on paper; **By club** puts each club on a page of its own, to hand to whoever brings that club. Print it or save it as a PDF.

### On the day: rough times on the live page

The live page gives "about 11:40" beside each waiting match on the **Next** tab and beside each starred person's next match on **My fighters**, with what they still fight today by division and pool. The times come from the day planner, worked out again from the real pace whenever a match starts or ends (at most every 15 seconds, and at least every minute), rounded down to five minutes so people come early, and always with the note **"Times are a guess and can run early. Be at the ring 30 minutes before."** The match on deck, the one on now and a final call never get a time: they keep "Next on ring 2", "On now" and "Final call" as before. Only the running day has times.

## Connecting to a club website

A club website that implements the scoring link (version 1.1, written down in [`docs/website-link/SCORING-LINK-v1.1.md`](website-link/SCORING-LINK-v1.1.md); a website on version 1.0 works too, without the class times and the schedule) can be linked to the event. **The link is optional.** It is off until an organiser sets it up, and everything in the hall works the same with it off, with the website down, or with no internet at all. The server always calls the website; the website never calls the hall.

On the desk, under **Settings**, on the **Website link** tab:

- **Settings.** The website's address (for example `https://club.example`), the **access code** an administrator made on the website for this tournament, and how often to send (every 15 seconds unless changed). The code is kept in the data file like a password: once saved it is never shown again, only "A code is saved". Paste a new one to replace it.
- **Test the link** reads the tournament from the website and says what happened in plain words: "Connected to" the website's name for it, the code was not accepted, the website could not be reached, or the address does not answer as a scoring link version 1.
- **Fetch entrants** reads the website's divisions and entrants and shows what would change before anything is saved, the way the people file does: who would be added or changed, new entries and withdrawals per division, places still being paid for, and anything the organiser should know. Each website division is put in a division here (one with the same name is suggested), made as a new division, or left out. Only linked divisions have their results sent.
  - **People are matched** by the website's own id, kept on the person, so a second fetch updates them instead of adding them twice. The first time, someone already here is found by name and club, the same way the people file finds them.
  - **Statuses:** confirmed is entered. A place held while somebody pays is shown, and entered only if you tick it. Withdrawn is withdrawn, unless the person has already been drawn into a pool or a bracket: then the preview says so and you withdraw them on the division's page, where their matches are dealt with.
  - **New people** start not checked in (unless the website says they are) and with their gear not checked yet. Their HEMA Ratings id, consent and photo request come from the website and stay up to date by themselves (the website's list is checked about once a minute, asking only whether it changed). The id is kept for the results file and the organiser, never shown publicly or sent anywhere.
  - **Check-in** goes both ways: a check-in at the door is sent to the website, and a check-in made on the website is taken here, unless the door changed it meanwhile. Someone who has fought stays checked in.
- **Class times in** (a website on version 1.1). The website can say which people entered here teach, assist at or volunteer for one of the club's classes around the event (from 3 hours before it to 3 hours after, on the club's own site). They are read with the entrants and then checked about once a minute, asking only whether they changed, and listed under **Class times of people here**. People added at the desk have no classes. What they do:
  - **At the draw:** when a division's pool matches go on the rings, the day is planned with each of these people kept clear of their classes, with 15 minutes either side to change and get there, and any of their pool matches the plan holds back is moved down its ring's list to where the plan put it. Nothing else changes order. The message after **Put the pool matches on the rings** says how many moved, and, when a class cannot be kept clear of (a class across the whole pool, say), who, so you can move a match or ask the club to move the class.
  - **On the day** nothing is moved by itself: the Day planner warns when a late ring pushes someone's match into their class (see [The day planner](#the-day-planner)), and the Schedule page warns about a class while a division is expected to run.
  - **A website on version 1.0** has no class times. The desk says so once, quietly ("this website does not share them"), it is not asked again, and nothing else changes. Saving the link settings again asks afresh, for when the website has been updated.
- **Results out.** While the link is on, the server sends what changed every few seconds, in the background, inside the app itself: rings and what is on them, every match with its score (live, then final), pool tables as ranked here, brackets (a double elimination bracket as its winners bracket, losers bracket and grand final), placings, and whether each division and the whole event is final. To a website on version 1.1 it also sends each linked division's **schedule** for each day (see [Sharing it](#sharing-it)), and on the running day a rough time ("about 11:40", rounded down to five minutes, as on the live page) for each waiting match but the one on deck, sent again only when it moves by five minutes or more. The first corner is always the website's `a` (red) and the second its `b` (blue), whatever the event calls them. A website on version 1.0 refuses the schedule once: the desk notes it quietly, and the schedule is not sent there again until the link settings are saved again. A division is final on the website when you press **Mark this division final**, and the whole tournament when every linked division is. Placings shown before that can still change, for example when a withdrawal is taken back.
- **When the website cannot be reached**, nothing stops. The desk says so in plain words, and the server tries again later, waiting longer each time (up to 10 minutes) and as long as the website asks when it says it has had too many requests. When it gets through, it first asks the website what it already holds, then sends everything still waiting. Every change carries a number that only goes up and is kept in the data file, so a restart, a repeated send or a late one can never put an older score on the website.
- **Status:** last successful send, how many changes are waiting, the last problem, anything the website refused, the class times (read, none from this website, or not read yet), and **Send now**.

**What never leaves the hall:** private notes about an injury, reasons written against a penalty or a clock change, why someone withdrew and the note with it, gear checks and gear notes, HEMA Ratings ids and consent, photo requests, the event code, and the access code itself (it travels only as the request's sign-in, never in an address, a log, a message or a file). People who came from the website are only ever pointed at by the website's own id: their names are not sent back. Someone added here, who has no website entry, is sent with their name and club only. A withdrawn person shows as "Withdrawn", never with the reason.

**What the link cannot carry yet**, because the agreement has no place for it: the day a match is fought on (the division's schedule carries its days), and check-in on each day of an event of several days (the website sees the first day's), the corner names and colours, the logos, which part of a double elimination bracket a match feeds, a structured "sudden death" or "referee's decision" ending (it is sent as a note under the score), "both fighters lost", and who withdrew from a pool table. Those are listed for the website's owners to consider for a later version.

### Trying it with a made-up website

`node scripts/fake-website.mjs` starts a small made-up club website on `http://127.0.0.1:3401` that keeps everything in memory and checks everything it is sent against the agreement. It speaks version 1.1, with one made-up class (Marit Solberg teaching an hour from when it starts); `node scripts/fake-website.mjs 3401 1.0` makes it a website on version 1.0 instead. On the desk, use the address `http://127.0.0.1:3401` and the access code it prints. Its tournament has a division called "Try-it longsword", which matches the made-up tournament's division by name. It is for trying the link out only: it never contacts anything.

## Sending a report to the developers

After an event you can send the people who make OpenRing a short report on how it ran: **Settings**, **Send a report**. It is optional and off unless you choose it. Once every division is marked final, the Next step guide offers it as its last step, which you can skip.

- **Read the whole report first** opens it in plain words: the version and the server, the screens, each division by number with its format and timings, how matches ended, and counts of undos, reopened results and server errors. It never holds names of people, clubs or the event, scores, the event code, network addresses or the date. [Privacy](PRIVACY.md) lists exactly what is and is not in it.
- **Your comments** are added to the report. Please do not type anyone's name: the report goes on a public page. The desk warns if it spots a fighter's, a club's or the event's name.
- **Download the report** saves it as one text file, to send later. Venues often have no internet.
- **Open the report form on GitHub** opens the project's report form in a new tab with the report filled in. It needs the internet and a free GitHub account. Read it there, tick the box and press **Create**. A very long report does not fit in the link: the form then gets a short summary, and you drag the downloaded file into it.

The server never sends the report itself: only your browser does, when you press one of the two buttons. A few of the counts (Help opened, Add a division opened and finished, server errors, the storage's worst times) are kept in memory and start again from nothing when the server restarts.

## Trying test versions

Between releases, OpenRing makes **test versions** from the newest work, often several a week, named after the next release: 0.4.0-test.12 is a test of what becomes 0.4.0. They are for trying new features early and telling the developers how they work. **They are not for event days and may have bugs.**

On the server stick, **Settings**, **Updates**, **Which versions to offer**:

- **Releases only (recommended for events)**, the first choice: only released versions.
- **Also test versions (to try new features and send feedback)**: Check for updates then offers the newest release or test version, whichever is newer. Nothing is installed until you press **Install the update**, and a test version is checked against the OpenRing release key like a release. The server's daily look and its own screen go by the same choice.

Choosing one makes the server look for updates straight away (with internet). Ring stations follow their server either way, test versions included.

**Switching back to releases only never installs an older version by itself.** A server on a test version (0.4.0-test.12) stays on it and is offered the release (0.4.0) when it comes out, which updates it as usual. To leave a test version sooner, press **Go back to the previous version** on the same tab. Switch back in good time before an event, and download a backup copy of the event before trying a test version.

While the server runs a test version, the Updates tab says so ("You are on test version 0.4.0-test.12") with **Send feedback about this test version**, which opens the project's "Test version feedback" form on GitHub with the version filled in: what you tried, what happened, on which screens, and on the server or a ring station. It needs the internet and a free GitHub account, and only what you write is sent. Please leave out people's names and the event code.

With Docker on your own computer there is no choice on the desk: the Updates tab says how to build a test version from its tag in the source folder instead.

## Your data

- Everything is in one file: `data/scoring.db`. The desk has a **Download a backup copy** button under **Settings**, on the **Backup** tab, which also says when the last copy was downloaded. Use it at every break and at the end. Once results have been confirmed since the last copy (or with none yet) and the first of them is over an hour old, **Today** reminds you under **Needs attention**. The file is named with the date and time in the event's time zone (`openring-backup-2026-12-13-21-46.db`).
- To put a backup back: **Settings**, **Backup**, **Restore from a backup**. Choose the file and the desk shows what is in it (the event's name and dates, when the backup was made, its divisions, people and finished matches, and its data version) before anything changes. Type the current event's code and press **Restore this backup**. Everything on the server is replaced by the backup, so anything entered since it was made is lost, and the desk warns if a ring is scoring a match. What was there is kept in the data folder as `scoring-before-restore-DATE-TIME.db`. Screens carry on by themselves within a few seconds; a screen that joined after the backup was made asks for the event code again. Organiser sign-ins come from the backup: if yours is not in it as it is now, sign in with a name and password from the backup (the desk lists the names). A file that is not an OpenRing backup, a damaged one, or one from a newer version of OpenRing is refused (update the server first); one from an older version is brought up to date as it goes back.
- If the desk itself cannot start, put a backup back at the server: stop the app, delete `data/scoring.db-wal` and `data/scoring.db-shm` if they are there, replace `data/scoring.db` with your copy, start the app. The two helper files hold recent changes; after a power cut they may still belong to the old file and would spoil the restored copy.
- `data/secret.key` signs the sign-in cookies. Deleting it signs everyone out and a new one is made.
- Organiser passwords are stored only as salted hashes, so nobody can read one back. A forgotten one is reset with a one-time code made at the server (see [Organisers and passwords](#organisers-and-passwords)). While a code is waiting, `data/reset-code.json` holds a salted hash of it and when it runs out, never the code itself.
- Exchanges are never changed or deleted. An undo is a new entry that points at the one it takes back.
- The app upgrades an older data file by itself when it starts. It makes a copy in `data/backups` first and leaves the file untouched if an upgrade fails. Data files from the first version (one ring), the second version (several rings), the third version (pools and brackets) and the fourth version (colours and logos) all upgrade to this one with their matches, scores, calls, rule sets, people, pools and screens intact: that is covered by tests that use real files written by each version's own code. Data files from the fifth version (sudden death and several rings per bracket), the sixth (double elimination), the seventh (check-in, withdrawals, the day planner and rest) and the eighth (the website link, 0.1.1) upgrade the same way. After an upgrade from the eighth version or earlier, every division checks gear at the door only (**Gear at the ring: None**), nobody is held at the gear table, and there is no record of earlier gear checks beyond each person's current gear status. An upgrade from the seventh version or earlier leaves the website link off and not set up, with no division linked and nobody marked as coming from a website. **After an upgrade from the sixth version or earlier, everyone already on the list counts as checked in with their gear passed**, so an event under way is not held up; rest time is off until set; every division draws only checked-in people (which is everyone) and plans 4 minutes a match; and a person withdrawn by an earlier version stays withdrawn with "No reason recorded", and their matches stay as they were. Divisions from an earlier version get the usual format (pools, then elimination, the best 8 overall, a bronze match) with nothing drawn. An event from an earlier version keeps red and blue in the same colours, with no logo. A division from the fourth version keeps its bracket on its one ring and keeps clubmates apart as before, its matches stay on the rule set version they had (with no sudden death), and every overview screen shows everything until told otherwise.
- This is still an early version: the layout of the data file may change again, and carrying data forward is checked one version at a time, not promised for ever.
- Nothing private goes to a public screen. A note about an injury, a reason written against a penalty or a clock change, why someone withdrew, and a gear note are kept for the organiser. The scoreboards, the overview and the live page are never sent them.

