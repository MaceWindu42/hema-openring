// The walkthrough that sets up the rings (/desk/rings/setup): its steps,
// the words for each kind of kit, and which rings are ready, worked out
// from the desk's live data. No React here, so it can be tested, and the
// walkthrough and the printed ring cards say the same thing. What it says
// about the kit follows docs/setup: never add a step that is not there.
import { NO_MORE_MATCHES } from "./on-deck";

export type Kit = "station" | "laptop" | "tablet";

export const KITS: { id: Kit; name: string; what: string }[] = [
  { id: "station", name: "A ring station", what: "A Raspberry Pi (a small computer) with a touchscreen, and a TV." },
  { id: "laptop", name: "A laptop and a TV", what: "Any laptop with a current Chrome or Firefox (both are web browsers)." },
  { id: "tablet", name: "A tablet or phone only", what: "Scores are tapped in on it. There is no TV scoreboard. Try a practice match on it first." },
];

// One answer for every ring, and the rings that differ. Kept in this
// browser only: it decides which instructions are shown, nothing else.
export interface KitAnswers {
  all: Kit;
  different: Record<number, Kit>;
}

export const NO_ANSWERS: KitAnswers = { all: "station", different: {} };
export const ANSWERS_KEY = "openring.ringKit";
// The scoring Wi-Fi's name and the server's number, typed here for the
// instructions and the ring cards. Never the Wi-Fi password.
export const WIFI_KEY = "openring.scoringWifi";
export const NUMBER_KEY = "openring.serverNumber";

const isKit = (value: unknown): value is Kit => KITS.some((kit) => kit.id === value);

// The saved answers, or null when there are none or they make no sense.
export function readAnswers(text: string | null | undefined): KitAnswers | null {
  if (!text) return null;
  try {
    const saved = JSON.parse(text) as { all?: unknown; different?: unknown };
    if (!isKit(saved.all)) return null;
    const different: Record<number, Kit> = {};
    for (const [ring, kit] of Object.entries((saved.different ?? {}) as Record<string, unknown>)) {
      if (/^[1-9][0-9]?$/.test(ring) && isKit(kit)) different[Number(ring)] = kit;
    }
    return { all: saved.all, different };
  } catch {
    return null;
  }
}

export const kitFor = (answers: KitAnswers, ring: number): Kit => answers.different[ring] ?? answers.all;

// What the walkthrough needs of the desk's data (DeskData fits it).
export interface RingsNow {
  rings: { number: number; status: { screens: number; connectedScreens: number } }[];
  ringClashes: number[];
}

export type RingState = "none" | "away" | "joined" | "clash";

export function ringState(data: RingsNow, ring: number): RingState {
  if (data.ringClashes.includes(ring)) return "clash";
  const status = data.rings.find((item) => item.number === ring)?.status;
  if (!status || status.screens === 0) return "none";
  return status.connectedScreens > 0 ? "joined" : "away";
}

// What a ring still lacks, or null when it is ready.
export function missingWords(state: RingState): string | null {
  if (state === "joined") return null;
  if (state === "clash") return "Two or more screens are set as this ring";
  if (state === "away") return "Its screen joined, but is not connected now";
  return "No screen has joined yet";
}

export type Part = "plug" | "open" | "code" | "ring" | "tv" | "test";

export function partsFor(kit: Kit): Part[] {
  if (kit === "tablet") return ["plug", "open", "code", "ring", "test"];
  return ["plug", "open", "code", "ring", "tv", "test"];
}

export type Step =
  | { id: "count" | "kit" | "network" | "finish"; ring?: undefined; part?: undefined }
  | { id: string; ring: number; part: Part };

export function buildSteps(ringCount: number, answers: KitAnswers): Step[] {
  const steps: Step[] = [{ id: "count" }, { id: "kit" }, { id: "network" }];
  for (let ring = 1; ring <= ringCount; ring++) {
    for (const part of partsFor(kitFor(answers, ring))) steps.push({ id: `ring-${ring}-${part}`, ring, part });
  }
  steps.push({ id: "finish" });
  return steps;
}

// Where to open on coming back: the first ring that is not ready, or the
// list at the end when all are. The questions first when nothing was ever
// answered here and no ring has a screen.
export function startStepId(data: RingsNow, answered: boolean): string {
  const states = data.rings.map((ring) => ({ number: ring.number, state: ringState(data, ring.number) }));
  if (!answered && states.every((ring) => ring.state === "none")) return "count";
  const first = states.find((ring) => ring.state !== "joined");
  return first ? `ring-${first.number}-plug` : "finish";
}

