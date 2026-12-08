<p align="center"><img src="public/openring-logo-512.webp" alt="The OpenRing badge: crossed longswords, a fencing mask and a shield" width="240"></p>

# HEMA OpenRing

Tournament scoring for historical fencing (HEMA) that a club can run by itself, in the hall, with no internet.

One small computer runs the app. Every screen in the hall is a web page from that computer:

- **At each ring**, a scorekeeper screen at the table and a scoreboard facing the fighters.
- **Around the hall**, overview TVs showing every ring, pool tables and brackets.
- **On phones**, a live page for spectators and fighters.
- **At the desk**, the organiser's page for check-in, pools, brackets and results.

It runs a tournament from check-in to final placings: pools, single or double elimination brackets, several rings at once, sudden death, withdrawals and a results file. Rules are settings, not code, so a club can match the rule set it fights under. A link to a club website is optional.

This is an early version, free to use under the MIT licence. See [what is not built yet](docs/ROADMAP.md) and [what has been tested](docs/TESTING.md).

## What it looks like

| The organiser desk | The scorekeeper at the ring table |
| --- | --- |
| ![The organiser desk's Today page](docs/screenshots/tour-desk-today.png) | ![The scorekeeper's screen during a match](docs/screenshots/tour-scorekeeper.png) |
| **The scoreboard facing the fighters** | **The overview TV with every ring** |
| ![The scoreboard on a TV during a match](docs/screenshots/tour-scoreboard.png) | ![The overview screen showing every ring](docs/screenshots/tour-overview-rings.png) |

More in [the tour](docs/TOUR.md): a division's page, a bracket on the overview and the live page on a phone.

## Try it in a few minutes

You need [Docker Desktop](https://www.docker.com/products/docker-desktop/) (Windows or macOS) or Docker Engine (Linux). Nothing else.

1. Download this project and unpack it.
2. Open a terminal in the project folder and run:

   ```
   docker compose up
   ```

   The first time, this builds the app, which takes a few minutes. Later starts take seconds.
3. Open **http://localhost:3400** in Chrome or Firefox.
4. Fill in the setup page. Leave "Load a made-up tournament" ticked.
5. On the organiser desk's **Today** page, in the **Made-up tournament loaded** card, open ring 1's **Scorekeeper** and **Scoreboard**. Put the two windows side by side.
6. Press **Start clock**, tap **Red scored**, tap **High**, tap **Confirm**. Watch the scoreboard follow.

Then try [three rings and the overview](docs/USER-GUIDE.md#try-three-rings-and-the-overview), or [a division from the draw to the final](docs/USER-GUIDE.md#try-a-division-from-the-draw-to-the-final).

## Guides

| I want to | Read |
|---|---|
| Set up the server and ring stations by writing one file to a USB stick or an SD card | [The easy way: ready-made images](docs/setup/0-easy-install.md) |
| Build the kit for real events: what to buy, the server, the network, ring stations, packing, the day itself | [Setup guide](docs/setup/README.md) |
| Run my first tournament, step by step, the way the desk's Next step guide does | [Running your first tournament](docs/FIRST-TOURNAMENT.md) |
| Run an event: rings, pools, brackets, check-in, withdrawals, the website link | [User guide](docs/USER-GUIDE.md) |
| Know what has been tried and what has not | [What was tested](docs/TESTING.md) |
| See what is missing | [What is not built yet](docs/ROADMAP.md) |
| Run it without Docker, or change the code | [Running and changing the code](docs/DEVELOPING.md) |
| See every kind of screen before installing anything | [The tour](docs/TOUR.md) |
| Make a screen look like the rest: colours, type, icons, words | [Design rules](docs/DESIGN.md) |
| 3D print a ring station's case and stand, or parts for the server rack | [Things to 3D print](hardware/README.md) |
| Build the ready-made images yourself | [Building the images](installer/README.md) |
| Connect a club website | [The website link specification](docs/website-link/SCORING-LINK-v1.1.md) |
| Know what leaves the hall, and what an event report holds | [Privacy](docs/PRIVACY.md) |
| Ask a question, share an idea, or report a problem | [Discussions](https://github.com/MaceWindu42/hema-openring/discussions) and [Issues](https://github.com/MaceWindu42/hema-openring/issues/new/choose) |

## Licence

MIT. See [LICENSE](LICENSE).
