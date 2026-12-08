# 3. The network

**Not tested yet.** This page is written from how UniFi works, not from a tried setup, and UniFi renames its menus between versions. Treat the menu paths as directions, not exact clicks, and check everything at a rehearsal.

## What you are building

- **A scoring Wi-Fi**, with its own password, for ring stations, overview screens and the organiser's laptop. It needs no internet.
- **A spectator Wi-Fi**, with no password or a simple one, which can reach only the live page on the server.
- **A fixed address for the server**, so nothing ever has to be looked up again.
- **An internet connection**, only if you use the link to a club website. Scoring never depends on it.

## How it plugs together

| From | To |
|---|---|
| Gateway's internet port (WAN) | The travel router, Starlink or hotspot, if you bring internet. Otherwise nothing |
| Gateway LAN port 1 | The server |
| Gateway LAN port 2 | The PoE adapter's data-in port |
| PoE adapter's PoE port | The access point, by one long network lead |

The access point stands on a speaker or lighting tripod above head height, near the middle of the rings. The long lead carries both its power and its data, so it needs no socket where it stands.

## 1. Set up the gateway

Follow UniFi's own instructions to set up the Cloud Gateway Ultra with the UniFi app or a browser. You need internet for this first setup, so do it at home. Then adopt the access point in **UniFi Network** (it shows up under devices once plugged in).

## 2. Give the server a fixed address

1. Plug the server in and switch it on.
2. In UniFi Network, open **Client Devices**, find `openring`, open its settings and turn on **Fixed IP Address**. Pick an address in the network's range, for example `192.168.1.10`.
3. Restart the server so it picks up the address.

Write the address on the setup card in the rack lid. The name `openring.local` should also work for the ring stations and laptops; the address is the fallback, and it is what the spectator posters use.

### A name that works on every network (recommended)

`openring.local` is found by asking around the local network, which only works within one network: a ring station or phone on another network (another VLAN, or the guest Wi-Fi) cannot find it. The gateway can hold a name for the server instead, and every network it looks after can then use it.

