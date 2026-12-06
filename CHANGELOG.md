# Changelog

What changed in each release of HEMA OpenRing, in plain words. The newest is first.

## Not released yet

- **Ring stations follow the server within a minute or two.** After you update the server, each ring station from this version on hears within a few seconds that the server holds a newer ring station update and updates straight away, instead of at its next start or within the hour. Stations update when no match is running on their ring. A station in the middle of a match updates as soon as the match ends (it asks again every minute while it waits, never more often). A failed try waits longer each time, up to an hour. How the update is checked is unchanged. The Updates tab says so after a server update, with a link to the Ring stations page.
- **Update now, Update all stations and Restart** on the desk's **Ring stations** page, with each station's progress: up to date, behind, waiting for its match to end, updating, or failed with the reason. Restart asks first, and is refused while a match is running on the station's ring unless you choose **Restart anyway**. The station restarts the usual, safe way, after any update being installed. Organiser sign-in needed.
- **Diagnostics for a ring station**, from the Ring stations page: a report on its version, Raspberry Pi model, system, uptime, addresses and Wi-Fi signal, screens, touch devices, last 200 log lines, last update and change of settings, `openring.txt`, `config.txt`'s OpenRing lines and disk space, to **Copy** or **Download as a text file**. Passwords, the station's key and the event code's hash are never in it; it is at most 256 KB and kept on the server only until it restarts.
- **Fixed: the Ring stations page listed no stations when the stations were on 0.3.0.** It now also lists stations that do not report their settings (from their update asks) and scorekeeper screens at an address where no station reports, under **Other ring stations and screens**, with what to do: a 0.3.0 station updates itself when restarted (switched off and on) with no match running on its ring.
- **Fixed: a path unit added by a ring station update only worked after the station's next restart** (such as the one that applies settings from the desk). The update now starts it at once, and a station updated from 0.3.0 starts it once its new screen has started.

