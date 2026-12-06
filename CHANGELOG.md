# Changelog

What changed in each release of HEMA OpenRing, in plain words. The newest is first.

## Not released yet

- **The scorekeeper page fits cheap 7 inch screens** (800 by 480 and 1024 by 600, and 800 by 480 turned to portrait) with nothing to scroll, as well as the 7 and 10.1 inch screens before. Every step of entering something (which call, check then confirm, a penalty, Adjust clock, a medical hold, a final call, confirming the result, undo, the gear check list with a match waiting) now takes over the whole screen, with the scores and the clock in a strip along the top and a large Cancel or Go back at the top right, so Confirm is never below the edge and nothing needs a mouse or a keyboard. Adjust clock has a minute at a time too. On a short screen the header and the less used buttons say less ("Scoreboard", "Medical", "Finish early"); the penalties badge stays on one line; the last entry and who is on deck are never squeezed into a narrow column; a long fighter name goes onto a second line instead of being cut short. On the 10.1 inch screen Adjust clock joins Penalty and Medical hold in one row beside the last entry, as on the 7 inch, so time up with Confirm result fits there too. The Change ring page fits the short screens.
- **A schedule to share weeks ahead**: Schedule, under Set up on the desk. Each division's rough start and finish from the number entered (or the number you expect while entries are open), its format, its minutes a match and its rings, with plain warnings when two divisions use the same ring at the same time, share people at the same time, or a day runs past the hall's closing. Copy it as text, print it, save it as a PDF, or save it as a picture for a post. The pool draw puts the pools on the division's chosen rings. A data file from 0.3.0 upgrades by itself with nothing set.
- **A fighter schedule**, a few days before: everyone's pool, ring and rough window from the day planner, by name or by club, to print.
- **Rough times on the live page**: "about 11:40" beside each fighter's next match on Next and My fighters, from the real pace, always with "Times are a guess and can run early. Be at the ring 30 minutes before." Never for the match on deck or one already called.
- **Ring stations find the scorekeeper page and the scoreboard by name**, so another browser window appearing as they open can no longer put them on the wrong screens.
- **More than one organiser, and changing your password**: Settings, Organisers. Any organiser can add another (a sign-in name and a starting password) or remove one, but not themself and not the last one. Changing a password, or removing someone, signs that person out on every computer at once.
- **Forgot the password?** on the sign-in page: someone at the server itself makes a one-time reset code, which works once, for 15 minutes. On the server stick it shows on the server's own screen at the press of a button (or `sudo openring-reset-password`); with Docker it is `docker compose exec openring openring-reset-password`. Wrong codes are slowed down. A data file from 0.3.0 upgrades by itself and keeps everyone signed in.
- **Round robin: everyone fights everyone**, a new format in the Add a division wizard. The whole division is one pool and its table decides the placings. The wizard and the division's page say how many matches it means (8 people, 28 matches) and warn above 10 people; at most 16, because all of it is fought on one ring.
- **Pools, then a final pool**, a new format. The best from the pools (usually 4 to 6, chosen and confirmed like the cut for a bracket) fight a final pool, everyone against everyone, whose table decides 1st, 2nd and 3rd; everyone else follows by the pool standings. The final pool is on one ring and shows on the desk, the overview, the live page and in the results file like any pool, named "Final pool". A tie in it is settled by a sudden death tie-break match, or the place is shared.
- **No keyboard needed at a ring station.** The start-up page shows keys on the touchscreen for the event code, with Delete and Continue, so a station gets going by touch alone. They show by themselves on a touchscreen and stay hidden on a laptop; Show the keypad and Hide the keypad change that, and the screen remembers. A keyboard still works. The station's own Server address page has keys too (with Clear, Delete and Save), and a Close button. Only Ctrl+Alt+S, for a station that found the wrong server, and trusting a changed certificate still need a keyboard.
- **Send a report to the developers**, if you choose to: Settings, Send a report, and the last, optional step of the Next step guide once every division is final. It shows the whole report first: counts, settings and timings, never names, scores, codes, addresses or the date. Download it as a file, or open the project's GitHub form with it filled in. Only your browser sends it, never the server. See [Privacy](docs/PRIVACY.md).

## 0.3.0

**A 0.2.0 server updates to this from the organiser desk** (Settings, Updates, from the internet or a USB stick), and its ring stations then update themselves from the server. Nothing needs writing again.

### Running an event
- **Add a division with a wizard**: six short screens (name and day, rules, format, gear checks, people, summary), each with plain help and the usual choice already picked, so Next on every screen gives a normal division.
- **A division's page is a step tracker**: its steps from set up to marked final, the current one open with one main button, or exactly why it cannot be done yet and a link to what fixes it. Settings are folded under All settings, each saying why it is fixed when it is.
- **Pools of about 6 by default**, kept per division, with what a size means while choosing ("Pools of 6 mean 15 matches each") and a warning above 8.
- **The Next step guide checks what each step needs**: an empty or one-person division is never offered a draw, and an optional setup step never outranks a division under way.
- **Shorter desk pages on a big event**: pools as a compact grid, people moved from their own row in the pool table, long lists a page at a time, check-in and fighters showing who still needs something first, and the planner as blocks.
- **Help in the desk**: how a tournament runs on one page, and role cards to print for the door, the rings and the desk. Its button sits beside Sign out, always in view.
- **Ring tiles say who a ring is waiting for and why**, for example a fighter still resting or their gear still to pass.
- **Save buttons appear once something has changed**, with "Undo changes" beside them.