// The address another device should open. The server's number when it is
// known; else this page's own address; and never "localhost", which on
// another device means that device.
export function screenAddress(origin: string, plain: string | null): { base: string; numbered: boolean } {
  if (plain) return { base: plain, numbered: true };
  const local = !origin || /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|$)/.test(origin);
  return { base: local ? "http://openring.local:3400" : origin, numbered: false };
}

export interface PartWords {
  title: string;
  // One action a line, in order.
  lines: string[];
  // What should be there when the lines are done.
  see: string;
  // The likely causes when it is not, each with what to do.
  trouble: string[];
}

// "practice" is false once the divisions have started: a tap on a real
// match is recorded, so there is nothing safe to tap.
export function partWords(kit: Kit, part: Part, ring: number, address: string, practice = true): PartWords {
  if (part === "plug") {
    if (kit === "station") {
      return {
        title: "Plug it together",
        lines: [
          "Check the station's SD card (its memory card) has been written, with the scoring Wi-Fi's name and password. The guide above says how.",
          "If the touchscreen is not yet joined to the Pi, join them with the flat ribbon cable, as the screen's own instructions show.",
          "Put the SD card into the Pi.",
          "Plug the TV's cable into the Pi's HDMI (TV) socket nearest the power socket.",
          `Put the station on the table at ring ${ring}.`,
          "Do not plug in the power yet.",
        ],
        see: "Everything joined, and the TV switched on and set to that HDMI input.",
        trouble: [
          "The ribbon cable does not fit: on a Pi 5 it goes in the socket marked CAM/DISP 1, on a Pi 4 in the one marked DISPLAY.",
          "The card is not written yet: do that first, on a computer with internet.",
        ],
      };
    }
    if (kit === "laptop") {
      return {
        title: "Plug it together",
        lines: [
          `Put the laptop on the table at ring ${ring} and plug in its power.`,
          "Join the laptop to the scoring Wi-Fi.",
          "Plug the TV into the laptop's HDMI (TV) socket and switch the TV on.",
          "In the laptop's display settings, choose Extend, not Duplicate.",
        ],
        see: "The TV shows an empty desktop of its own, not a copy of the laptop.",
        trouble: [
          "The TV shows nothing: pick the right input with the TV's remote.",
          "The TV copies the laptop: change the display setting to Extend.",
        ],
      };
    }
    return {
      title: "Get the tablet ready",
      lines: ["Plug the tablet or phone into its charger.", "Join it to the scoring Wi-Fi.", `Put it on the table at ring ${ring}.`],
      see: "The Wi-Fi symbol on the tablet. It may warn there is no internet: stay connected.",
      trouble: [
        "It leaves the Wi-Fi again: choose to stay connected when it asks, or turn off mobile data.",
        "The Wi-Fi is not listed: check you are near the router and that it is switched on.",
      ],
    };
  }
  if (part === "open") {
    if (kit === "station") {
      return {
        title: "Switch it on",
        lines: ["Plug the power into the Pi. It starts by itself.", "Wait a few minutes. The first start may restart once."],
        see: "The touchscreen says Enter the event code. The TV says Waiting for this station to choose its ring.",
        trouble: [
          `It says Looking for the OpenRing server: check the server is on. After 20 seconds a box appears: type the server's number there (${address}).`,
          "It is on the wrong Wi-Fi: tap Station settings, then Wi-Fi.",
          "The touchscreen stays black: check the ribbon cable and the screen's power lead.",
        ],
      };
    }
    return {
      title: "Open the address",
      lines: [
        "Open Chrome, Firefox or Safari. Not a private window: it would lose scores if the Wi-Fi dropped.",
        kit === "tablet" ? "Scan the square code with the camera, or type the address." : "Type the address into the bar at the top, then press Enter.",
      ],
      see: "A page that says Enter the event code.",
      trouble: [
        "The page does not open: check this device is on the same Wi-Fi as the server.",
        "An address ending in .local does not open on some computers and phones: use the number shown on the server's own screen.",
        "A warning that the connection is not private: the address must start with http://, not https://.",
      ],
    };
  }
  if (part === "code") {
    return {
      title: "Enter the event code",
      lines: ["Type or tap the code above into the screen at the table.", "Tap Continue."],
      see: "Buttons for each ring, under Which ring is this screen at?",
      trouble: [
        "It says the code is wrong: copy it again from here. It changes when a new event is set up.",
        "There are no keys on the touchscreen: tap Show the keypad.",
      ],
    };
  }
  if (part === "ring") {
    return {
      title: "Choose the ring",
      lines: [`Tap Ring ${ring}.`],
      see: `The scorekeeper page for ring ${ring}, and here a green "Ring ${ring} has joined".`,
      trouble: [
        `There is no Ring ${ring} button: go back to How many rings here and change the number.`,
        "It chose the wrong ring: tap Change ring at the top of the screen.",
        "It does not turn green: check the screen's Wi-Fi. This page looks again every few seconds.",
      ],
    };
  }
  if (part === "tv") {
    if (kit === "station") {
      return {
        title: "Check the TV",
        lines: ["Turn the TV to face the fighters and the crowd.", "Do nothing else: the station puts the scoreboard on the TV by itself."],
        see: `The TV shows Ring ${ring} in large letters.`,
        trouble: [
          "Nothing on the TV: use the Pi's HDMI socket nearest the power socket, pick that input on the TV, and wait a few seconds.",
          "It still says Waiting for this station to choose its ring: tap the ring on the touchscreen.",
        ],
      };
    }
    return {
      title: "Put the scoreboard on the TV",
      lines: [
        "On the scorekeeper page, press Open the scoreboard (the screen symbol at the top). A new window opens.",
        "Drag that window across onto the TV.",
        "Press Full screen on it.",
      ],
      see: `The TV shows the scoreboard for ring ${ring}, filling the screen.`,
      trouble: [
        "The window cannot be dragged to the TV: set the laptop's display to Extend, not Duplicate.",
        "No new window: the browser blocked it. Allow pop-ups for this page and press the button again.",
      ],
    };
  }
  const tv = kit !== "tablet";
  if (!practice) {
    return {
      title: "Check it",
      lines: [
        `Check the top of the scorekeeper page says Ring ${ring} and Connected.`,
        ...(tv ? [`Check the TV shows ring ${ring}.`] : []),
        "Do not tap scores on a real match just to test: they are recorded.",
      ],
      see: tv ? `Both screens say ring ${ring}.` : `The screen says ring ${ring}.`,
      trouble: ["The wrong ring shows: tap Change ring.", "The screen says Offline: check the Wi-Fi and that the server is on."],
    };
  }
  return {
    title: "Test it",
    lines: [
      "On the scorekeeper page, tap Start clock.",
      "Tap the red fighter's button (Red scored). If it asks what was hit, tap any answer. Then tap Confirm.",
      tv ? "Look at the TV: the red score has gone up." : "The red score has gone up.",
      "Tap Undo, then Undo it. The score goes back.",
      "For a full rehearsal, carry on to the end of the match and tap Confirm result. Today then counts this ring as rehearsed.",
    ],
    see: tv ? "The TV follows every tap within a second or two." : "The score goes up and back down.",
    trouble: [
      tv ? "The TV does not change: check it shows this ring's number." : "Nothing happens: look at the top of the page for Offline.",
      "The screen says Offline: check the Wi-Fi and that the server is on. Entries are kept and sent later.",
      "It asks for a gear check first: do what it says. The fighters are made up.",
    ],
  };
}

