# Building an OpenRing kit

This guide takes you from nothing to a hall full of working scoreboards: what to buy, how to set up the server, the network, the ring stations, the overview screens and the spectator page, how to pack it all for a borrowed venue, and how to run the day.

How to use the app on the day is in the [user guide](../USER-GUIDE.md). This guide is about the hardware and the setup around it.

## The pieces

```
                     internet (optional)
                 travel router / Starlink / venue Wi-Fi
                              |
                       [ UniFi gateway ] ---- [ server: OpenRing in Docker ]
                              |
                     [ PoE adapter ] ---- [ Wi-Fi access point on a tripod ]
                                                 |            |
                                   scoring Wi-Fi |            | spectator Wi-Fi
                                                 |            |
         ring 1, 2, 3: Pi + touchscreen + TV     |            phones: live page
         overview TVs: Pi or laptop + TV ---------
         organiser desk and check-in: any laptop or phone
```

- **One server** runs the app. Every screen in the hall is a web page from it.
- **One private network** joins the screens to the server. It needs no internet.
- **Each ring** has a scorekeeper screen at the table and a scoreboard facing the fighters. A Raspberry Pi with a touchscreen and a TV does both. A laptop and a TV also work.
- **Overview screens** around the hall show every ring, pool tables and brackets.
- **Spectators** join a separate guest Wi-Fi and open the live page on their phones.
- **Internet is optional.** It is only needed for the link to a club website.

## The easy way

**[Ready-made images](0-easy-install.md)**: write one file to a USB stick for the server and one to an SD card for each Raspberry Pi ring station, start them, and you are done. No commands to type. Start there. The pages below are the manual way, and the fallback if the images do not suit your hardware.

## Do it in this order

| Step | Page | You need |
|---|---|---|
| 1 | [Shopping list](1-shopping-list.md) | A budget. Start small: the server and one ring |
| 2 | [The server](2-server.md) | A small PC and a USB stick |
| 3 | [The network](3-network.md) | A UniFi gateway and access point, or any router |
| 4 | [Ring stations](4-ring-stations.md) | A Raspberry Pi 5 and touchscreen, or a laptop, per ring |
| 5 | [Overview screens and spectators' phones](5-screens-and-phones.md) | TVs, and posters for the door |
| 6 | [Rack, cases and packing](6-rack-and-packing.md) | A 3D printer helps, but is not required |
| 7 | [Event day](7-event-day.md) | The kit, and an hour before the doors open |
| 8 | [Updates and backups](8-updates-and-backups.md) | The server |

Optional: [a status screen](status-screen.md) on the front of the server rack that always shows the server's address.

You can try the app before buying anything: install Docker on any computer and follow [Try it in a few minutes](../../README.md#try-it-in-a-few-minutes).

## What has and has not been tried

Be honest with yourself about this before an event depends on it.

| Part | State |
|---|---|
| The app on a PC, in Docker | Tested: over a thousand automated tests and a scripted pass of every feature against the Docker build |
| Ring screens in Chrome on a computer | Tested in a browser, including phone width |
| Firefox | Not tested yet |
| A Raspberry Pi as a ring station (touchscreen plus TV) | **Not tested yet.** The steps in [Ring stations](4-ring-stations.md) are a starting point, not a proven recipe |
| A Raspberry Pi as the server | Not tested yet |
| The ready-made server stick | Tested only in virtual PCs: running from the stick, installing, copying, updating, power cuts, BIOS and Secure Boot |
| The status screen on the rack | Tried on one real board (a XIAO ESP32S3 with Seeed's driver board and 2.9 inch screen, 2026-12-10): it showed the server's address and Ready straight away. The Waveshare module, the printed carrier and the rack panel are not tried yet |
| The ready-made ring station card | **Never run on a real Raspberry Pi 5 or the real touchscreen.** Its window placement was tested on a Linux desktop with two pretend screens, and its start-up in an emulated arm64 computer |
| The UniFi network steps | **Not tested yet.** Written from how UniFi works; menu names change between versions |
| Real Wi-Fi in a full hall | Not tested yet |
| The link to a club website | Tested only against a made-up website built from the specification |

Run a club night or a small rehearsal with one ring before a real tournament.

## Words used in this guide

- **Server**: the computer that runs OpenRing.
- **Ring station**: the computer at a ring's table, showing the scorekeeper page on its own screen and the scoreboard on a TV.
- **Event code**: a code the organiser sets. A screen must enter it before it can score.
- **Organiser desk**: the page at `/desk` where the organiser runs the event.