### Ring stations
- **The Raspberry Pi Touch Display 2 (7 inch)** works as well as the Waveshare 10.1 inch, on a Pi 5 or a Pi 4: set `screen=rpi-touch-2-7` in `openring.txt` and the station turns the screen on at its first start. The scorekeeper page lays itself out for the smaller size.
- **A printable ring station case and stand**, in `hardware/ring-station-stand/`: a two-piece case that clicks together round the screen and the Pi, and a one-piece stand it slides into and latches, with no inserts and no glue (the only screws hold the Pi on the screen). For storage the case turns round and latches face down into the stand. For the Hosyond 7 inch DSI screen or the Touch Display 2, with a Pi 4 or Pi 5; the older screwed stand for the Waveshare 10.1 inch is kept. A fit test to print first. Not printed yet.

### Server and network
- **An optional status screen** on the front of the rack: a small e-paper screen on a USB board that always shows the server's address. Not run on a real board yet.
- **A printed 10 inch server rack plan** and an access point mount, in `hardware/`.
- **The Updates tab tells apart** no internet, a release page it cannot read, and no release yet, and shows times on the 24-hour clock.
- **Lighter on the server**: the desk's regular check answers "nothing changed" in a few bytes instead of sending the whole picture again.
- **The overview's Full screen button** hides after 4 seconds without the mouse moving.

## 0.2.0

**Servers and ring stations from 0.1.x need writing once more** (the server stick and each SD card). From 0.2.0 on, updates install from the organiser desk, and the ring stations update themselves from the server.

### Running an event
- **Events over several days**: days set at setup, each division on a day (with its bracket on a later day if needed), and the desk, check-in, planner, overview and live page working day by day. The rings only ever offer the running day's matches.
- **Gear checks at the ring now happen in one gear round** at each ring before its first match, instead of before each match. A fighter who fails waits until the gear table passes them.
- **A "Next step" guide** on the desk's Today page, from setting up to downloading the results, and a "Running your first tournament" page in the docs.
- **Pools and brackets** page on the desk, a **real bracket tree** with connector lines on the desk, the overview and phones, and double elimination drawn in full.
- **Rule sets you can read**: each rule set explained in plain words, printable, and two compared side by side.
- **Plain words for what the scorekeeper records**, with a preview of the buttons.
- **Edit a division or a person** after adding them, and rename a ring screen.
- **Add made-up fighters** (1 to 200 at a time) for trying things out.
- **Up to 20 rings.**

### Screens
- **A new look** throughout: one set of design rules, a bundled font that works offline, icons and an OpenRing mark.
- **A broadcast-style ring scoreboard** with very large scores, a last-action bar and a winner screen, and a **redesigned scorekeeper** with large corner buttons and rare actions set apart.
- **A redesigned overview**: compact ring tiles from 3 to 20 rings, a "who goes where next" strip, pool cards, and result pop-ups.
- **A redesigned live page** for phones: Now, Next, Results, Brackets and My fighters tabs, with up to five starred fighters.
- **Every event has its own time zone**, so times show correctly everywhere.

### Server and network
- **A secure address (HTTPS)** made by the server itself, trusted automatically by the ring stations; laptops and phones can trust it once from the certificate page. Plain http keeps working for spectators.
- **Updates without reflashing**: Settings, Updates on the desk installs from the internet or a USB stick, checks the signature, keeps a copy of the data first, and goes back by itself if the new version does not start. Ring stations update from the server, never from the internet, and never mid-match.

## 0.1.1

- **The server stick starts much faster**: OpenRing is already loaded, so there is no long first start to interrupt.
- **The server's screen says what it is doing**, always shows its address, explains the first password change, and only suggests a restart when something has failed.
- **Big actions wait longer** and say "Still working" on slow servers.
- **The organiser desk reorganised** into pages with a side menu, with check-in by division and gear checks at the ring (check the sticker, or the full kit).
- **Faster on slow storage** such as a USB stick: the data file no longer stalls the server, screens say "Slow connection" before "Offline", and they check in less often while storage is slow.
- **Ring stations** show their own address and network, take the server's address typed on the station (Ctrl+Alt+S), and no longer stop on a "profile in use" message.

## 0.1.0

The first release: the server USB stick (run from the stick or install on a drive) and the Raspberry Pi ring station image, with pools, single and double elimination brackets, several rings, sudden death, check-in, withdrawals, the day planner, colours and logos, the overview, the live page and the website link.