// The whole of one ring's steps, for its printed card. The code is on the
// card only when asked for.
export function cardLines(kit: Kit, ring: number, address: string, code: string | null): string[] {
  const line: Record<Part, string[]> = {
    plug:
      kit === "station"
        ? ["Put the written SD card in the Pi.", "Plug the TV into the Pi's HDMI socket nearest the power socket.", "Plug in the power and wait a few minutes."]
        : kit === "laptop"
          ? ["Plug in the laptop and join the scoring Wi-Fi.", "Plug in the TV and set the display to Extend, not Duplicate."]
          : ["Plug the tablet into its charger and join the scoring Wi-Fi."],
    open: kit === "station" ? [] : [`Open ${address}/start`],
    code: [code ? `Type the event code ${code}, then tap Continue.` : "Type the event code (ask the organiser), then tap Continue."],
    ring: [`Tap Ring ${ring}.`],
    // A station's TV needs nothing done: the test line below says to check it.
    tv: kit === "station" ? [] : ["Press Open the scoreboard, drag the new window onto the TV and press Full screen."],
    test: [
      kit === "tablet" ? `Check the top of the page says Ring ${ring} and Connected.` : `Check the TV shows Ring ${ring}.`,
      `With no match put on the ring yet, the page says "${NO_MORE_MATCHES}". That is right.`,
    ],
  };
  return partsFor(kit).flatMap((part) => line[part]);
}

export function cardTrouble(kit: Kit): string[] {
  const common = ["Offline or Reconnecting: check the Wi-Fi and that the server is on. Keep scoring: entries are sent later."];
  if (kit === "station") {
    return [
      "Looking for the OpenRing server: check the server is on. After 20 seconds, type the server's number in the box.",
      "Wrong Wi-Fi: tap Station settings, then Wi-Fi.",
      "Nothing on the TV: use the socket nearest the power, and pick that input on the TV.",
      "Stuck: unplug its power and plug it back in. Nothing entered is lost.",
      ...common,
    ];
  }
  return ["The page does not open: join the same Wi-Fi as the server, and use the number from the server's own screen.", "Wrong ring: tap Change ring.", ...common];
}
