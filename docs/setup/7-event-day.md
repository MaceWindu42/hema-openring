# 7. Event day

Aim to have the whole hall running 30 minutes after the doors open.

## Weeks before

- [ ] Put each division on its day with a planned start, its rings and the number of people you expect, under **Schedule** on the desk. Fix any warning it gives, then share the schedule: copy the text, print it, or save it as a PDF or a picture (see [The schedule](../USER-GUIDE.md#the-schedule)).

## The week before

- [ ] Update the server if a new version is out (see [Updates and backups](8-updates-and-backups.md)), and do it at home, not at the venue.
- [ ] Set up the event: open `http://openring.local:3400` and fill in the setup page with the real event name, the organiser sign-in and an event code. If the server holds an older event, download its backup first, then start it empty (see [The server](2-server.md#useful-commands)).
- [ ] Add the divisions, choose each one's rule set, format and gear checklist, and set the corner colours and logos.
- [ ] Bring in the entrants: from a spreadsheet (the people file) or from the club website if the link is set up.
- [ ] Set the rest time and the minutes per match on the desk.
- [ ] Once the pools are drawn, print the **Fighter schedule** by club (Schedule, Fighter schedule) and send each club its page.
- [ ] Download a backup and put it on a USB stick.
- [ ] Rehearse: switch everything on at home, enter the event code on every ring station and overview screen, press **Make a rehearsal division** on the desk's Today page, score the practice match on each ring, then press **Remove the rehearsal**. The practice matches never show on the public screens.
- [ ] Print the posters (Rings and screens, **Make a poster with a QR code**) and the paper score sheets. Charge anything with a battery.

## Setting up at the venue

Switch things on in this order:

1. **Rack**: plug the battery backup into the wall and the rack into the battery backup. The gateway and the server start by themselves. Give them five minutes.
2. **Access point**: stand it on its tripod near the middle of the rings and run the long lead to the rack. Its light turns steady when it is ready.
3. **Ring stations**: put each one at its table, plug in the TV and power. They open their pages by themselves.
4. **Overview screens**: same.
5. **Organiser laptop**: join the scoring Wi-Fi and open the desk.
6. **Internet** (only if you use the website link): plug in the travel router, Starlink or hotspot.

Then check:

- [ ] The desk lists every ring station and overview screen as connected, each on the right ring, with no warning about two screens on one ring.
- [ ] On each ring, a tap on the scorekeeper page shows on the TV.
- [ ] A phone on the spectator Wi-Fi opens the live page from the poster's QR code.
- [ ] If the website link is on, **Test the link** on the desk says it is connected.
- [ ] Every table has paper score sheets.

## At the door

Open the check-in page (`/desk/check-in`) on a phone or laptop, signed in as a check-in helper (added under **Settings**, **Organisers**) rather than an organiser. Find each person, tap **Check in**, then tap their name to check their gear for each division they are entered in. The pool draw only takes people who are checked in with gear passed, unless you turn that off for a division. Once the pools are drawn, each person's row says their pool, its ring and about when, so you can tell them where to go. Someone leaving the event altogether: open them and press **Withdraw from the event**.

## During the day

- Draw each division's pools from its page on the desk when its people are checked in, and put the pool matches on the rings.
- Watch the day planner for clashes between people in several divisions.
- The live page gives fighters a rough time for their next match ("about 11:40") from the real pace, always saying times can run early. Tell people at the start to be at the ring 30 minutes before.
- **Download a backup at each break** and copy it to a USB stick.
- If a ring station misbehaves, unplug its power and plug it back in, between matches if you can: it comes back on the same ring, and nothing it entered is lost (entries are kept in its browser until the server has them). If it will not come back, swap in the spare ring kit and enter the event code on it.
- If the Wi-Fi drops, keep scoring. The scorekeeper pages hold the entries and send them when it returns. Keep the paper sheets going as well.

## Packing up

- [ ] Mark each division final on the desk once its placings are checked.
- [ ] Download each division's results file and a final backup. Copy them to both USB sticks.
- [ ] If the website link is on, wait until the desk says the website has everything.
- [ ] Switch the server off: press its power button once and wait until it has switched itself off (a server set up by hand: `ssh <user>@openring.local`, then `sudo shutdown now`). Do not just unplug it, and never pull out the server stick while it is on. Ring stations and overview screens can simply be unplugged once the last result is confirmed.
- [ ] Pack each ring's kit into its own numbered tote.
