# What is not built yet

- **The day over the website link.** The link's agreement (version 1) has no place for the day a division or match is fought on, or for check-in on each day; the website sees the first day's check-in. Listed for version 1.1 of the agreement.
- **Gear at the ring checked again each day.** "Check gear again each day" applies to the gear table at the door; a division that checks gear at the ring checks each fighter once, whatever the day.
- **Time zones.** "Today" is the server's own date and time; an event whose server keeps another time zone than the hall would need its clock set to the hall's.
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
- **Trying the ready-made images on real hardware.** The server stick has run only in virtual PCs, and the ring station image has never run on a real Raspberry Pi 5 or the real touchscreen (see [Ready-made images](setup/0-easy-install.md)).
- **A flasher page on the server** for the [status screen](setup/status-screen.md): putting the program on the board from the server's own secure address (browsers allow Web Serial only on https or localhost), with no internet. For now it is Espressif's flasher page or esptool, from the release page's file. The status screen has also never run on a real board.
- **Opening a ring station's Server address page without a keyboard** once it has found a server, but the wrong one (Ctrl+Alt+S). The event code and, when no server answers, the server address have keys on the touchscreen. Trusting a changed certificate needs a keyboard on purpose.
- **A package registry** for the app image, so a server with internet can update itself without a file from the release page.
- Opening the scorekeeper page with **no connection at all** (see above). The secure address (https, see [The network](setup/3-network.md#the-secure-address-https)) is what browsers require for the service worker that would do it.
- **The check-in page using a phone's camera**, for example to read a code. Browsers only allow the camera on a secure address, which the server now has.
- **A real certificate for a domain the club owns**, so no device warns about the secure address at all. Written up in [The network](setup/3-network.md#2-a-real-certificate-for-a-domain-you-own-not-built), not built.
- Changing or resetting the organiser password, and more than one organiser.
- Dragging matches into order within a ring. There are up and down buttons; dragging works between rings on the planner.
- **More in the event report.** The screens do not yet tell the server how often they showed "slow" or "offline", how long the server took to answer them, or which help panels were opened, so the report cannot say. The counts kept since the server started (Help, the Add a division wizard, server errors) are not kept across a restart.
- A guest Wi-Fi network for spectators. The live page is ready for one, but setting the network up is outside the app.