- **Test versions, to try new features before a release and send feedback.** Every change to the project now makes a test version of the next release (such as 0.4.0-test.12), marked "Pre-release" and "not for events" on the releases page. On the server stick, **Settings**, **Updates**, **Which versions to offer** chooses **Releases only (recommended for events)**, as before, or **Also test versions**; then Check for updates offers the newest release or test version. Switching back never installs an older version by itself: a server stays on its test version until the next release. While the server runs a test version, the tab says so, with **Send feedback about this test version** (the new "Test version feedback" form on GitHub, with the version filled in). Ring stations follow their server, test versions included. Also `sudo openring-update --channel test|releases`.
- **Versions are put in order as in semver**, on the server, the ring stations and the desk: a test version comes before its release (0.4.0-test.3, 0.4.0-test.10, 0.4.0). A 0.3.0 server takes a test version's update file from a USB stick, and from then on follows test versions by itself if you choose.
- **Every clock time is in the event's time zone, on every screen.** A ring station whose own clock is on UTC said "resting until 03:01" at 7 pm in the hall; the ring's scorekeeper now writes times in the event's zone, like the desk, the scoreboards, the overview screens, the live page, the schedule and its printouts.
- **12-hour or 24-hour clock times**, under Settings, Event, **Clock times**: "3:01 pm" (12-hour, with am and pm, the default) or "15:01" (24-hour). It covers every time of day the app shows, including the schedule as text, as a picture and printed, the fighter schedule, the live page's "about 11:40 am" and the desk. Times you type (a planned start, when the hall closes) can be typed either way, such as "9:30 am", "2 pm" or "14:00". A data file from 0.3.0 upgrades by itself and uses the 12-hour clock.
- **Start anyway at the ring.** When a fighter is resting between fights, the scorekeeper shows **Start anyway** beside "resting until", both above an offered match and under "Nothing on this ring can start yet". It asks first, on a step that fills the screen and says who is resting, until when and how much of the event's rest they have had. Confirmed, the match becomes the ring's next one (as **Put on now** does on the desk), and the desk's Recent activity says "Ring 1 started Rowan Pike against Kaveh Darzi before the rest was over". A ring can only do this for its own matches. The scorekeeper no longer says only the organiser can put a match on now.
- **Touchscreens whose touch chip has no "touch" in its name now work**, such as the original Raspberry Pi 7 inch display and its copies (for example Hosyond's 7 inch DSI screen, whose chip is called "generic ft5x06"). A ring station finds touch devices by what they are (a device that reports direct touch), so `touchscreen=auto` finds the screen, and it ties every touch device to the touchscreen, also when `touchscreen=` names the screen. Before, such a station put the scorekeeper page on the TV, or with `touchscreen=DSI-1` its taps only landed right with the TV unplugged. The station's log names each touch device and the screen it was tied to.
- **Ring station settings without taking the SD card out.** A new desk page, **Ring stations** (under Set up), lists every Raspberry Pi ring station that has reached the server, with its ring, when it was last heard from, its version, its network, the screens and touch devices it found and its settings, and changes its Wi-Fi, server address, touchscreen, which screen is the touchscreen, which way round the picture is, whether the TV shows the scoreboard, and its name. The station collects a change within a few seconds, writes it into `openring.txt` (which stays the record) and the page says what came of it. A Wi-Fi password is sent once, never shown again and never written to the server's data file.
- **A settings screen on each ring station, by touch alone**, for when it cannot reach the server (the wrong Wi-Fi at a new venue, say): **Station settings** on its waiting screen, and small on its start page and on the scorekeeper page while no match is on. It fills the touchscreen, never scrolls, has its own keys for Wi-Fi names and passwords, and fits the smallest screen, 800 by 480. Changing anything needs the event code of the last event the station joined (checked on the station, with no server); a station that never joined an event needs none.
- **A new Wi-Fi never leaves a station with none**: it is added beside the network in use, tried if in range, and the station goes back if it cannot join it (or, from the desk, cannot reach the server there). Out of range, it is kept and joined by itself later. This also applies to a Wi-Fi changed in `openring.txt` on a station that already has one.
- **`tv=off`** in `openring.txt` (or from the desk or the station's screen) leaves a TV plugged into a station dark.
- **The event code page fits a ring station's 7 inch screen**, 800 by 480 and 480 by 800 upright, with nothing to scroll, and on a ring station its keys show by themselves, also upright (a station has no keyboard). A laptop or a phone is as before.
- A data file from 0.3.0 upgrades by itself (one new table); ring stations need their update from the server before their settings show on the Ring stations page (until then it lists them under Other ring stations and screens).
- **`screen=rpi-touch-7`** in `openring.txt` for the original Raspberry Pi 7 inch display (800 by 480) and its copies. It is landscape already, so use `touchscreen_rotation=normal` with it.
- **The scorekeeper page fits cheap 7 inch screens** (800 by 480 and 1024 by 600, and 800 by 480 turned to portrait) with nothing to scroll, as well as the 7 and 10.1 inch screens before. Every step of entering something (which call, check then confirm, a penalty, Adjust clock, a medical hold, a final call, confirming the result, undo, the gear check list with a match waiting) now takes over the whole screen, with the scores and the clock in a strip along the top and a large Cancel or Go back at the top right, so Confirm is never below the edge and nothing needs a mouse or a keyboard. Adjust clock has a minute at a time too. On a short screen the header and the less used buttons say less ("Scoreboard", "Medical", "Finish early"); the penalties badge stays on one line; the last entry and who is on deck are never squeezed into a narrow column; a long fighter name goes onto a second line instead of being cut short. On the 10.1 inch screen Adjust clock joins Penalty and Medical hold in one row beside the last entry, as on the 7 inch, so time up with Confirm result fits there too. The Change ring page fits the short screens.
- **A schedule to share weeks ahead**: Schedule, under Set up on the desk. Each division's rough start and finish from the number entered (or the number you expect while entries are open), its format, its minutes a match and its rings, with plain warnings when two divisions use the same ring at the same time, share people at the same time, or a day runs past the hall's closing. Copy it as text, print it, save it as a PDF, or save it as a picture for a post. The pool draw puts the pools on the division's chosen rings. A data file from 0.3.0 upgrades by itself with nothing set.
- **A fighter schedule**, a few days before: everyone's pool, ring and rough window from the day planner, by name or by club, to print.
- **Rough times on the live page**: "about 11:40" beside each fighter's next match on Next and My fighters, from the real pace, always with "Times are a guess and can run early. Be at the ring 30 minutes before." Never for the match on deck or one already called.
- **Ring stations find the scorekeeper page and the scoreboard by name**, so another browser window appearing as they open can no longer put them on the wrong screens.
- **More than one organiser, and changing your password**: Settings, Organisers. Any organiser can add another (a sign-in name and a starting password) or remove one, but not themself and not the last one. Changing a password, or removing someone, signs that person out on every computer at once.
- **Forgot the password?** on the sign-in page: someone at the server itself makes a one-time reset code, which works once, for 15 minutes. On the server stick it shows on the server's own screen at the press of a button (or `sudo openring-reset-password`); with Docker it is `docker compose exec openring openring-reset-password`. Wrong codes are slowed down. A data file from 0.3.0 upgrades by itself and keeps everyone signed in.
- **Round robin: everyone fights everyone**, a new format in the Add a division wizard. The whole division is one pool and its table decides the placings. The wizard and the division's page say how many matches it means (8 people, 28 matches) and warn above 10 people; at most 16, because all of it is fought on one ring.
- **Pools, then a final pool**, a new format. The best from the pools (usually 4 to 6, chosen and confirmed like the cut for a bracket) fight a final pool, everyone against everyone, whose table decides 1st, 2nd and 3rd; everyone else follows by the pool standings. The final pool is on one ring and shows on the desk, the overview, the live page and in the results file like any pool, named "Final pool". A tie in it is settled by a sudden death tie-break match, or the place is shared.
- **No keyboard needed at a ring station.** The start-up page shows keys on the touchscreen for the event code, with Delete and Continue, so a station gets going by touch alone. They show by themselves on a touchscreen and stay hidden on a laptop; Show the keypad and Hide the keypad change that, and the screen remembers. A keyboard still works. The station's own Server address page has keys too (with Clear, Delete and Save), and a Close button. Only Ctrl+Alt+S and trusting a changed certificate still need a keyboard; a station that found the wrong server can now be changed by touch with Station settings (above).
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