1. In UniFi Network, add a DNS record: a **Host (A)** record named `openring.internal` pointing at the fixed address from step 2. In recent versions it is under **Settings, Policy Table** (some versions call it Policy Engine), **Create New Policy, DNS**. The menu has moved between versions, so look for "DNS" if it is not there.
2. Check it from a laptop on each network: `http://openring.internal:3400` opens the desk's front page.
3. On each ring station's SD card, set `server=openring.internal` in **openring.txt** (see [Changing a station's settings later](0-easy-install.md#changing-a-stations-settings-later)).

`.internal` is set aside for private networks, so it never clashes with a real website. The secure address works with it straight away (`https://openring.internal`): the server makes a certificate for any name ending in `.internal`, `.lan` or `.home.arpa`, and devices that trust the server's certificate trust it for this name too.

The name is kept by the gateway, so it only works on a network the gateway runs. At a venue where you use the venue's own router, use the address instead. Spectator posters keep using the address, which works everywhere.

## 3. The scoring Wi-Fi

In **Settings, WiFi**, create a network:

- **Name**: something plain such as `OpenRing`.
- **Password**: a strong one. Write it on the setup card.
- **Security**: **WPA2** (UniFi: "WPA2" or "WPA2/WPA3", not "WPA3" alone). The Raspberry Pi 4's Wi-Fi chip drops off WPA3-only networks every few minutes: the station joins again by itself, but it can be off the server for up to a minute each time, which you do not want in the middle of a match. Use WPA2 for the scoring Wi-Fi whichever Pi you have. With a strong password WPA2 is safe for this: the scoring Wi-Fi carries only scores, and it needs no internet.
- **Network**: the default network (the one the server is on).
- **Band**: 5 GHz if every device supports it. A hall full of phones is hard on Wi-Fi, and that is the largest risk in this whole design.

In the access point's own settings, set the 5 GHz channel to a fixed channel and a channel width of 40 MHz rather than leaving it on automatic, so it does not change channel during an event.

## 4. The spectator Wi-Fi

In **Settings, WiFi**, create a second network:

- **Name**: something that explains itself, such as `Live scores`.
- **Password**: none, or a simple one printed on the posters.
- **Network**: a **new** network just for guests, with its own address range (UniFi may call this a guest network, a hotspot or a virtual network).
- **Client device isolation**: on, so phones cannot see each other.
- **Speed limit per device**: a modest limit, for example 2 Mbps, so a crowd cannot crowd out the ring stations.

Then, in the firewall settings, allow the guest network to reach **only the server's address, on port 3400**, and block everything else between the guest network and the scoring network. On newer versions of UniFi Network this is a policy from the guest or hotspot zone to the internal zone. On older ones it is a "LAN in" rule.

Check it from a phone on the spectator Wi-Fi:

- `http://<server address>:3400/live` opens. That is the page spectators use.
- The gateway's own address does not open.

The live page shows nothing private, so the other OpenRing pages being reachable from the guest network is not a leak: the desk needs the organiser's password, a screen needs the event code before it can score, and the scoreboards and overview only show what is public anyway. Blocking everything but port 3400 is about keeping phones away from the rest of the network.

## 5. Internet (optional)

Only needed for the link to a club website. Whatever you use plugs into the gateway's internet port, so nothing else changes:

- **A UniFi travel router** joined to the venue's Wi-Fi or a hotspot puck, handing it on by cable. It also deals with a venue's sign-in page.
- **A Starlink Mini** by cable, where there is open sky.

If the internet drops, OpenRing keeps scoring and the website catches up when it comes back.

## The secure address (https)

Everything in OpenRing works at the plain address, `http://SERVER:3400`. A secure address beside it, `https://SERVER`, is optional. What it adds is what browsers call a secure context, which they require for a few things. A later version can use it to make the scorekeeper page open again even with no connection (a "service worker" keeps the page on the device), and to let the check-in page use a phone's camera. Neither is built yet. Either way the scores travel only on your own scoring Wi-Fi, behind its own password.

There are two ways to have a secure address. Only the first is built in.

### 1. The server's own certificate authority (built in)

The ready-made server stick does this by itself, and a server made by hand can with one command (see [The server: the secure address](2-server.md#the-secure-address-optional)). The server makes a small certificate authority of its own the first time it starts, and gives out certificates from it for its numbers and `openring.local`. It needs no internet, ever, and nothing to look after: the root lasts 10 years, and the certificates made from it renew by themselves and follow the server's number when it changes.

The catch: a browser only stops warning once the device trusts that authority, and a device trusts nothing it has not been told to. So each device that needs the secure address trusts it once, from `http://SERVER:3400/certificate`, which has the steps for each kind of device and the fingerprint to compare with the server's own screen. Ring stations made from the ready-made card do it by themselves the first time they reach the server ("trust on first use": they believe the first OpenRing server they find on the scoring network). Spectators' phones keep using the plain address.

If the server is set up afresh (a new install, or the stick written again), it makes a new authority and every device has to trust the new one. A device that trusts the authority would believe any address the server vouches for, so if the server or its stick is lost, remove "HEMA OpenRing server CA" from those devices. Devices also need the right date and time.

### 2. A real certificate for a domain you own (not built)

If the club owns a domain, for example `example.org`, the server could have a certificate from a public certificate authority such as Let's Encrypt for a name like `openring.example.org`. Every device already trusts those, so nothing warns, on any device, and there is nothing to install. This is written up here so it can be weighed; it is not built.

How it would work:

- In the domain's DNS, `openring.example.org` points at the server's private address, for example `192.168.1.10`. That address means nothing outside your own network, which is fine.
- Caddy proves to Let's Encrypt that you own the domain through the DNS (the "DNS challenge"), not by being reached from the internet, so the server never has to be open to the internet. For a domain on Cloudflare, that is Caddy built with Cloudflare's DNS plugin (`caddy-dns/cloudflare`) and a Cloudflare token that may only change that domain's DNS.
- Stations, posters and the organiser use `https://openring.example.org`.

What it costs:

- **Internet, regularly.** Let's Encrypt certificates last 90 days, and are getting shorter over the next few years. Caddy renews them about a month before they run out, so the server needs internet at least every few weeks, for example at club nights. At an event with no internet it keeps using the certificate it has, as long as that has not run out.
- **The name has to work at the venue.** With no internet, devices cannot look the name up in public DNS, so the router has to answer for it itself (a local DNS record, which UniFi and most routers can hold). Some routers also refuse public names that point at private addresses ("DNS rebinding protection"), and need an exception for this one.
- A token that can change the domain's DNS lives on the server, and the domain costs money every year and needs looking after.

| | 1. The server's own authority | 2. A real certificate |
|---|---|---|
| Browsers warn | until each device trusts it once | never |
| Ring stations | trust it by themselves | nothing to do |
| Internet | never | to get the certificate and at least every few weeks after; and a local DNS record at the venue |
| To look after | nothing; a fresh server means trusting again | the domain, a DNS token, renewals |
| Cost | none | the domain |
| Built | yes | no |

## Without UniFi

Any router works for the scoring Wi-Fi: give the server a fixed address (often called a "DHCP reservation" or "static lease") and create one Wi-Fi network, with WPA2 security (or a WPA2/WPA3 mixed mode), not WPA3 alone. A spectator network with access to only one address needs a router that supports guest networks with firewall rules. If yours does not, leave spectators on their own mobile data and use the website link for live scores instead.

## Things that catch people out

- **Phones dislike Wi-Fi with no internet.** Many warn "no internet connection" and some quietly switch to mobile data, which cannot reach the server. Say so on the poster: "Scores only. Stay connected when your phone asks."
- **Name lookups across the two networks.** `openring.local` does not cross from the guest network to the scoring network. Spectator posters must use the server's number.
- **Channel changes mid-event.** Fixed channels avoid them.
- **WPA3-only Wi-Fi.** Ring stations on a Raspberry Pi 4 keep dropping off it for up to a minute at a time. Use WPA2 or WPA2/WPA3 for the scoring Wi-Fi.
- **The secure address on the spectator network.** The firewall rule above lets guests reach port 3400 only, so spectators use the plain address, which needs nothing installed. Devices on the scoring network reach the secure address on port 443.
