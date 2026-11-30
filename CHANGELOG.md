# Changelog

What changed in each release of HEMA OpenRing, in plain words. The newest is first.

## Not released yet

### Running an event
- **Add a division with a wizard**: six short screens (name and day, rules, format, gear checks, people, summary), each with plain help and the usual choice already picked, so Next on every screen gives a normal division.
- **A division's page is a step tracker**: its steps from set up to marked final, the current one open with one main button, or exactly why it cannot be done yet and a link to what fixes it. Settings are folded under All settings, each saying why it is fixed when it is.
- **Pools of about 6 by default**, kept per division, with what a size means while choosing ("Pools of 6 mean 15 matches each") and a warning above 8.
- **The Next step guide checks what each step needs**: an empty or one-person division is never offered a draw, and an optional setup step never outranks a division under way.
- **Shorter desk pages on a big event**: pools as a compact grid, people moved from their own row in the pool table, long lists a page at a time, check-in and fighters showing who still needs something first, and the planner as blocks.
- **Help in the desk**: how a tournament runs on one page, and role cards to print for the door, the rings and the desk.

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
