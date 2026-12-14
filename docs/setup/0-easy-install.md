# The easy way: ready-made images

This page sets up OpenRing by writing one file to a USB stick (for the server) and one file to an SD card (for each ring station). You do not need to type any commands.

The longer pages in this guide ([the server](2-server.md), [ring stations](4-ring-stations.md)) do the same by hand. Use them if something here does not work for you.

**Be aware:** the ring station image has never been tried on a real Raspberry Pi 5 or on the real touchscreen yet. The server stick has been tried once on a real PC (version 0.1.0, running from a USB stick); what that showed is fixed in 0.1.1, which so far has only been tried in virtual computers. Try both at a club night before an event depends on them, and tell us how it went.

## What you need

- A computer to download the files and write them: Windows, macOS or Linux.
- For the server: a PC (see the [shopping list](1-shopping-list.md)) and a **USB 3 stick of 32 GB or more from a known brand** (SanDisk, Samsung, Kingston or similar). It will be wiped.
- For each ring station: a Raspberry Pi 5 (or 4) with its touchscreen, and an SD card of 32 GB or more. It will be wiped. Two touchscreens are supported: the Waveshare 10.1-DSI-TOUCH-A and the Raspberry Pi Touch Display 2, 7 inch (see the [shopping list](1-shopping-list.md#which-touchscreen)).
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

**A stick can make the server slow.** USB sticks are slow at small writes, and every score entry is a small write that the server waits for, so that a score it has accepted is safe even if the power goes. On a cheap stick one such wait can take a second or more, and the server answers nobody meanwhile. With a few ring stations, overview screens and desk laptops all asking for news, that adds up: screens show "Slow connection" and the desk feels sluggish. **For real events, use a solid-state drive**: the PC's own drive (choose an install line in the menu), or a USB SSD written like the stick. The server times its own writes; when its storage is slow, it asks the screens to check in less often (scoreboards every 3 seconds instead of every second, phones every 15), which keeps it answering. Score entries are always sent at once. It goes back to the usual pace by itself within a few minutes once writes are quick again.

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

The first start takes longer than later ones: usually a few minutes, but **up to 20 minutes on a slow USB stick**. While it works, the screen says "Setting up for the first time", what it is doing and how many minutes have passed. **Do not switch off while it says this.** The screen only asks you to restart the computer if something has really gone wrong.

While the PC starts, a few lines of computer text may flash past, such as `DMAR: [Firmware Bug]: ...` or `SGX disabled or unsupported by BIOS`. They are harmless notes about the PC's firmware and can be ignored.

When it is ready, the server's screen shows something like:

```
  HEMA OpenRing server, version 0.1.1 (built on Debian)

  Server address: http://192.168.1.23:3400   (also http://openring.local:3400)
  Secure address: https://192.168.1.23   (also https://openring.local)
  To trust it on a device, open http://192.168.1.23:3400/certificate
  Certificate fingerprint begins: 3F:A2:17:C4:5B:0E:91:D8

  OpenRing is running. Open the server address above from a computer on the
  same network.

  To switch off: press the power button once and wait until the computer is off.

  Running from the USB stick. Never pull the stick out while the server is on.

  To look after this server, sign in as: openring
  First-time password: abcd-efgh-jkmn
  When you sign in, you are first asked for the first-time password again,
  then for a new password twice. Choose at least 8 characters, not the same
  as the first-time password. Write it down and keep it with the kit.
```

1. On a laptop on the same network, open the server address shown at the top of the server's screen (the one with numbers, or `http://openring.local:3400`). The address is shown from the moment the PC has one, even while OpenRing is still starting, so you can already note it for the ring stations.
2. You see the OpenRing setup page. Fill it in when you set up a real event. See [Try it in a few minutes](../../README.md#try-it-in-a-few-minutes) to have a look first.
3. The sign-in on the server's own screen is only for looking after the server (for example updating it). You do not need it to run events. If the organiser password is ever forgotten, the sign-in page's **Forgot the password?** can show a one-time reset code on this screen, under the server address (see [Organisers and passwords](../USER-GUIDE.md#organisers-and-passwords)). Each server has its own first-time password; once someone has signed in and chosen a new one, the screen stops showing it.

**Signing in the first time** (on the server's own keyboard, or from a laptop with `ssh openring@openring.local`):

1. At `login:` type `openring`. At `Password:` type the first-time password from the screen, with its dashes. Nothing shows while you type a password: that is normal.
2. It says the password must be changed now. At `Current password:` type **the first-time password again**.
3. At `New password:` type your new password: at least 8 characters, not the same as the first-time one. At `Retype new password:` type it again, exactly the same.

If it says "Authentication token manipulation error", the password was not changed. The line above it says why: usually something other than the first-time password was typed at `Current password:`, or the two new passwords were not the same. Sign in again with the first-time password and repeat the steps.

From now on, switching the PC on is all it takes: OpenRing starts by itself. To make it start when the power comes on, set the PC's firmware as in [The server, step 2](2-server.md#2-set-the-pc-to-switch-itself-on).

The server needs no internet, before, during or after an event.

### The secure address (https)

The server can be opened two ways:

- the **server address**, such as `http://192.168.1.23:3400`, which works on every device with nothing to set up. Spectators use this one.
- the **secure address**, such as `https://192.168.1.23` or `https://openring.local`. Today every page works the same at both. The secure address is there so that later versions can do what browsers only allow on a secure address: the scorekeeper page opening again even with no connection, and the check-in page using a phone's camera.

The server makes the certificate for the secure address itself, from a small certificate authority it creates the first time it starts. There is nothing to look after: it needs no internet, follows the server's address when it changes, and its root lasts 10 years. But a device only trusts it once it has been told to; until then the browser shows a warning such as "Your connection is not private". **Do not click through that warning.** Trust the certificate instead, once on each device that needs the secure address:

1. On the device, open the address the server's screen shows after "To trust it on a device", for example `http://192.168.1.23:3400/certificate`.
2. Check that the fingerprint at the top of that page starts the same as "Certificate fingerprint begins" on the server's own screen.
3. Press **Download the certificate** and follow the steps on that page for the device: Windows, Mac, iPhone or iPad, Android, or Chromebook.

**Ring stations do this by themselves.** The first time a station reaches the server, it fetches the certificate over the plain address, trusts it, and opens its pages at the secure address from then on. This is "trust on first use": the station believes the first OpenRing server it finds on the scoring network, which is fine on your own network with its own Wi-Fi password. If the server's certificate changes later, the station does not trust the new one by itself (see [When a station says the server's certificate has changed](#when-a-station-says-the-servers-certificate-has-changed)).

**The certificate stays the same** through restarts, power cuts and updates. "Copy everything on this stick to this computer's drive" takes it along. A fresh install on a drive, or writing the stick again, makes a new one, and then every device has to trust the new one.

**The clocks must be right.** A certificate is only good from the moment it was made, so a device whose date is wrong shows a warning. Ring stations take the time from the server when they have no internet. The server keeps the PC's own clock: if that is wrong, set it in the PC's firmware settings.

**Keep the server safe.** A device that trusts the certificate would believe any address the server vouches for. If the stick or the server is lost, remove "HEMA OpenRing server CA" from the devices that trusted it.

For what else is possible, such as a certificate that no device warns about, see [The network: the secure address](3-network.md#the-secure-address-https).

### Updating the server and the ring stations

No need to write the stick or the SD cards again. Update at home before an event, not in the hall. Your event data is never changed by an update, and you can always go back.

- **With internet:** on the organiser desk, open **Settings**, then **Updates**, and press **Check for updates**. If there is a newer version, press **Install the update**. The server's own screen also says "Update available" when it has found one (it looks once a day when it has internet).
- **With no internet:** download `openring-server-update-VERSION.tar.gz` from the release page on any computer, copy it onto a USB stick (not the server's own stick), plug it into the server, and on the desk press **Look on the USB stick**, then **Install this one**.

The server checks the file is signed by OpenRing and complete, keeps a copy of the event data, installs the new version and starts again. Every screen loses the connection for a minute or two and comes back by itself. If the new version does not start, the server goes back to the old one by itself.

**The ring stations follow by themselves.** Each one asks the server for its update when it starts, so switch them on once at home after updating the server. The screen says "Updating this station" for a minute, then the station starts again. They never need the internet.

To go back: **Go back to the previous version** on the same tab. The whole story, and the same from the server's own screen (`sudo openring-update`), is in [Updates and backups](8-updates-and-backups.md#updating-openring).

A server stick made before update files existed (its desk has no **Updates** tab under Settings) cannot take an update file: write its stick again once with the new version (download a backup copy of the event first), or update only the app with `openring-server-VERSION-amd64.tar.gz` and `sudo openring-update` as before. Ring stations from before then do not look for updates either: write their SD cards again once.

### Moving from the stick to a drive

Start the PC from the stick and choose **Copy everything on this stick to this computer's drive**. Everything comes across: events, settings, logos and the sign-in secret, so screens do not need the event code again.

Another way, for example to a different server: on the organiser desk press **Download a backup copy**. On the new server, set up any event, then on its desk use **Settings**, **Backup**, **Restore from a backup** with that file, as described in [Updates and backups](8-updates-and-backups.md#putting-a-backup-back).

## A ring station (Raspberry Pi)

### Write the SD card

You set the scoring Wi-Fi, the station's name and a user while writing the card. Raspberry Pi Imager only offers these settings for an image it knows about, which is what the `.rpi-imager-manifest` file is for.

**With Raspberry Pi Imager and the manifest (recommended):**

1. Put the SD card in your computer. Double-click `openring-ring-station-VERSION.rpi-imager-manifest`: Raspberry Pi Imager opens with the OpenRing ring station in its list. (If double-clicking does not open it: in Imager, open **App Options**, next to **Content Repository** press **Edit**, choose **Use custom file**, pick the manifest, then **Apply & Restart**.)
2. **Device**: Raspberry Pi 5 (or Raspberry Pi 4).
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

### Which touchscreen

The card is ready for the **Waveshare 10.1-DSI-TOUCH-A**. For the **Raspberry Pi Touch Display 2, 7 inch**, change one line before the first start: take the card out and put it back in, open **openring.txt** on the **bootfs** drive in Notepad or TextEdit, and change

```
screen=waveshare-10.1
```

to

```
screen=rpi-touch-2-7
```

Save it. For the **original Raspberry Pi 7 inch display** (800 by 480), or a copy of it such as Hosyond's 7 inch DSI screen, write `screen=rpi-touch-7` and also change `touchscreen_rotation=right` to `touchscreen_rotation=normal`, because that screen is landscape already. The other choice is `screen=auto`, which lets the Pi look for an official Raspberry Pi touchscreen by itself; it never finds the Waveshare, so naming the screen is the safer choice.

The same choices are on the station's own settings screen (**Station settings** on its screen, then **Screens**), and on the organiser desk's **Ring stations** page once the station has reached the server. See [Ring stations: changing a station's settings](4-ring-stations.md#changing-a-stations-settings).

On a Pi 5 the ribbon cable goes into the display connector marked **CAM/DISP 1**. If you used **CAM/DISP 0** instead, also change `screen_connector=1` to `screen_connector=0`. A Pi 4 has only one display connector (marked DISPLAY): leave `screen_connector=1`.

The Pi reads its screen settings only when it is switched on, so the station applies a change by **restarting once by itself** at the next start. That start takes about a minute longer, and the touchscreen may stay black or show a small picture until the restart. This also happens later if you change `screen` or `screen_connector` on a station that already works.

**What to check** after the first start:

- The touchscreen shows the start page in landscape, the right way up. If it is upside down, change `touchscreen_rotation=right` to `left` in `openring.txt` (on a Touch Display 2 this depends on which way round it sits in its stand).
- A tap lands where your finger is. The station turns the touch with the picture by itself, so this should follow; if it does not, write down what happens and report it.
- On the scorekeeper page the whole match fits on the screen with nothing cut off at the bottom.

### Put it together and start it

1. Put the Pi together with its touchscreen as in [Ring stations, step 1](4-ring-stations.md#1-put-it-together). Plug the TV into the Pi's HDMI port nearest the power socket.
2. Put the card in and switch on. The first start takes a few minutes and may restart once.
3. The touchscreen shows the OpenRing start page. The TV shows "Waiting for this station to choose its ring".
4. **The event code needs typing once.** The touchscreen shows keys for it: tap the event code from the organiser desk, then **Continue**. No keyboard is needed. (If the keys do not show, tap **Show the keypad**. A USB keyboard works too.)
5. Tap the ring. The TV shows that ring's scoreboard by itself, and follows if you change the ring on the touchscreen later.

After a restart, both screens go straight back to the same ring. If the TV is plugged in after the Pi has started, the scoreboard appears on it within a few seconds.

The first time the station reaches the server, it trusts the server's certificate and a few seconds later, opens its pages again at the secure address (see [The secure address](#the-secure-address-https)). If the event code was typed before that, the station may ask for it once more.

### An overview screen from the same card

Write the card the same way (name it `overview1`). Use a Pi with only a TV, no touchscreen. The TV shows the start page: plug in a mouse once, click **Show the keypad**, click the event code and **Continue**, click **Overview screen**, and unplug it. A keyboard works too. After that it starts as an overview screen by itself.

### Changing a station's settings later

Most settings can be changed without taking the card out: on the organiser desk's **Ring stations** page, or with **Station settings** on the station's own screen (see [Ring stations: changing a station's settings](4-ring-stations.md#changing-a-stations-settings)). Or put its SD card in any computer and open **openring.txt** on the **bootfs** drive. It explains each setting. The one you are most likely to need is `server`: if the stations cannot find `openring.local`, put the server's number there instead, for example `server=192.168.1.10` (`http://` and `:3400` are added for you).

**If Windows shows no bootfs drive** when the card is in: right-click the Start button and choose **Disk Management**. Find the card (a small disk of 32 GB or so), right-click its first partition (about 512 MB, FAT32, labelled bootfs), choose **Change Drive Letter and Paths**, press **Add**, pick a letter and press **OK**. Do not let Windows format anything on the card: if it offers to, press **Cancel**. The letter stays for that card. Or set the address on the station itself, below.

### Setting the server address on the station itself

The page has keys of its own on the touchscreen, so no keyboard is needed to type the address. A USB keyboard works too.

- **When the station cannot find the server**, its screen says "Looking for the OpenRing server" and shows the address it is trying. Below that it shows the station's own address and network, for example "This station: 192.168.20.14 (Wi-Fi Home) / 192.168.1.37 (cable)". If the server's number is on a different network from the station (the first three parts of the number differ), it says so in a yellow box: "The server is on a different network from this station". Then the station and the server are not on the same Wi-Fi or router: put both on the same network, or check the address.
- **After 20 seconds** a box appears, filled in with the current address, with keys below it. Tap **Clear**, tap the server's number as shown on the server's own screen, for example `192.168.1.10` (or `192.168.1.10:3400`, or the whole `http://` address), and tap **Save**. On a keyboard, type it and press **Enter**. The station tries the new address at once and opens the pages there.
- **If the station found a server, but the wrong one**, tap **Station settings** at the bottom of its start page (or **Settings** in the top bar of the scorekeeper page, beside Change ring, at any time, even during a match), then **Server address**. Or plug in a USB keyboard and press **Ctrl+Alt+S**: the same address page as above opens with the box and its keys ready. Tap **Close** (or press Ctrl+Alt+S again) to close it without changing anything.

A secure address such as `https://192.168.1.10` is accepted too. Either way, the station uses the server's secure address by itself once it trusts the server's certificate.

What you type is kept on the station and also written into `openring.txt` on the card, so the card always shows the address in use. Leave the box empty and save to go back to what `openring.txt` says. If someone later changes `openring.txt` on a computer, the card wins at the next start. When the address changes, the station opens its pages again at the new address; scores still waiting to be sent to the old server stay on the station and are sent if it is set back.

### When a station says the server's certificate has changed

The station shows "The server's certificate has changed" over the scorekeeper page, with two fingerprints: the one it trusts and the one the server now offers. That is expected when the server was installed fresh or its stick written again, or when the station was moved to another server. Meanwhile the station keeps working at the plain address, so scoring carries on.

1. Check that the start of the new fingerprint matches "Certificate fingerprint begins" on the server's own screen.
2. Plug a USB keyboard into the station and press **Enter**. The station trusts the new certificate and opens its pages at the secure address again.

Tapping the screen does not trust it, only a keyboard does, so a passer-by cannot. To decide later, tap **Not now**: the station asks again at its next start, and **Ctrl+Alt+S** shows it at any time.

## When it does not work

| What you see | What to do |
|---|---|
| The PC does not show the OpenRing menu, it starts as before | Use the boot menu key again and pick the stick. Some PCs list it twice: try the one starting "UEFI". In the PC's firmware settings, check that booting from USB is allowed. |
| The PC says "Secure Boot violation" or similar | The stick supports Secure Boot, but some PCs refuse it anyway. Turn Secure Boot off in the PC's firmware settings. |
| The install says there is no drive to install on | The PC has no drive OpenRing can use (it needs 16 GB or more, not a USB drive). Run from the stick instead. |
| The server's screen says "Setting up for the first time" for a long time | Wait: on a slow USB stick this can take up to 20 minutes. Do not switch off. The screen shows the minutes that have passed, and says so if something goes wrong. A USB 3 stick in a blue USB 3 socket is much quicker. |
| The server's screen says "Something went wrong while starting OpenRing", "OpenRing keeps stopping" or "OpenRing has made no progress for 30 minutes" | Restart the computer once: press the power button, wait until it is off, and switch it on again. If the message comes back, write the stick again or try another stick, preferably in a blue USB 3 socket. |
| The server's screen says "The USB stick has a problem" | The stick cannot save any more. If the organiser desk still opens, download a backup copy first. Then write the stick again or use another stick. |
| Lines such as `DMAR: [Firmware Bug]` or `SGX disabled or unsupported by BIOS` flash past when the PC starts | Harmless notes about the PC's firmware. Ignore them. |
| Signing in says "Authentication token manipulation error" | The password was not changed. At `Current password:` type the first-time password again, then the new password twice, the same both times and at least 8 characters. See [Signing in the first time](#the-first-start). |
| The server's screen says "Server address: none yet" | Check the network cable and that the router is on. |
| `http://openring.local:3400` does not open | Use the address with numbers shown on the server's screen. Some Windows PCs and Android phones do not understand `.local` names. |
| A ring station says "Looking for the OpenRing server" | Check the server is on, and the station is on the scoring Wi-Fi. If the name does not work on your network, type the server's number in the box that appears after 20 seconds (with the keys on the screen), or put it in `openring.txt`. See [Setting the server address on the station itself](#setting-the-server-address-on-the-station-itself). |
| A ring station says "The server is on a different network from this station" | The station and the server have numbers on different networks, so they cannot reach each other. Its screen shows the station's own number and network. Put the station on the same Wi-Fi as the server (or the server on the same router), or check the server address. |
| A ring station opened the wrong server, or an old address | Tap **Station settings** at the bottom of its start page, then **Server address**, and type the right one on the screen's keys. Or plug in a USB keyboard and press **Ctrl+Alt+S**. |
| A ring station is on the wrong Wi-Fi, or a new venue's Wi-Fi is needed | From the desk, while it still reaches the server: **Ring stations**, **Change the Wi-Fi**. On the station: tap **Station settings**, then **Wi-Fi**. A station that lost the server while showing the scorekeeper page offers **Station settings** in the top right corner of its screen after about half a minute. |
| Station settings asks for an event code nobody knows | That station runs a test version up to 0.4.0-test.6, which asked for the code of the last event it joined (newer versions ask for none). Use that event's code, or change `openring.txt` on the SD card on a computer, then update the station. |
| Windows shows no **bootfs** drive for the SD card | Give it a drive letter in Disk Management: see [Changing a station's settings later](#changing-a-stations-settings-later). Or set the address on the station with Ctrl+Alt+S. |
| Screens say "Slow connection", or the desk is slow, while the server runs from a USB stick | The stick is slow at small writes. The server already asks screens to check in less often. Fewer screens help; for real events, use a solid-state drive (the PC's own drive, or a USB SSD). See [A stick can make the server slow](#two-ways-to-use-the-stick). |
| A browser says "Your connection is not private" or similar at the secure address (`https://...`) | That device does not trust the server's certificate yet. Open the address the server's screen shows after "To trust it on a device" and follow the steps there, or use the plain server address instead. See [The secure address](#the-secure-address-https). |
| The secure address still warns after trusting the certificate | Check the date and time on the device and on the server. Close and reopen the browser. On an iPhone, also turn the certificate on under Settings, General, About, Certificate Trust Settings. |
| The server's screen says "Secure address (https): not working just now" | The plain server address still works, so scoring is not affected. Restart the computer once when it suits you. |
| A ring station says "The server's certificate has changed" | See [When a station says the server's certificate has changed](#when-a-station-says-the-servers-certificate-has-changed). |
| A screen says "Reconnecting" or "Offline" | Several requests in a row got no answer, or nothing for 10 seconds or more. Check the Wi-Fi and that the server is on. A scorekeeper keeps every entry and sends it when the server answers again. |
| The touchscreen stays black | Check the ribbon cable and the power lead between the screen and the Pi, as in the screen's own instructions, and that the cable is the right one for your Pi (see the [shopping list](1-shopping-list.md#which-touchscreen)). Check `screen=` in `openring.txt` names your screen (`waveshare-10.1`, `rpi-touch-2-7` or `rpi-touch-7`), and on a Pi 5 that `screen_connector=` matches the connector the cable is in (1 for CAM/DISP 1, 0 for CAM/DISP 0). After changing either, switch on and wait: the station restarts once by itself. Do not edit the lines between the "HEMA OpenRing touchscreen" marks in `config.txt`: they are written again from `openring.txt` at every start. |
| The touchscreen picture is sideways or upside down | Change `touchscreen_rotation` in `openring.txt` to `left`, `right`, `normal` or `inverted` (the original 7 inch display, `rpi-touch-7`, needs `normal`). |
| Taps on the touchscreen land in the wrong place, or only work with the TV unplugged | The station ties every touch device to the touchscreen by itself. If it still happens, set `touchscreen=` in `openring.txt` to the touchscreen's name (usually `DSI-1`) and report it, with the station's log if you can. |
| The TV shows nothing | Use the Pi's HDMI port nearest the power socket, switch the TV to that input, and wait a few seconds. |
| A station does not join the Wi-Fi | Write the card again and check the Wi-Fi name and password, or set them in `openring.txt`. |

If none of this helps, follow the manual pages: [the server](2-server.md) and [ring stations](4-ring-stations.md).
