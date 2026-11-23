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

## 3. The scoring Wi-Fi

In **Settings, WiFi**, create a network:

- **Name**: something plain such as `OpenRing`.
- **Password**: a strong one. Write it on the setup card.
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

## Without UniFi

Any router works for the scoring Wi-Fi: give the server a fixed address (often called a "DHCP reservation" or "static lease") and create one Wi-Fi network. A spectator network with access to only one address needs a router that supports guest networks with firewall rules. If yours does not, leave spectators on their own mobile data and use the website link for live scores instead.

## Things that catch people out

- **Phones dislike Wi-Fi with no internet.** Many warn "no internet connection" and some quietly switch to mobile data, which cannot reach the server. Say so on the poster: "Scores only. Stay connected when your phone asks."
- **Name lookups across the two networks.** `openring.local` does not cross from the guest network to the scoring network. Spectator posters must use the server's number.
- **Channel changes mid-event.** Fixed channels avoid them.
