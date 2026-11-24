# The easy way: ready-made images

This page sets up OpenRing by writing one file to a USB stick (for the server) and one file to an SD card (for each ring station). You do not need to type any commands.

The longer pages in this guide ([the server](2-server.md), [ring stations](4-ring-stations.md)) do the same by hand. Use them if something here does not work for you.

**Be aware:** the ring station image has never been tried on a real Raspberry Pi 5 or on the real touchscreen yet. The server stick has only been tried in virtual computers. Try both at a club night before an event depends on them, and tell us how it went.

## What you need

- A computer to download the files and write them: Windows, macOS or Linux.
- For the server: a PC (see the [shopping list](1-shopping-list.md)) and a **USB 3 stick of 32 GB or more from a known brand** (SanDisk, Samsung, Kingston or similar). It will be wiped.
- For each ring station: a Raspberry Pi 5 with its touchscreen, and an SD card of 32 GB or more. It will be wiped.
- A program to write the files. Either of these free programs works for both:
  - [balenaEtcher](https://etcher.balena.io/) (Windows, macOS, Linux)
  - [Raspberry Pi Imager](https://www.raspberrypi.com/software/) (Windows, macOS, Linux). You need this one for the ring stations' Wi-Fi settings.

## Download

Open the project's [Releases page](https://github.com/MaceWindu42/hema-openring/releases) and download, from the newest release:

| File | For |
|---|---|
| `openring-server-VERSION.img.xz` | The server stick |
| `openring-ring-station-VERSION.img.xz` | The ring station SD cards |
| `openring-ring-station-VERSION.rpi-imager-manifest` | Writing the ring stations with Raspberry Pi Imager's settings |

VERSION is a number such as 0.1.0. Do not unpack the `.img.xz` files: both programs read them as they are.

## The server

### Write the stick

**With balenaEtcher:**

1. Plug in the USB stick. Open balenaEtcher.
2. Press **Flash from file** and choose `openring-server-VERSION.img.xz`.
3. Press **Select target** and tick your USB stick. Check the size matches your stick, so you do not wipe the wrong drive.
4. Press **Flash!** Your computer may ask for permission. Wait until it says the flash is complete. It checks the stick afterwards, which takes a few minutes more.

**Or with Raspberry Pi Imager:**

1. Plug in the USB stick. Open Raspberry Pi Imager.
2. For the device, choose **No filtering** (or skip the device step).
3. For the operating system, scroll to the bottom and choose **Use custom**, then choose `openring-server-VERSION.img.xz`.
4. For the storage, choose your USB stick.
5. If Imager offers to apply settings, say **No**: the server makes its own.
6. Confirm, and wait until it has written and checked the stick.

Do not use Rufus in its usual "ISO" mode: this is a disk image, not an ISO.

### Two ways to use the stick

When a PC starts from the stick, it shows a menu with three choices:

| Choice | What it does | When to use it |
|---|---|---|
| **Run OpenRing from this USB stick (nothing on this computer is changed)** | Runs the server from the stick. The event is saved on the stick. The PC's own drive is not touched, and the PC does not even need one | Trying it out, borrowing a PC, or a PC with no drive. Chosen by itself after 15 seconds |
| **Install the OpenRing server on this computer's drive (erases it)** | Copies a fresh server onto the PC's drive. Afterwards the PC starts OpenRing from its drive, without the stick | A PC kept for OpenRing. This is the steadier choice for real events |
| **Copy everything on this stick to this computer's drive (erases it)** | The same, but the events entered on the stick come too | You started on the stick and now want to move to the PC's drive |

If you leave the menu alone, the PC runs from the stick. Nothing is ever installed unless you choose an install line yourself.

**About running from a stick.** It works, but USB sticks wear out and fail more often than a computer's drive. If you run events from the stick:

- **Download a backup during the day** from the organiser desk (**Download a backup copy**), at every break, onto another stick or a laptop.
- **Never pull the stick out while the server is on.** To switch off, press the PC's power button once and wait until it has switched itself off.
- Keep a second stick written and ready.

### Start the PC from the stick

1. Plug the stick into the PC (a blue USB 3 socket if it has one), and plug the PC into your network with a cable.
2. Switch the PC on and press its **boot menu key** straight away, several times. It is usually shown briefly on the first screen. Common keys:

   | Make | Key |
   |---|---|
   | Dell | F12 |
   | Lenovo | F12 (or Fn+F12) |
   | HP | F9 (or Esc, then F9) |
   | Acer, Asus | F12 or F8 or Esc |
   | Intel NUC | F10 |

3. Choose the USB stick in the list (it may show the stick's brand name, or "UEFI: ..." in front of it).
4. The OpenRing menu appears with the three choices above. Use the arrow keys and Enter to choose, or wait 15 seconds to run from the stick.

If you chose to install: the screen shows which drive will be erased, with its make and size, and counts down 20 seconds. To stop, switch the PC off during the countdown. Installing takes about 5 to 15 minutes. When it says so, **take the stick out**: the PC restarts by itself and starts OpenRing from its own drive. If the PC has no drive, the screen says so and changes nothing.

### The first start

The first start takes a few minutes longer than later ones. Then the server's screen shows something like:

```
  HEMA OpenRing server, version 0.1.0 (built on Debian)

  OpenRing is running.
  Open http://openring.local:3400 from a computer on the same network,
  or http://192.168.1.23:3400

  To switch off: press the power button once and wait until the computer is off.

  To look after this server, sign in as: openring
  First-time password: abcd-efgh-jkmn
  You will be asked to choose a new password. Write it down and keep it with the kit.
```

1. On a laptop on the same network, open the address shown (`http://openring.local:3400`, or the one with numbers if the name does not open).
2. You see the OpenRing setup page. Fill it in when you set up a real event. See [Try it in a few minutes](../../README.md#try-it-in-a-few-minutes) to have a look first.
3. The sign-in on the server's own screen is only for looking after the server (for example updating it). You do not need it to run events. Each server has its own first-time password; once someone has signed in and chosen a new one, the screen stops showing it.

From now on, switching the PC on is all it takes: OpenRing starts by itself. To make it start when the power comes on, set the PC's firmware as in [The server, step 2](2-server.md#2-set-the-pc-to-switch-itself-on).

The server needs no internet, before, during or after an event.

### Updating the server

Each release also has a file `openring-server-VERSION-amd64.tar.gz`. Your event data is never touched by an update.

1. Copy that file onto any USB stick (not the server's own stick).
2. Plug it into the server. Sign in on the server's screen as `openring`.
3. Type `sudo openring-update` and press Enter. It finds the file, loads it and restarts OpenRing. It takes a few minutes.

If the new version is not right, `sudo openring-update --back` goes back to the one before. With internet, `sudo openring-update` followed by the file's web address downloads it instead.

### Moving from the stick to a drive

Start the PC from the stick and choose **Copy everything on this stick to this computer's drive**. Everything comes across: events, settings, logos and the sign-in secret, so screens do not need the event code again.

Another way, for example to a different server: on the organiser desk press **Download a backup copy**, then put that file back on the new server as described in [Updates and backups](8-updates-and-backups.md#putting-a-backup-back).

## A ring station (Raspberry Pi)

### Write the SD card

You set the scoring Wi-Fi, the station's name and a user while writing the card. Raspberry Pi Imager only offers these settings for an image it knows about, which is what the `.rpi-imager-manifest` file is for.

**With Raspberry Pi Imager and the manifest (recommended):**

1. Put the SD card in your computer. Double-click `openring-ring-station-VERSION.rpi-imager-manifest`: Raspberry Pi Imager opens with the OpenRing ring station in its list. (If double-clicking does not open it: in Imager, open **App Options**, next to **Content Repository** press **Edit**, choose **Use custom file**, pick the manifest, then **Apply & Restart**.)
2. **Device**: Raspberry Pi 5.
3. **Operating system**: HEMA OpenRing ring station.
4. **Storage**: your SD card.
5. Imager then asks for its settings. Fill in:
   - **Hostname**: the station's name, `ring1` for ring 1, `ring2` for ring 2, and so on. For an overview TV, `overview1`.
   - **Localisation**: your capital city, time zone and keyboard. The city also sets the Wi-Fi country.
   - **Username and password**: for looking after the station later. Write them down and keep them with the kit.
   - **Wi-Fi**: the **scoring** Wi-Fi's name (SSID) and password.
   - **Remote access (SSH)**: turn it on with a password, so you can look after the station from a laptop.
   - Raspberry Pi Connect: leave it off.
6. Write, and wait until it has written and checked the card. Imager downloads the image itself, so this needs internet.

The field names can differ a little between Imager versions; the five things to set are the same.

**Without the manifest** (for example while the project's downloads need a GitHub sign-in): write `openring-ring-station-VERSION.img.xz` with balenaEtcher, or with Raspberry Pi Imager and **Use custom**. Imager then offers no settings. Afterwards, take the card out and put it back in: a drive called **bootfs** appears. Open the file **openring.txt** on it in Notepad or TextEdit, fill in `wifi_name`, `wifi_password`, `wifi_country` and `hostname`, and save. The password is moved inside the Pi at the first start and removed from the file. A station written this way has no user for looking after it, which is fine for scoring.

### Put it together and start it

1. Put the Pi together with its touchscreen as in [Ring stations, step 1](4-ring-stations.md#1-put-it-together). Plug the TV into the Pi's HDMI port nearest the power socket.
2. Put the card in and switch on. The first start takes a few minutes and may restart once.
3. The touchscreen shows the OpenRing start page. The TV shows "Waiting for this station to choose its ring".
4. **The event code needs typing once.** Plug a small USB keyboard into the Pi, type the event code from the organiser desk, and unplug it. (There is no on-screen keyboard yet.)
5. Tap the ring. The TV shows that ring's scoreboard by itself, and follows if you change the ring on the touchscreen later.

After a restart, both screens go straight back to the same ring. If the TV is plugged in after the Pi has started, the scoreboard appears on it within a few seconds.

### An overview screen from the same card

Write the card the same way (name it `overview1`). Use a Pi with only a TV, no touchscreen. The TV shows the start page: plug in a mouse and keyboard once, enter the event code, click **Overview screen**, and unplug them. After that it starts as an overview screen by itself.

### Changing a station's settings later

Put its SD card in any computer and open **openring.txt** on the **bootfs** drive. It explains each setting. The one you are most likely to need is `server`: if the stations cannot find `openring.local`, put the server's number there instead, for example `server=http://192.168.1.10:3400`.

## When it does not work

| What you see | What to do |
|---|---|
| The PC does not show the OpenRing menu, it starts as before | Use the boot menu key again and pick the stick. Some PCs list it twice: try the one starting "UEFI". In the PC's firmware settings, check that booting from USB is allowed. |
| The PC says "Secure Boot violation" or similar | The stick supports Secure Boot, but some PCs refuse it anyway. Turn Secure Boot off in the PC's firmware settings. |
| The install says there is no drive to install on | The PC has no drive OpenRing can use (it needs 16 GB or more, not a USB drive). Run from the stick instead. |
| The server's screen keeps saying "OpenRing is starting" for more than ten minutes | Restart it with the power button. If it happens again, write the stick again. |
| The server's screen says it has no network address | Check the network cable and that the router is on. |
| `http://openring.local:3400` does not open | Use the address with numbers shown on the server's screen. Some Windows PCs and Android phones do not understand `.local` names. |
| A ring station says "Looking for the OpenRing server" | Check the server is on, and the station is on the scoring Wi-Fi. If the name does not work on your network, put the server's number in `openring.txt`. |
| The touchscreen stays black | Check the ribbon cable and the power lead between the screen and the Pi, as in Waveshare's instructions. If the screen is on the Pi's other display connector, see the note at the end of `config.txt` on the bootfs drive. |
| The touchscreen picture is sideways or upside down | Change `touchscreen_rotation` in `openring.txt` to `left`, `right`, `normal` or `inverted`. |
| The TV shows nothing | Use the Pi's HDMI port nearest the power socket, switch the TV to that input, and wait a few seconds. |
| A station does not join the Wi-Fi | Write the card again and check the Wi-Fi name and password, or set them in `openring.txt`. |

If none of this helps, follow the manual pages: [the server](2-server.md) and [ring stations](4-ring-stations.md).
