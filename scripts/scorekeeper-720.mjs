// Checks the scorekeeper page on the ring station touchscreens:
//
//   1280 by 720   the Raspberry Pi Touch Display 2 (7 inch) turned to
//                 landscape, about 210 pixels per inch
//   1280 by 800   the Waveshare 10.1-DSI-TOUCH-A (10.1 inch), about 150
//   800 by 480    a cheap 7 inch DSI screen, about 133 pixels per inch
//   1024 by 600   the other common cheap 7 inch size, about 170
//   480 by 800    the 800 by 480 screen turned to portrait
//
// The fighters on rings 1 to 3 are given long names and clubs first, as
// real events have, so a line that only fits a short name is caught.
//
// For each screen and each state (a match offered, a hit entered and taken
// back before the clock started, a match under way with a hit with an
// afterblow and a penalty entered, every step of entering something: which
// call, check then confirm, a penalty with its ladder, the clock adjust
// panel while the clock runs and once stopped, a medical hold with how long
// it has lasted, finishing early, undo, the last entry's "This match and
// what's next", then time up with Confirm result, the result to confirm
// and the next match after a double tap on Confirm result, with the
// result said to be saved, a final call, the gear check round open under
// an offered match, and the Change ring page; and, drawn from a changed
// copy of the server's answer, level at time in a match that needs a
// winner, sudden death, sudden death won, and sudden death run out with
// the referee to decide) it checks that:
//   - the page does not scroll, up and down or sideways: everything that
//     matters is on the first screen (the gear check list may scroll inside
//     itself, and must start on the first screen);
//   - a step that takes over the screen fills it, keeps the two scores and
//     the clock in view, and has every one of its buttons on the screen;
//   - every button in view is at least 48 pixels tall and lies wholly on
//     the screen, not cut off by the box it scrolls in;
//   - at most one primary (yellow) button is in view;
//   - the corner scoring buttons are at least 15 by 25 mm on the glass, and
//     Start or Stop clock, Confirm, Cancel and the other scoring buttons at
//     least 9.5 mm tall (10 mm wanted, half a millimetre for rounding);
//   - the penalties badge stays on one line, and the last entry is not
//     squeezed into a narrow column;
//   - with a match offered, under way, at time up and after a result, the
//     last line of each corner card names who fights in that corner next,
//     as the desk has it, whole (not cut short, inside the card, on the
//     screen and not covered), or with nobody on deck says why;
//   - the last entry opens "This match and what's next": every entry of the
//     match, newest first, then the full On deck and After that lines.
// With the match under way on the first screen it also opens ring 1's
// scoreboard at 1920 by 1080 and 1280 by 720: who is on deck under each
// corner, as the desk has it, whole. And last, the scoreboard in every
// state a result or a match can be in (under way, sudden death, a result
// to confirm, a medical hold, nobody on deck, the winner in either corner,
// a draw, a forfeit, getting ready with a final call, and no match on with
// the last result), drawn by the real page from a changed copy of the
// server's answer with very long names and clubs: nothing may scroll, be
// off the screen or be cut off by its box (a score is measured by its
// digits), and no name may be shortened; only clubs and the top band's
// division may end in an ellipsis.
// It also opens, as a ring station's own browser would (a pretend station
// asks the server for its settings from a made-up address, and the pages
// are asked for from that address), the event code page with its keypad
// open by itself, before and after a wrong code, the Change ring page and
// the scorekeeper page with no match on, each with its Station settings
// button, and checks that nothing scrolls and
// every button is on the screen and at least 48px tall: a station has no
// keyboard or mouse, so it cannot scroll.
// Then, with rest between fights switched on, a fighter resting on a fifth
// ring: "Nothing on this ring can start yet" with Start anyway beside them,
// the warning above an offered match with Start anyway in it, and Start
// anyway's step taking over the screen from each (it must say who rests,
// until when on the 12-hour clock, and how long of the event's 5 minutes).
// Confirmed once, the resting match must become the ring's next one and
// the desk's Recent activity must say so.
// It prints PASS or FAIL for each check and exits non-zero on any failure.
// With --pictures it also saves screenshots of the main states (see
// PICTURED) on every screen but the 1280 by 800 one (npm run screenshots
// covers that) to docs/screenshots/. With --pictures=<folder> it saves
// every state on every screen to that folder instead, to look through.
//
// Run it only against a freshly started copy with an EMPTY data folder: it
// sets up the made-up tournament, adds two matches to ring 1, and adds two
// more rings, four people and three matches on ring 5. Never point
// it at a real event.
//
//   node scripts/scorekeeper-720.mjs http://localhost:3510 [--pictures]
//
// It needs Playwright's Chromium once: npx playwright install chromium
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const base = (process.argv[2] ?? "http://localhost:3400").replace(/\/$/, "");
const picturesArg = process.argv.find((arg) => arg === "--pictures" || arg.startsWith("--pictures="));
const pictures = Boolean(picturesArg);
const origin = new URL(base).origin;
const CODE = "SHORT720";
const everyPicture = Boolean(picturesArg?.includes("="));
const OUT = path.resolve(everyPicture ? picturesArg.slice(picturesArg.indexOf("=") + 1) : "docs/screenshots");
const PICTURED = new Set(["ready", "live", "which-call", "confirm", "time-up", "final-call", "gear-round"]);
const pictureOf = (screen, state) => pictures && (everyPicture || (screen.tag !== "1280" && PICTURED.has(state)));
if (pictures) fs.mkdirSync(OUT, { recursive: true });

// The screens, with their size in inches across, for millimetres per CSS
// pixel (the page is shown at a device scale factor of 1 on all of them).
const SCREENS = [
  { tag: "800x480", width: 800, height: 480, inches: 7, name: "cheap 7 inch DSI screen" },
  { tag: "1024x600", width: 1024, height: 600, inches: 7, name: "cheap 7 inch screen, 1024 by 600" },
  { tag: "480x800", width: 480, height: 800, inches: 7, name: "cheap 7 inch DSI screen turned to portrait" },
  { tag: "720", width: 1280, height: 720, inches: 7, name: "Touch Display 2, 7 inch" },
  { tag: "1280", width: 1280, height: 800, inches: 10.1, name: "Waveshare, 10.1 inch" },
];
const mmPerPx = (screen) => 25.4 / (Math.hypot(screen.width, screen.height) / screen.inches);
const sizeName = (screen) => `${screen.width}x${screen.height}`;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let failures = 0;
const pass = (text) => console.log(`PASS: ${text}`);
const fail = (text) => {
  failures += 1;
  console.log(`FAIL: ${text}`);
};

function jar() {
  const cookies = new Map();
  const call = async (pathname, body) => {
    const response = await fetch(base + pathname, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        Origin: origin,
        ...(cookies.size ? { Cookie: [...cookies].map(([name, value]) => `${name}=${value}`).join("; ") } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      redirect: "manual",
    });
    for (const line of response.headers.getSetCookie?.() ?? []) {
      const [pair] = line.split(";");
      const at = pair.indexOf("=");
      cookies.set(pair.slice(0, at), pair.slice(at + 1));
    }
    const text = await response.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = { text: text.slice(0, 120) };
    }
    if (response.status >= 400) console.log(`WARN  ${pathname}: ${response.status} ${json?.error ?? json?.text ?? ""}`);
    return { status: response.status, json, location: response.headers.get("location") };
  };
  call.cookies = () => [...cookies].map(([name, value]) => ({ name, value, url: base }));
  return call;
}

const org = jar();
const first = await org("/");
if (!(first.status === 307 && (first.location ?? "").endsWith("/setup"))) {
  console.log(`${base} is already set up (or not answering). Start it with an empty data folder and run this again.`);
  process.exit(1);
}
await org("/api/setup", { eventName: "Short screen check", organiserName: "desk", password: "short-screen-check-only", eventCode: CODE, loadDemo: true });
// Ring 1 plays one match on each screen: the made-up tournament has four
// there, so two more are added by hand. Rest between fights is switched
// off, or those fighters' later matches (and ring 3's) would wait.
await org("/api/desk", { action: "updateSettings", restSeconds: 0 });
await org("/api/desk", { action: "addMatch", ringNumber: 1, eventId: "demo-division", redFighterId: "demo-fighter-1", blueFighterId: "demo-fighter-5" });
await org("/api/desk", { action: "addMatch", ringNumber: 1, eventId: "demo-division", redFighterId: "demo-fighter-3", blueFighterId: "demo-fighter-7" });

// Long names and clubs for everyone on rings 1 to 3, as real events have.
const LONG_PEOPLE = [
  ["demo-fighter-1", "Annaliese Vandermeulen-Okafor", "Northern Federation of Historical Fencing", ["demo-division"]],
  ["demo-fighter-2", "Marit Solberg-Haugland", "Harbour Lane Historical Fencing Society", ["demo-division", "demo-division-2"]],
  ["demo-fighter-3", "Bartholomew Achterberg-Lindqvist", "Royal Borough Longsword and Messer Academy", ["demo-division"]],
  ["demo-fighter-4", "Ines Carvalho-Montgomery", "Greywater Fencing Society of the North Coast", ["demo-division", "demo-division-2"]],
  ["demo-fighter-5", "Seraphina Okonkwo-Lindgren", "Saltmarsh Company of the Sword and Buckler", ["demo-division"]],
  ["demo-fighter-6", "Kaveh Darzi-Featherstone", "Harbour Lane Historical Fencing Society", ["demo-division"]],
  ["demo-fighter-7", "Cornelius Wetherby-Ashdown", "Old Quarry Historical Martial Arts Guild", ["demo-division", "demo-division-2"]],
  ["demo-fighter-8", "Oscar Whitlow-Abernathy", "Greywater Fencing Society of the North Coast", ["demo-division"]],
];
for (const [fighterId, name, club, divisionIds] of LONG_PEOPLE) await org("/api/desk", { action: "updateFighter", fighterId, name, club, divisionIds });

const devices = new Map();
async function ringDevice(number) {
  if (!devices.has(number)) {
    const device = jar();
    await device("/api/device/register", { code: CODE });
    await device("/api/device/claim", { role: "ring", ringNumber: number });
    devices.set(number, device);
  }
  return devices.get(number);
}
// The match a ring is on now, from the desk's list.
async function currentOn(ringNumber) {
  const ring = (await org("/api/desk")).json.rings.find((item) => item.number === ringNumber);
  return (ring?.matches.find((match) => match.status === "on now") ?? ring?.matches.find((match) => match.status === "next"))?.id;
}
let entryNumber = 0;
const entry = (matchId, kind, extra = {}, ago = 0) => ({ id: `short-${String(++entryNumber).padStart(5, "0")}`, matchId, kind, clockMs: 0, createdAt: Date.now() - ago, ...extra });
async function send(ringNumber, entries) {
  const device = await ringDevice(ringNumber);
  const r = await device(`/api/rings/${ringNumber}/exchanges`, { sentAt: Date.now(), entries });
  for (const result of r.json?.results ?? []) if (result.status === "rejected") console.log(`WARN  ring ${ringNumber}: ${result.reason}`);
  return r;
}

// What is on the page: whether it scrolls, and where the buttons that
// matter are.
function measure() {
  const box = (element) => {
    if (!element) return null;
    const r = element.getBoundingClientRect();
    return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height };
  };
  const takeover = document.querySelector("[data-takeover]");
  // With a step taking over the screen, only what is in it counts: the page
  // under it cannot be touched.
  const scope = takeover ?? document;
  const shown = (element) => element.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
  const buttons = [...scope.querySelectorAll("button")].filter(shown);
  const named = (pattern) => buttons.filter((button) => pattern.test(button.textContent.trim()));
  // Everything that can be touched, except what is inside a list that
  // scrolls by itself (the gear check list).
  const touchable = [...scope.querySelectorAll("button, a[href], input, textarea, select, summary")]
    .filter(shown)
    .filter((element) => !element.closest("[data-scrolls-inside]"))
    .map((element) => {
      // Cut off by a box it scrolls in (a step's choices): counted as off
      // the screen, as it cannot be seen whole without scrolling.
      let clipped = false;
      const r = element.getBoundingClientRect();
      for (let a = element.parentElement; a && a !== document.body; a = a.parentElement) {
        const style = getComputedStyle(a);
        if (style.overflowY === "visible" && style.overflowX === "visible") continue;
        const ar = a.getBoundingClientRect();
        if (r.top < ar.top - 0.5 || r.bottom > ar.bottom + 0.5 || r.left < ar.left - 0.5 || r.right > ar.right + 0.5) clipped = true;
        break;
      }
      return { text: (element.textContent.trim() || element.getAttribute("aria-label") || element.id || element.tagName).slice(0, 40), clipped, ...box(element) };
    });
  const primaries = [...scope.querySelectorAll(".btn-primary")].filter(shown).filter((element) => !element.disabled).map((element) => element.textContent.trim().slice(0, 30));
  const pill = document.querySelector("[data-penalties]");
  const pillLine = pill ? parseFloat(getComputedStyle(pill).lineHeight) || 24 : 0;
  const title = document.querySelector("[data-ring-title]");
  return {
    viewport: window.innerHeight,
    viewportWidth: window.innerWidth,
    scrollHeight: document.documentElement.scrollHeight,
    scrollWidth: document.documentElement.scrollWidth,
    takeover: box(takeover),
    strip: box(document.querySelector("[data-score-strip]")),
    stripScores: [...document.querySelectorAll("[data-score-strip] [data-strip-score]")].map(box),
    corners: [...document.querySelectorAll("[data-scoring] button")].map(box),
    clock: box(named(/^(Start|Stop) clock$/)[0]),
    confirm: box(named(/^(Confirm|Confirm result|Confirm the forfeit|Undo it|Set the clock.*|Start anyway|Stop it and adjust)$/)[0]),
    referee: [...document.querySelectorAll("[data-referee-choice] button")].map(box),
    cancel: box(takeover?.querySelector("[data-step-cancel]")),
    others: ["Double", "No exchange", "Ring-out", "Undo"].map((label) => box(named(new RegExp(`^${label}$`))[0])).filter(Boolean),
    cards: [...document.querySelectorAll("[data-corner]")].map(box),
    forfeit: box(named(/^Give the match as a forfeit$/)[0]),
    gearList: box(document.querySelector("[data-gear-round-list]")),
    touchable,
    primaries,
    pill: pill ? { height: pill.getBoundingClientRect().height, line: pillLine, text: pill.title || pill.textContent.trim() } : null,
    lastEntry: box(document.querySelector("[data-last-entry]")),
    title: title ? { clipped: title.scrollWidth > title.clientWidth + 1, text: title.textContent.trim(), shown: shown(title) } : null,
    // A club that is shown at all shows a useful part of itself: at least
    // 80px of it, not a letter or two (it drops out when there is no room).
    clubStubs: [...document.querySelectorAll("[data-corner] [data-club]")]
      .map((el) => {
        const wrap = el.getBoundingClientRect();
        const club = el.lastElementChild?.getBoundingClientRect();
        return club && club.top < wrap.bottom - 1 && club.width < 80 ? el.textContent.trim() : null;
      })
      .filter(Boolean),
    nextUp: (() => {
      // Who is next in each corner, the last line of each corner card: each
      // name must be whole, on the screen, inside its card and not covered
      // (looked at the two ends and the middle of each line it takes).
      const lines = [...document.querySelectorAll("[data-corner] [data-next-side]")];
      if (lines.length === 0 || takeover) return null;
      const onTop = (el, x, y) => {
        const hit = document.elementFromPoint(x, y);
        return Boolean(hit && (hit === el || el.contains(hit)));
      };
      const names = [...document.querySelectorAll("[data-corner] [data-next-name]")].map((el) => {
        const r = box(el);
        const card = box(el.closest("[data-corner]"));
        const lines = [...el.getClientRects()].filter((line) => line.width > 1);
        return {
          text: el.textContent.trim(),
          ...r,
          inLine: r.left >= card.left - 0.5 && r.right <= card.right + 0.5 && r.top >= card.top - 0.5 && r.bottom <= card.bottom + 0.5,
          onTop: lines.every((line) => {
            const y = (line.top + line.bottom) / 2;
            return onTop(el, line.left + 2, y) && onTop(el, (line.left + line.right) / 2, y) && onTop(el, line.right - 2, y);
          }),
        };
      });
      const reasons = [...document.querySelectorAll("[data-corner] [data-next-reason]")];
      const area = lines.map(box).reduce((a, b) => ({ top: Math.min(a.top, b.top), bottom: Math.max(a.bottom, b.bottom), left: Math.min(a.left, b.left), right: Math.max(a.right, b.right) }));
      return {
        kind: names.length ? "pair" : "none",
        ...area,
        names,
        clipped: reasons.some((el) => el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1),
        text: reasons.map((el) => el.textContent.trim()).join(" | "),
      };
    })(),
  };
}

async function check(page, screen, state, needs, expected = {}) {
  await sleep(700);
  const m = await page.evaluate(measure);
  const mm = mmPerPx(screen);
  const label = `${sizeName(screen)} ${state}`;
  const inView = (item) => item && item.top >= -0.5 && item.bottom <= m.viewport + 0.5 && item.left >= -0.5 && item.right <= m.viewportWidth + 0.5;
  const tall = (item, least) => item && item.height * mm >= least;
  const mmText = (item) => (item ? `${(item.height * mm).toFixed(1)} mm tall` : "missing");

  if (m.scrollHeight <= m.viewport + 1 && m.scrollWidth <= m.viewportWidth + 1) pass(`${label}: the page fits, no scrolling (${m.scrollHeight}px)`);
  else fail(`${label}: the page is ${m.scrollWidth} by ${m.scrollHeight}px on a ${m.viewportWidth} by ${m.viewport}px screen`);

  if (needs.includes("takeover")) {
    const fills = m.takeover && m.takeover.top <= 0.5 && m.takeover.left <= 0.5 && m.takeover.bottom >= m.viewport - 0.5 && m.takeover.right >= m.viewportWidth - 0.5;
    if (fills) pass(`${label}: the step takes over the whole screen`);
    else fail(`${label}: the step does not take over the screen`);
    if (inView(m.strip) && m.stripScores.length === 2 && m.stripScores.every(inView)) pass(`${label}: the scores and the clock stay in view, in a strip ${Math.round(m.strip.height)}px tall`);
    else fail(`${label}: the strip with the scores and the clock is missing or out of view`);
    if (inView(m.cancel) && tall(m.cancel, 9.5)) pass(`${label}: the way back is ${mmText(m.cancel)}`);
    else fail(`${label}: the way back is ${mmText(m.cancel)}${inView(m.cancel) ? "" : ", out of view"}`);
  } else if (m.cards.length === 2 && m.cards.every(inView)) pass(`${label}: both fighters and their scores are in view`);
  else fail(`${label}: a fighter card is out of view`);

  const off = m.touchable.filter((item) => !inView(item) || item.clipped);
  const small = m.touchable.filter((item) => inView(item) && item.height < 47.5);
  if (off.length === 0) pass(`${label}: all ${m.touchable.length} buttons and fields are wholly on the screen`);
  else fail(`${label}: off the screen: ${off.map((item) => `"${item.text}"`).join(", ")}`);
  if (small.length === 0) pass(`${label}: every button is at least 48px tall`);
  else fail(`${label}: under 48px tall: ${small.map((item) => `"${item.text}" ${Math.round(item.height)}px`).join(", ")}`);
  if (m.primaries.length <= 1) pass(`${label}: at most one primary button in view${m.primaries.length ? ` ("${m.primaries[0]}")` : ""}`);
  else fail(`${label}: ${m.primaries.length} primary buttons in view: ${m.primaries.map((text) => `"${text}"`).join(", ")}`);

  if (needs.includes("corners")) {
    const ok = m.corners.length === 2 && m.corners.every((c) => inView(c) && c.height * mm >= 15 && c.width * mm >= 25);
    const sizes = m.corners.map((c) => `${(c.width * mm).toFixed(0)} by ${(c.height * mm).toFixed(1)} mm`).join(", ");
    if (ok) pass(`${label}: the corner scoring buttons are ${sizes}`);
    else fail(`${label}: the corner scoring buttons are ${sizes || "missing"} (want 25 by 15 mm, in view)`);
    const short = m.others.filter((o) => o.height * mm < 9.5 || !inView(o));
    if (m.others.length === 4 && short.length === 0) pass(`${label}: Double, No exchange, Ring-out and Undo are ${(Math.min(...m.others.map((o) => o.height)) * mm).toFixed(1)} mm tall or more`);
    else fail(`${label}: the other scoring buttons are too small or out of view`);
    const corner = Math.min(...m.corners.map((c) => c.height));
    if (m.others.every((o) => o.height < corner)) pass(`${label}: the corner buttons are the biggest targets`);
    else fail(`${label}: a scoring button is taller than the corner buttons`);
  }
  if (needs.includes("referee")) {
    const ok = m.referee.length === 2 && m.referee.every((c) => inView(c) && c.height * mm >= 15 && c.width * mm >= 25);
    const sizes = m.referee.map((c) => `${(c.width * mm).toFixed(0)} by ${(c.height * mm).toFixed(1)} mm`).join(", ");
    if (ok) pass(`${label}: the referee's two choices take the corners' place, ${sizes}`);
    else fail(`${label}: the referee's choices are ${sizes || "missing"} (want two, 25 by 15 mm, in view)`);
  }
  if (needs.includes("clock")) {
    if (inView(m.clock) && tall(m.clock, 9.5)) pass(`${label}: the clock button is ${mmText(m.clock)}`);
    else fail(`${label}: the clock button is ${mmText(m.clock)}${inView(m.clock) ? "" : ", out of view"}`);
  }
  if (needs.includes("confirm")) {
    if (inView(m.confirm) && tall(m.confirm, 9.5)) pass(`${label}: the confirming button is ${mmText(m.confirm)}`);
    else fail(`${label}: the confirming button is ${mmText(m.confirm)}${inView(m.confirm) ? "" : ", out of view"}`);
  }
  if (needs.includes("forfeit")) {
    if (inView(m.forfeit)) pass(`${label}: the final call and its forfeit button are in view`);
    else fail(`${label}: the forfeit button is out of view`);
  }
  if (needs.includes("gear")) {
    if (m.gearList && m.gearList.top < m.viewport - 60) pass(`${label}: the gear check list starts on the first screen, at ${Math.round(m.gearList.top)}px`);
    else fail(`${label}: the gear check list starts below the first screen`);
    if (m.gearList && m.gearList.height > 60) pass(`${label}: the gear check list is ${Math.round(m.gearList.height)}px tall and scrolls inside`);
    else fail(`${label}: the gear check list is missing or squashed`);
  }
  if (needs.includes("pill")) {
    if (m.pill && m.pill.height <= m.pill.line * 1.5 + 8) pass(`${label}: the penalties badge is on one line ("${m.pill.text}")`);
    else fail(`${label}: the penalties badge ${m.pill ? `wraps (${Math.round(m.pill.height)}px tall)` : "is missing"}`);
  }
  if (needs.includes("last")) {
    if (m.lastEntry && m.lastEntry.width >= 200) pass(`${label}: the last entry and on deck lines are ${Math.round(m.lastEntry.width)}px wide`);
    else fail(`${label}: the last entry and on deck lines are ${m.lastEntry ? `squeezed to ${Math.round(m.lastEntry.width)}px` : "missing"}`);
  }
  if (needs.includes("next")) {
    const want = expected.next;
    const n = m.nextUp;
    if (!n) fail(`${label}: nothing about who is next under the corner cards`);
    else if (want) {
      const whole = n.kind === "pair" && n.names.length === 2 && n.names.every((name, index) => name.text === want[index] && inView(name) && name.inLine && name.onTop);
      if (whole) pass(`${label}: next in each corner, whole and in view: "${n.names[0].text}" and "${n.names[1].text}"`);
      else fail(`${label}: next in each corner should be "${want.join('" and "')}", got ${n.kind === "pair" ? n.names.map((name) => `"${name.text}"${inView(name) ? "" : " out of view"}${name.inLine ? "" : " spilling out of its line"}${name.onTop ? "" : " covered"}`).join(", ") : `"${n.text}"`}`);
    } else if (n.kind === "none" && inView(n) && !n.clipped && n.text.length > 0) pass(`${label}: nobody on deck, and the line says why: "${n.text}"`);
    else fail(`${label}: the line about who is next is ${n.kind === "pair" ? "naming a pair when none was expected" : "cut off or out of view"}`);
  }
  if (needs.includes("next")) {
    if (m.clubStubs.length === 0) pass(`${label}: every club in the cards is shown usefully or left out`);
    else fail(`${label}: clubs shown as a stub: ${m.clubStubs.map((text) => `"${text}"`).join(", ")}`);
  }
  if (needs.includes("header")) {
    if (!m.title || !m.title.shown || !m.title.clipped) pass(`${label}: the header is not cut short${m.title?.shown ? ` ("${m.title.text}")` : ""}`);
    else fail(`${label}: the header's "${m.title.text}" is cut short`);
  }
  if (pictureOf(screen, state)) {
    await page.screenshot({ path: path.join(OUT, `scorekeeper-${state}-${screen.tag}.png`), animations: "disabled", caret: "hide" });
  }
}

const browser = await chromium.launch();
async function open(screen, ringNumber, pathname = `/ring/${ringNumber}/score`) {
  const context = await browser.newContext({ viewport: { width: screen.width, height: screen.height }, deviceScaleFactor: 1, colorScheme: "dark", reducedMotion: "reduce", hasTouch: true });
  await context.addCookies((await ringDevice(ringNumber)).cookies());
  const page = await context.newPage();
  await page.goto(`${base}${pathname}`, { waitUntil: "domcontentloaded" });
  return page;
}
async function openScorekeeper(screen, ringNumber) {
  const page = await open(screen, ringNumber);
  await page.locator("[data-corner]").first().waitFor({ timeout: 30000 });
  return page;
}
const tap = (page, name) => page.getByRole("button", { name }).first().click();

// The scorekeeper page for a ring, with the current match's entries (and
// its rule set's sudden death doubles limit) changed in every answer from
// the server, to draw an end of a match that needs a winner. Nothing is
// sent back.
function endOfMatch(state) {
  let n = 0;
  const e = (kind, clockMs, extra = {}) => ({ id: `drawn-${++n}`, kind, clockMs, at: Date.now() - 60_000 + n * 100, ...extra });
  const level = [e("clock_start", 0), e("hit", 3000, { side: "red", categoryId: "high" }), e("hit", 6000, { side: "blue", categoryId: "high" }), e("clock_stop", 120000)];
  const begun = [...level, e("sudden_death_start", 120000), e("clock_start", 120000)];
  if (state === "level-at-time") return { entries: level };
  if (state === "sudden-death") return { entries: [...begun, e("double", 125000), e("clock_stop", 126000)] };
  if (state === "sudden-death-won") return { entries: [...begun, e("hit", 125000, { side: "blue", categoryId: "low" }), e("clock_stop", 126000)] };
  return { entries: [...begun, e("double", 125000), e("clock_stop", 126000)], doublesLimit: 1 };
}
async function openChanged(screen, ringNumber, state) {
  const context = await browser.newContext({ viewport: { width: screen.width, height: screen.height }, deviceScaleFactor: 1, colorScheme: "dark", reducedMotion: "reduce", hasTouch: true });
  await context.addCookies((await ringDevice(ringNumber)).cookies());
  const page = await context.newPage();
  const { entries, doublesLimit } = endOfMatch(state);
  await page.route(`**/api/rings/${ringNumber}/score`, async (route) => {
    try {
      const snapshot = await (await route.fetch()).json();
      const match = snapshot.matches[0];
      if (match) {
        Object.assign(match, { entries, needsWinner: true });
        if (doublesLimit) snapshot.ruleSets[match.ruleSetId].suddenDeath.doublesLimit = doublesLimit;
      }
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(snapshot) });
    } catch {
      // The page has gone.
    }
  });
  await page.route(`**/api/rings/${ringNumber}/exchanges`, (route) => route.abort());
  await page.goto(`${base}/ring/${ringNumber}/score`, { waitUntil: "domcontentloaded" });
  await page.locator("[data-corner]").first().waitFor({ timeout: 30000 });
  return page;
}

// A pretend ring station at a made-up address: its own program asks the
// server for its settings from there (see src/lib/server/stations.ts), so
// pages asked for from that address are a station's.
const STATION_ADDRESS = "10.77.0.5";
async function beStation() {
  await fetch(`${base}/api/station/poll`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Forwarded-For": STATION_ADDRESS },
    body: JSON.stringify({ id: "5".repeat(32), key: "6".repeat(64), name: "ring9", version: "0.4.0" }),
  });
}
async function openAsStation(screen, pathname, cookies = []) {
  await beStation();
  const context = await browser.newContext({
    viewport: { width: screen.width, height: screen.height },
    deviceScaleFactor: 1,
    colorScheme: "dark",
    reducedMotion: "reduce",
    hasTouch: true,
    extraHTTPHeaders: { "X-Forwarded-For": STATION_ADDRESS },
  });
  if (cookies.length) await context.addCookies(cookies);
  const page = await context.newPage();
  await page.goto(`${base}${pathname}`, { waitUntil: "domcontentloaded" });
  return page;
}
// Nothing scrolls, and every button and box is on the screen and 48px tall.
async function fitsByTouch(page, screen, state) {
  await sleep(600);
  const m = await page.evaluate(() => {
    const shown = (el) => {
      const r = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && style.visibility !== "hidden";
    };
    const touchable = [...(document.querySelector("main") ?? document.body).querySelectorAll("button, a[href], input")].filter(shown).map((el) => {
      const r = el.getBoundingClientRect();
      return { text: (el.textContent || el.id || el.tagName).trim().slice(0, 30), top: r.top, bottom: r.bottom, left: r.left, right: r.right, height: r.height };
    });
    return { h: document.documentElement.scrollHeight, w: document.documentElement.scrollWidth, vh: innerHeight, vw: innerWidth, touchable };
  });
  const label = `${sizeName(screen)} ${state}`;
  if (m.h <= m.vh + 1 && m.w <= m.vw + 1) pass(`${label}: the page fits, no scrolling (${m.h}px)`);
  else fail(`${label}: the page is ${m.w} by ${m.h}px on a ${m.vw} by ${m.vh}px screen`);
  const off = m.touchable.filter((item) => item.top < -0.5 || item.bottom > m.vh + 0.5 || item.left < -0.5 || item.right > m.vw + 0.5);
  const small = m.touchable.filter((item) => item.height < 47.5);
  if (off.length === 0) pass(`${label}: all ${m.touchable.length} buttons and fields are wholly on the screen`);
  else fail(`${label}: off the screen: ${off.map((item) => `"${item.text}"`).join(", ")}`);
  if (small.length === 0) pass(`${label}: every button is at least 48px tall`);
  else fail(`${label}: under 48px tall: ${small.map((item) => `"${item.text}" ${Math.round(item.height)}px`).join(", ")}`);
  if (pictureOf(screen, state)) await page.screenshot({ path: path.join(OUT, `scorekeeper-${state}-${screen.tag}.png`), animations: "disabled", caret: "hide" });
}
const stepButtons = (page) => page.locator("[data-takeover] [data-step-choices] button");

// ---------------------------------------------------------------------------
// The ring scoreboard, on a TV at 1920 by 1080 and 1280 by 720
// ---------------------------------------------------------------------------

const BOARDS = [
  { tag: "1080p", width: 1920, height: 1080 },
  { tag: "720p", width: 1280, height: 720 },
];

// A scoreboard page. With "mutate", every answer from the server is changed
// by it before the page sees it, to draw a state that is hard to reach
// (sudden death, very long names, a result just confirmed) on the real page.
async function openBoard(size, ringNumber, mutate) {
  const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: 1, colorScheme: "dark", reducedMotion: "reduce" });
  const page = await context.newPage();
  if (mutate) {
    await page.route(`**/api/rings/${ringNumber}/board`, async (route) => {
      // A poll still on its way when the page is closed is simply dropped.
      try {
        const response = await route.fetch();
        const board = await response.json();
        await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(mutate(board)) });
      } catch {
        // The page has gone.
      }
    });
  }
  await page.goto(`${base}/ring/${ringNumber}/board`, { waitUntil: "domcontentloaded" });
  await page.locator("[data-board-clock], [data-winner], [data-board-idle], [data-get-ready-info], [data-final-call]").first().waitFor({ timeout: 30000 }).catch(() => undefined);
  return page;
}

// Nothing on the scoreboard may be off the screen or cut off by the box it
// is in (the page never scrolls: it is exactly the screen's size and hides
// the rest, so anything too big would simply vanish). Text is measured by
// its letters, so a score too tall for its panel counts. Only clubs and
// the division in the top band may be shortened with an ellipsis; a name
// never.
function measureBoard() {
  const vw = innerWidth;
  const vh = innerHeight;
  const rectOf = (el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    const text = range.getBoundingClientRect();
    return text.width > 0 && text.height > 0 ? text : el.getBoundingClientRect();
  };
  const cutBy = (el, r) => {
    for (let a = el.parentElement; a && a !== document.documentElement; a = a.parentElement) {
      const style = getComputedStyle(a);
      if (style.overflowX === "visible" && style.overflowY === "visible") continue;
      const ar = a.getBoundingClientRect();
      if (r.top < ar.top - 1 || r.bottom > ar.bottom + 1 || r.left < ar.left - 1 || r.right > ar.right + 1) return a.tagName.toLowerCase() + (a.getAttribute("data-corner") ? ` ${a.getAttribute("data-corner")} panel` : "");
    }
    return null;
  };
  const problems = [];
  // The full screen button hides itself after 4 seconds and is not part of
  // the picture. A club may be shortened or left out (see ClubIfRoom).
  if (!document.getElementById("board-check-hide")) {
    const hide = document.createElement("style");
    hide.id = "board-check-hide";
    hide.textContent = "[data-full-screen], [data-full-screen] * { display: none !important; }";
    document.head.append(hide);
  }
  const leaves = [...document.querySelectorAll("body *")].filter((el) => {
    if (el.closest("[data-full-screen], [data-close-board], .sr-only, [data-club]")) return false;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return false;
    return [...el.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.textContent.trim());
  });
  for (const el of leaves) {
    const shortened = getComputedStyle(el).textOverflow === "ellipsis" && el.scrollWidth > el.clientWidth + 1;
    let r = shortened ? el.getBoundingClientRect() : rectOf(el);
    // A score's digits stand about 0.73 of the type size tall, centred in
    // the line box the measurement gives.
    if (el.matches("[data-score]")) {
      const half = parseFloat(getComputedStyle(el).fontSize) * 0.37;
      const middle = (r.top + r.bottom) / 2;
      r = { top: middle - half, bottom: middle + half, left: r.left, right: r.right };
    }
    const text = el.textContent.trim().slice(0, 50);
    if (r.top < -0.5 || r.bottom > vh + 0.5 || r.left < -0.5 || r.right > vw + 0.5) problems.push(`"${text}" is off the screen`);
    else {
      const by = cutBy(el, r);
      if (by) problems.push(`"${text}" is cut off by its ${by}`);
    }
    const style = getComputedStyle(el);
    const allowed = el.closest("[data-club], header");
    if (!allowed && style.textOverflow === "ellipsis" && el.scrollWidth > el.clientWidth + 1) problems.push(`"${text}" is shortened with an ellipsis`);
    if (!allowed && style.webkitLineClamp !== "none" && el.scrollHeight > el.clientHeight + parseFloat(style.lineHeight) / 2) problems.push(`"${text}" is cut after ${style.webkitLineClamp} lines`);
  }
  for (const el of document.querySelectorAll("[data-club]")) {
    const inner = el.lastElementChild;
    if (!inner || el.children.length < 2) continue;
    const wrap = el.getBoundingClientRect();
    const club = inner.getBoundingClientRect();
    if (club.top < wrap.bottom - 1 && club.width < vw * 0.06) problems.push(`the club "${el.textContent.trim()}" is shown as a stub ${Math.round(club.width)}px wide`);
  }
  const names = [...document.querySelectorAll("[data-on-deck-name]")].map((el) => {
    const r = el.getBoundingClientRect();
    const line = el.closest("[data-on-deck-side]").getBoundingClientRect();
    const onTop = (x, y) => {
      const hit = document.elementFromPoint(x, y);
      return Boolean(hit && (hit === el || el.contains(hit)));
    };
    // A long name may take two lines: each is looked at, at its two ends
    // and its middle.
    const covered = [...el.getClientRects()]
      .filter((part) => part.width > 1)
      .flatMap((part) => [part.left + 2, (part.left + part.right) / 2, part.right - 2].map((x) => [x, (part.top + part.bottom) / 2]))
      .filter(([x, y]) => !onTop(x, y))
      .map(([x, y]) => {
        const hit = document.elementFromPoint(x, y);
        return `${Math.round(x)},${Math.round(y)} by ${hit ? `${hit.tagName.toLowerCase()} "${(hit.textContent ?? "").trim().slice(0, 20)}"` : "nothing"}`;
      });
    const inside = r.left >= line.left - 0.5 && r.right <= line.right + 0.5 && r.top >= 0 && r.bottom <= vh + 0.5;
    const whole = inside && covered.length === 0;
    return { text: el.textContent.trim(), whole, side: el.closest("[data-on-deck-side]").getAttribute("data-on-deck-side"), ...(whole ? {} : { inside, covered }) };
  });
  const sides = [...document.querySelectorAll("[data-on-deck-side]")].map((el) => ({ side: el.getAttribute("data-on-deck-side"), left: el.getBoundingClientRect().left, chip: getComputedStyle(el.querySelector("[data-corner-chip]") ?? el).backgroundColor }));
  return {
    scroll: document.documentElement.scrollHeight > vh + 1 || document.documentElement.scrollWidth > vw + 1,
    problems,
    names,
    sides,
    noPair: document.querySelector("p[data-on-deck]")?.textContent.trim() ?? null,
    winner: document.querySelector("[data-winner]")?.getAttribute("data-winner") ?? null,
  };
}

async function checkBoard(page, size, state, expected = {}) {
  await sleep(1500);
  const m = await page.evaluate(measureBoard);
  const label = `board ${size.width}x${size.height} ${state}`;
  if (!m.scroll) pass(`${label}: the page fits, no scrolling`);
  else fail(`${label}: the page scrolls`);
  if (m.problems.length === 0) pass(`${label}: nothing is off the screen or cut off`);
  else fail(`${label}: ${m.problems.join("; ")}`);
  if (expected.onDeck) {
    const ok = m.names.length === 2 && m.names.every((name, index) => name.text === expected.onDeck[index] && name.whole) && m.names[0].side === "red" && (expected.stacked || m.sides[0].left < m.sides[1].left);
    if (ok) pass(`${label}: on deck under each corner, whole: "${m.names[0].text}" on the left, "${m.names[1].text}" on the right`);
    else fail(`${label}: on deck should be "${expected.onDeck.join('" and "')}", got ${JSON.stringify(m.names)}`);
    if (expected.chips) {
      if (m.sides.length === 2 && m.sides.every((side, index) => side.chip === expected.chips[index])) pass(`${label}: each corner's line is in the next match's corner colours`);
      else fail(`${label}: the corner colours under the panels are ${m.sides.map((side) => side.chip).join(" and ")}, want ${expected.chips.join(" and ")}`);
    }
  }
  if (expected.noPair) {
    if (m.noPair && expected.noPair.test(m.noPair) && m.names.length === 0) pass(`${label}: no pair on deck, one line says why: "${m.noPair}"`);
    else fail(`${label}: the line with no pair on deck says "${m.noPair}"`);
  }
  if (expected.winner) {
    if (m.winner === expected.winner) pass(`${label}: shows the result (${m.winner})`);
    else fail(`${label}: shows ${m.winner ?? "no result"}, want ${expected.winner}`);
  }
  if (everyPicture) await page.screenshot({ path: path.join(OUT, `board-${state}-${size.tag}.png`), animations: "disabled", caret: "hide" });
}

// Ring 1's real scoreboard during the live match: who is on deck, under
// each corner.
async function checkLiveBoards(ringNumber, names) {
  for (const size of BOARDS) {
    const page = await openBoard(size, ringNumber);
    await checkBoard(page, size, "live", names ? { onDeck: names } : { noPair: /./ });
    await page.context().close();
  }
}

// Every result and match state on the scoreboard with very long names and
// clubs, a division with its own corners (Gold and Black) and the next
// match in the event's own red and blue.
const LONG = {
  red: { name: "Maximiliana Featherstonehaugh-Oyelaran", club: "Northern Federation of Historical Fencing Societies" },
  blue: { name: "Bartholomew Achterberg-Vandersloot", club: "Royal Borough Longsword and Messer Academy" },
};
const LONG_NEXT = {
  red: { name: "Seraphina Okonkwo-Lindgren", club: "Saltmarsh Company of the Sword and Buckler" },
  blue: { name: "Cornelius Wetherby-Ashdown", club: "Old Quarry Historical Martial Arts Guild" },
};
const GOLD_BLACK = { red: { name: "Gold", colour: "#f2c200" }, blue: { name: "Black", colour: "#111111" }, logo: null };
const RED_BLUE = { red: { name: "Red", colour: "#c8102e" }, blue: { name: "Blue", colour: "#1d5fd6" }, logo: null };
function longMatch(extra = {}) {
  return {
    id: "board-check",
    division: "Open longsword",
    stage: "Quarter-final",
    ...LONG,
    look: GOLD_BLACK,
    started: true,
    score: { red: 12, blue: 10 },
    doubles: 2,
    penalties: { red: { calls: 2, lastLabel: "Warning" }, blue: { calls: 1, lastLabel: "Point deduction" } },
    clock: { running: false, elapsedMs: 95_000, anchorAt: null },
    timeLimitMs: 180_000,
    suddenDeathFromMs: null,
    lastExchange: "Gold: thrust to the mask, 3 points",
    lastAction: { id: "board-check-1", text: `${LONG.red.name}: thrust to the mask. Afterblow by ${LONG.blue.name}: cut to the arm. Gold 2, Black 1` },
    clockNotice: null,
    finishText: null,
    phase: "regular",
    onHold: false,
    call: null,
    ...extra,
  };
}
const nextPair = { division: "Open longsword", stage: "Quarter-final", ...LONG_NEXT, look: RED_BLUE };
function result(extra = {}) {
  return {
    matchId: "board-check",
    ...LONG,
    score: { red: 12, blue: 5 },
    winner: "red",
    reason: "lead",
    finishedAt: Date.now() - 1000,
    text: `${LONG.red.name} wins by a 7 point lead`,
    look: GOLD_BLACK,
    ...extra,
  };
}
const RED_RGB = "rgb(200, 16, 46)";
const BLUE_RGB = "rgb(29, 95, 214)";
const BOARD_STATES = [
  ["long-live", () => ({ current: longMatch(), onDeck: nextPair, queued: 3 }), { onDeck: [LONG_NEXT.red.name, LONG_NEXT.blue.name], chips: [RED_RGB, BLUE_RGB] }],
  ["long-sudden-death", () => ({ current: longMatch({ phase: "suddenDeath", timeLimitMs: null, suddenDeathFromMs: 180_000, clock: { running: false, elapsedMs: 191_000, anchorAt: null }, score: { red: 10, blue: 10 } }), onDeck: nextPair, queued: 3 }), { onDeck: [LONG_NEXT.red.name, LONG_NEXT.blue.name] }],
  ["long-to-confirm", () => ({ current: longMatch({ clock: { running: false, elapsedMs: 180_000, anchorAt: null }, finishText: `${LONG.red.name} (Gold) wins by a 7 point lead. Time is up: Gold 12, Black 5` }), onDeck: nextPair, queued: 3 }), { onDeck: [LONG_NEXT.red.name, LONG_NEXT.blue.name] }],
  ["long-medical-hold", () => ({ current: longMatch({ onHold: true }), onDeck: nextPair, queued: 3 }), { onDeck: [LONG_NEXT.red.name, LONG_NEXT.blue.name] }],
  ["long-no-pair", () => ({ current: longMatch(), onDeck: null, queued: 2 }), { noPair: /waiting for a fighter who is on another ring/ }],
  ["long-winner", () => ({ current: { ...longMatch(), ...LONG_NEXT, look: RED_BLUE, started: false, score: { red: 0, blue: 0 }, doubles: 0 }, onDeck: null, queued: 0, lastResult: result() }), { winner: "red" }],
  ["long-winner-blue", () => ({ current: null, onDeck: null, queued: 0, lastResult: result({ winner: "blue", score: { red: 5, blue: 12 }, text: `${LONG.blue.name} wins by a 7 point lead` }) }), { winner: "blue" }],
  ["long-draw", () => ({ current: null, onDeck: null, queued: 0, lastResult: result({ winner: "draw", reason: "time", score: { red: 8, blue: 8 }, text: "Draw at time" }) }), { winner: "draw" }],
  ["long-forfeit", () => ({ current: null, onDeck: null, queued: 0, lastResult: result({ reason: "forfeit", text: `${LONG.red.name} wins: ${LONG.blue.name} did not appear for the final call` }) }), { winner: "plain" }],
  ["long-get-ready-call", () => ({ current: { ...longMatch({ started: false, score: { red: 0, blue: 0 }, doubles: 0, lastAction: null, lastExchange: null, penalties: { red: { calls: 0, lastLabel: null }, blue: { calls: 0, lastLabel: null } } }), call: { side: "blue", name: LONG.blue.name, startedAt: Date.now(), endsAt: Date.now() + 120_000 } }, onDeck: nextPair, queued: 3, lastResult: result({ finishedAt: Date.now() - 60_000 }) }), { onDeck: [LONG_NEXT.red.name, LONG_NEXT.blue.name], stacked: true }],
  ["long-idle-last", () => ({ current: null, onDeck: null, queued: 0, lastResult: result({ finishedAt: Date.now() - 60_000 }) }), {}],
];
async function checkLongBoards() {
  for (const size of BOARDS) {
    console.log(`\n== the ring scoreboard, ${size.width} by ${size.height}, very long names`);
    for (const [state, make, expected] of BOARD_STATES) {
      const fixed = make();
      const page = await openBoard(size, 1, (board) => ({ ...board, serverNow: Date.now(), splashUntil: null, scorekeeperConnected: true, waitingFor: null, toCome: [], lastResult: null, ...fixed }));
      await checkBoard(page, size, state, expected);
      await page.unrouteAll({ behavior: "ignoreErrors" });
      await page.context().close();
    }
  }
}

// Who the desk says is on deck on a ring: the first match not started that
// is not being passed over, as [red, blue] names, or null.
async function onDeckNames(ringNumber) {
  const ring = (await org("/api/desk")).json.rings.find((item) => item.number === ringNumber);
  const list = ring?.matches ?? [];
  const onNow = list.some((match) => match.status === "on now");
  const next = list.filter((match) => match.status === "waiting" || (onNow && match.status === "next")).find((match) => !match.waitingFor && !match.restingUntil);
  return next ? [next.red, next.blue] : null;
}

// The step behind the last entry: the entries of this match, newest first,
// then who is on deck and after that, and a way back.
async function checkRecord(page, screen) {
  const label = `${sizeName(screen)} record`;
  const facts = await page.evaluate(() => {
    const step = document.querySelector("[data-takeover]");
    const entries = [...(step?.querySelectorAll("[data-record-entries] li") ?? [])].map((li) => li.textContent.trim());
    const next = step?.querySelector("[data-record-next]");
    const r = next?.getBoundingClientRect();
    return {
      title: step?.querySelector("h2")?.textContent.trim() ?? "",
      entries,
      next: next?.textContent.trim() ?? "",
      nextInView: Boolean(r && r.top >= 0 && r.bottom <= innerHeight + 0.5 && r.left >= 0 && r.right <= innerWidth + 0.5),
      nextClipped: next ? next.scrollHeight > next.clientHeight + 1 : true,
    };
  });
  if (facts.title === "This match and what's next") pass(`${label}: titled "${facts.title}"`);
  else fail(`${label}: the step is titled "${facts.title}"`);
  if (facts.entries.length >= 2 && /^Penalty/.test(facts.entries[0])) pass(`${label}: ${facts.entries.length} entries, newest first ("${facts.entries[0]}")`);
  else fail(`${label}: the entries are missing or not newest first: ${JSON.stringify(facts.entries)}`);
  const takenBack = facts.entries.find((text) => /taken back$/.test(text));
  if (takenBack && /\d+ points?, taken back$/.test(takenBack)) pass(`${label}: an entry taken back says what it was: "${takenBack}"`);
  else fail(`${label}: the entry taken back reads "${takenBack ?? "(none)"}"`);
  if (/On deck: /.test(facts.next) && /After that: /.test(facts.next) && facts.nextInView && !facts.nextClipped) pass(`${label}: who is on deck and after that are in full and in view`);
  else fail(`${label}: who is on deck and after that are missing, cut off or out of view ("${facts.next}")`);
}

// Ring 3: Oscar Whitlow is not here, so his match gets a final call.
await send(3, [entry("demo-match-9", "call_start", { side: "blue" })]);
// Ring 2 checks gear stickers at the ring: two fighters are checked, so
// their match is offered while the others are still to check.
await send(2, [
  entry("demo-match-6", "gear", { side: "red", check: "sticker", passed: true }),
  entry("demo-match-6", "gear", { side: "blue", check: "sticker", passed: true }),
]);

const everything = ["corners", "clock", "header"];
for (const screen of SCREENS) {
  console.log(`\n== ${screen.name}, ${screen.width} by ${screen.height}, ${(1 / mmPerPx(screen) * 25.4).toFixed(0)} pixels per inch`);
  // Ring 3: the final call.
  const call = await openScorekeeper(screen, 3);
  await check(call, screen, "final-call", ["takeover", "forfeit"]);
  await call.context().close();

  // Ring 1: offered, then under way, then each step of entering something.
  const page = await openScorekeeper(screen, 1);
  await check(page, screen, "ready", [...everything, "next"], { next: await onDeckNames(1) });
  // A hit entered before the clock was started says so, and taking it back
  // leaves the match not started: Not here is back, Medical hold is not.
  await page.locator("[data-scoring] button").first().click();
  await stepButtons(page).first().click();
  if (await page.locator("[data-takeover] [data-clock-not-started]").waitFor({ timeout: 10000 }).then(() => true, () => false)) pass(`${sizeName(screen)} early-hit: the check says the clock has not started`);
  else fail(`${sizeName(screen)} early-hit: nothing says the clock has not started`);
  await check(page, screen, "early-hit", ["takeover", "confirm"]);
  await tap(page, /^Confirm$/);
  await tap(page, /^Undo$/);
  await tap(page, /^Undo it$/);
  await sleep(800);
  const notHere = await page.getByRole("button", { name: "Not here" }).count();
  const medicalOff = await page.getByRole("button", { name: "Medical hold" }).isDisabled();
  if (notHere === 2 && medicalOff) pass(`${sizeName(screen)} early-hit-undone: the match is not started again (Not here back, Medical hold off)`);
  else fail(`${sizeName(screen)} early-hit-undone: ${notHere} Not here buttons, Medical hold ${medicalOff ? "off" : "on"}`);
  await tap(page, /^Start clock$/);
  await sleep(500);
  await page.locator("[data-scoring] button").first().click();
  await check(page, screen, "which-call", ["takeover"]);
  await stepButtons(page).first().click();
  await check(page, screen, "confirm", ["takeover", "confirm"]);
  // With an afterblow too, every button of the check is whole on the screen.
  if (await page.getByRole("button", { name: /^Afterblow$/ }).count()) {
    await tap(page, /^Afterblow$/);
    await sleep(300);
    // Unless this rule set only marks it, the afterblow is asked about.
    if (!(await page.locator("[data-takeover] h2", { hasText: /^Check, then confirm/ }).count())) await stepButtons(page).first().click();
    await page.getByRole("button", { name: /^Remove afterblow$/ }).waitFor({ timeout: 10000 });
    await check(page, screen, "confirm-afterblow", ["takeover", "confirm"]);
  }
  await tap(page, /^Confirm$/);
  await sleep(300);
  await tap(page, /^Penalty$/);
  await check(page, screen, "penalty", ["takeover"]);
  await stepButtons(page).first().click();
  await sleep(300);
  // A rule set with more than one penalty asks which one.
  if (await page.locator("[data-takeover] h2", { hasText: /which one\?/ }).count()) await stepButtons(page).first().click();
  // Every step of the ladder is offered, the next one chosen.
  const ladder = await page.locator("[data-penalty-steps] button").evaluateAll((buttons) => buttons.map((button) => ({ text: button.textContent.trim(), on: button.getAttribute("aria-pressed") === "true" })));
  if (ladder.length > 1 && ladder.filter((step) => step.on).length === 1 && /Next step$/.test(ladder.find((step) => step.on).text)) pass(`${sizeName(screen)} penalty-ladder: ${ladder.length} steps offered, the next one chosen ("${ladder.find((step) => step.on).text}")`);
  else fail(`${sizeName(screen)} penalty-ladder: the steps are ${JSON.stringify(ladder)}`);
  await check(page, screen, "penalty-ladder", ["takeover", "confirm"]);
  await tap(page, /^Confirm$/);
  await sleep(300);
  const nextHere = await onDeckNames(1);
  await check(page, screen, "live", [...everything, "pill", "last", "next"], { next: nextHere });
  // The scoreboards beside it, once: who is on deck under each corner.
  if (screen === SCREENS[0]) await checkLiveBoards(1, nextHere);
  // The last entry opens the match so far and who is next, in full.
  await page.locator("[data-last-entry]").click();
  await check(page, screen, "record", ["takeover"]);
  await checkRecord(page, screen);
  await page.locator("[data-takeover] [data-step-cancel]").click();
  await sleep(300);
  // Adjust clock with the clock running offers to stop it first.
  await tap(page, /^Adjust clock$/);
  await check(page, screen, "adjust-clock-running", ["takeover", "confirm"]);
  await tap(page, /^Stop it and adjust$/);
  if (await page.locator("#clockMinutes").waitFor({ timeout: 10000 }).then(() => true, () => false)) pass(`${sizeName(screen)} adjust-clock: Stop it and adjust stops the clock and opens the adjustment`);
  else fail(`${sizeName(screen)} adjust-clock: Stop it and adjust did not open the adjustment`);
  await check(page, screen, "adjust-clock", ["takeover"]);
  await page.locator("[data-takeover] [data-step-cancel]").click();
  await tap(page, /^Medical hold$/);
  await check(page, screen, "medical-hold", ["takeover"]);
  const held = (await page.locator("[data-takeover] [data-hold-time]").textContent().catch(() => "")) ?? "";
  if (/^On hold for \d+:\d\d$/.test(held.trim())) pass(`${sizeName(screen)} medical-hold: says "${held.trim()}"`);
  else fail(`${sizeName(screen)} medical-hold: does not say how long the match has been on hold`);
  await page.locator("[data-takeover] [data-step-cancel]").click();
  await sleep(300);
  await tap(page, /^Finish match early$/);
  await check(page, screen, "finish-early", ["takeover", "confirm"]);
  await page.locator("[data-takeover] [data-step-cancel]").click();
  await tap(page, /^Undo$/);
  await check(page, screen, "undo", ["takeover", "confirm"]);
  await page.locator("[data-takeover] [data-step-cancel]").click();

  // Time runs out: "Confirm result" joins the screen above the scoring.
  const matchId = await currentOn(1);
  await send(1, [entry(matchId, "clock_start"), entry(matchId, "clock_stop", { clockMs: 120000 })]);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.locator("[data-finish-offer]").waitFor({ timeout: 30000 });
  await check(page, screen, "time-up", [...everything, "confirm", "next"], { next: await onDeckNames(1) });
  await page.locator("[data-finish-offer] button").click();
  await check(page, screen, "confirm-result", ["takeover", "confirm"]);
  // The match ends here, so the next screen starts from a fresh one. The
  // next match then comes up, offered, with its own pair on deck. Confirm
  // result is tapped twice quickly, as a hurried finger does: the second
  // tap must not open anything on the next match.
  const confirmAt = await page.getByRole("button", { name: /^Confirm result$/ }).boundingBox();
  await page.touchscreen.tap(confirmAt.x + confirmAt.width / 2, confirmAt.y + confirmAt.height / 2);
  await sleep(150);
  await page.touchscreen.tap(confirmAt.x + confirmAt.width / 2, confirmAt.y + confirmAt.height / 2);
  await page.locator("[data-takeover]").waitFor({ state: "detached", timeout: 10000 }).catch(() => undefined);
  await sleep(800);
  if ((await currentOn(1)) !== matchId) pass(`${sizeName(screen)} result-confirmed: the result is confirmed and ring 1 moved on`);
  else fail(`${sizeName(screen)} result-confirmed: ring 1 is still on the same match`);
  if ((await page.locator("[data-takeover]").count()) === 0) pass(`${sizeName(screen)} result-confirmed: the second tap of a double tap opened nothing`);
  else fail(`${sizeName(screen)} result-confirmed: the second tap opened "${await page.locator("[data-takeover] h2").textContent()}"`);
  const saved = ((await page.locator("[data-result-saved]").textContent().catch(() => "")) ?? "").trim();
  if (/^Result saved: .+ (won \d+ to \d+|won by forfeit)\.$|^Result saved: (a draw|both fighters lost), \d+ to \d+\.$/.test(saved)) pass(`${sizeName(screen)} result-confirmed: the next match says "${saved}"`);
  else fail(`${sizeName(screen)} result-confirmed: no line says the result was saved ("${saved}")`);
  await check(page, screen, "result-confirmed", [...everything, "next"], { next: await onDeckNames(1) });
  await page.context().close();

  // The ends of a match that needs a winner, drawn by the real page from a
  // changed copy of the server's answer (the made-up tournament has no
  // bracket match on ring 1): level at time, sudden death under way, won,
  // and run out with the referee to decide.
  for (const [state, needs] of [
    ["level-at-time", [...everything, "next"]],
    ["sudden-death", [...everything, "next"]],
    ["sudden-death-won", [...everything, "next"]],
    ["referee-decides", ["clock", "header", "next", "referee"]],
  ]) {
    const drawn = await openChanged(screen, 1, state);
    await check(drawn, screen, state, needs, { next: await onDeckNames(1) });
    await drawn.context().close();
  }

  // Ring 2: the gear check round open under the offered match.
  const gear = await openScorekeeper(screen, 2);
  await gear.getByRole("button", { name: /open the gear check list/i }).first().click().catch(() => undefined);
  await check(gear, screen, "gear-round", ["takeover", "gear"]);
  await gear.context().close();

  // Change ring: the page that asks which ring this screen is at.
  const change = await open(screen, 1, "/start?change=1");
  await change.waitForLoadState("networkidle").catch(() => undefined);
  await sleep(500);
  const m = await change.evaluate(() => ({ h: document.documentElement.scrollHeight, w: document.documentElement.scrollWidth, vh: innerHeight, vw: innerWidth }));
  if (m.h <= m.vh + 1 && m.w <= m.vw + 1) pass(`${sizeName(screen)} change-ring: the page fits, no scrolling`);
  else fail(`${sizeName(screen)} change-ring: the page is ${m.w} by ${m.h}px on a ${m.vw} by ${m.vh}px screen`);
  if (pictureOf(screen, "change-ring")) await change.screenshot({ path: path.join(OUT, `scorekeeper-change-ring-${screen.tag}.png`), animations: "disabled", caret: "hide" });
  await change.context().close();

  // On a ring station: the event code page, with the keypad open by itself
  // (the station has no keyboard), then with a wrong code's message beside
  // the box; and Change ring with its Station settings button.
  const code = await openAsStation(screen, "/start");
  if (await code.locator("[data-keypad]").waitFor({ timeout: 30000 }).then(() => true, () => false)) pass(`${sizeName(screen)} station-code: the keypad is open by itself on a ring station`);
  else fail(`${sizeName(screen)} station-code: no keypad on a ring station`);
  await code.locator("[data-station-settings]").waitFor({ timeout: 10000 }).catch(() => undefined);
  await fitsByTouch(code, screen, "station-code");
  for (const key of ["W", "R", "O", "N", "G", "1"]) await code.locator(`[data-key="${key}"]`).click();
  await code.locator('[data-key="continue"]').click();
  await code.getByRole("alert").waitFor({ timeout: 10000 }).catch(() => undefined);
  await fitsByTouch(code, screen, "station-code-wrong");
  await code.context().close();
  const stationChange = await openAsStation(screen, "/start?change=1", (await ringDevice(1)).cookies());
  if (await stationChange.locator("[data-station-settings]").waitFor({ timeout: 30000 }).then(() => true, () => false)) pass(`${sizeName(screen)} station-change-ring: Station settings shows on a ring station`);
  else fail(`${sizeName(screen)} station-change-ring: no Station settings button on a ring station`);
  await fitsByTouch(stationChange, screen, "station-change-ring");
  await stationChange.context().close();
}

// A fourth ring with no matches, for the scorekeeper page with nothing on,
// where a ring station shows Station settings. Added last, so the checks
// above see the made-up tournament's three rings.
await org("/api/desk", { action: "updateSettings", ringCount: 4 });
for (const screen of SCREENS) {
  const idle = await openAsStation(screen, "/ring/4/score", (await ringDevice(4)).cookies());
  if (await idle.locator("[data-station-settings]").waitFor({ timeout: 30000 }).then(() => true, () => false)) pass(`${sizeName(screen)} station-idle: Station settings shows while no match is on`);
  else fail(`${sizeName(screen)} station-idle: no Station settings button on the idle scorekeeper page`);
  await fitsByTouch(idle, screen, "station-idle");
  await idle.context().close();
}

// Rest between fights, on a fifth ring: rest is switched back on (5
// minutes), four new people are added, and two of them fight a match there,
// so both rest. Their next match waits, with Start anyway beside it: first
// with nothing else to start ("Nothing on this ring can start yet"), then
// with a match that can start offered under the warning. Start anyway's
// step takes over the screen on each. Last, it is confirmed once, and the
// resting match becomes the ring's next one and the desk says so.
await org("/api/desk", { action: "updateSettings", ringCount: 5, restSeconds: 300 });
const RESTERS = ["Wren Hollis", "Ada Merrow", "Bram Ostler", "Cleo Varga"];
for (const name of RESTERS) await org("/api/desk", { action: "addFighter", name, club: "Short Screen Club", eventId: "demo-division" });
const fighterId = async (name) => (await org("/api/desk")).json.fighters.find((person) => person.name === name)?.id;
const [wren, ada, bram, cleo] = await Promise.all(RESTERS.map(fighterId));
const ringFive = async () => (await org("/api/desk")).json.rings.find((item) => item.number === 5)?.matches ?? [];
await org("/api/desk", { action: "addMatch", ringNumber: 5, eventId: "demo-division", redFighterId: wren, blueFighterId: ada });
const fought = (await ringFive())[0]?.id;
await send(5, [entry(fought, "clock_start", {}, 60_000), entry(fought, "hit", { side: "red", categoryId: "high", clockMs: 3000 }), entry(fought, "clock_stop", { clockMs: 5000 }), entry(fought, "result", { clockMs: 5000 })]);
await org("/api/desk", { action: "addMatch", ringNumber: 5, eventId: "demo-division", redFighterId: wren, blueFighterId: bram });
const resting = (await ringFive()).find((match) => match.status !== "finished")?.id;

async function openStartAnyway(page, screen, state) {
  await page.locator("[data-start-anyway]").first().click();
  await page.locator("[data-start-anyway-step]").waitFor({ timeout: 10000 });
  await check(page, screen, state, ["takeover", "confirm"]);
  const words = await page.locator("[data-takeover]").innerText();
  if (/resting until \d{1,2}:\d{2} [ap]m/.test(words) && /has rested .* of the 5 minutes/.test(words)) pass(`${sizeName(screen)} ${state}: says who rests, until when and how long of the 5 minutes`);
  else fail(`${sizeName(screen)} ${state}: the step does not say who rests, until when and for how long`);
  await page.locator("[data-takeover] [data-step-cancel]").click();
  await sleep(300);
}
for (const screen of SCREENS) {
  const page = await open(screen, 5);
  if (await page.locator("[data-nothing-can-start] [data-start-anyway]").waitFor({ timeout: 30000 }).then(() => true, () => false)) pass(`${sizeName(screen)} resting-wait: Start anyway is beside the resting fighter`);
  else fail(`${sizeName(screen)} resting-wait: no Start anyway on "Nothing on this ring can start yet"`);
  await fitsByTouch(page, screen, "resting-wait");
  await openStartAnyway(page, screen, "start-anyway-wait");
  await page.context().close();
}
await org("/api/desk", { action: "addMatch", ringNumber: 5, eventId: "demo-division", redFighterId: bram, blueFighterId: cleo });
for (const screen of SCREENS) {
  const page = await openScorekeeper(screen, 5);
  if (await page.locator("[data-resting] [data-start-anyway]").waitFor({ timeout: 30000 }).then(() => true, () => false)) pass(`${sizeName(screen)} resting-offered: Start anyway is in the warning above the offered match`);
  else fail(`${sizeName(screen)} resting-offered: no Start anyway above the offered match`);
  // Nobody can be on deck after the offered match: the other one waits for
  // a resting fighter, and the corner cards say so.
  await check(page, screen, "resting-offered", [...everything, "next"]);
  await openStartAnyway(page, screen, "start-anyway");
  await page.context().close();
}
{
  const screen = SCREENS[0];
  const page = await openScorekeeper(screen, 5);
  await page.locator("[data-start-anyway]").first().click();
  await page.locator("[data-takeover] [data-step-confirm]").click();
  await page.locator("[data-start-anyway-step]").waitFor({ state: "detached", timeout: 10000 }).catch(() => undefined);
  await sleep(500);
  if ((await currentOn(5)) === resting) pass(`${sizeName(screen)} start-anyway-done: the resting fighter's match is next on ring 5`);
  else fail(`${sizeName(screen)} start-anyway-done: ring 5 did not move on to the resting fighter's match`);
  const said = (await org("/api/desk")).json.activity.some((item) => item.text === "Ring 5 started Wren Hollis against Bram Ostler before the rest was over");
  if (said) pass(`${sizeName(screen)} start-anyway-done: the desk's Recent activity says ring 5 started it before the rest was over`);
  else fail(`${sizeName(screen)} start-anyway-done: nothing about it in the desk's Recent activity`);
  if ((await page.locator("[data-resting]").count()) === 0) pass(`${sizeName(screen)} start-anyway-done: no fighter is shown resting any more`);
  else fail(`${sizeName(screen)} start-anyway-done: a resting line is still shown`);
  await page.context().close();
}

// A ring station with a match offered (ring 5's, from just above): Settings
// is in the top bar beside Change ring, the page still fits, and tapping
// it says the settings are opening, under the bar.
for (const screen of SCREENS) {
  const page = await openAsStation(screen, "/ring/5/score", (await ringDevice(5)).cookies());
  const button = page.locator("header [data-station-settings]");
  if (await button.waitFor({ timeout: 30000 }).then(() => true, () => false)) pass(`${sizeName(screen)} station-match: Settings is in the top bar while a match is offered`);
  else fail(`${sizeName(screen)} station-match: no Settings in the top bar on a ring station`);
  await fitsByTouch(page, screen, "station-match");
  if ((await button.count()) > 0) {
    await button.click();
    const said = page.locator("header [data-station-said]");
    const shown = await said.waitFor({ timeout: 10000 }).then(() => true, () => false);
    if (shown && /Opening the station settings/.test(await said.innerText())) pass(`${sizeName(screen)} station-match: tapping Settings says the settings are opening`);
    else fail(`${sizeName(screen)} station-match: tapping Settings said nothing`);
    if (pictures) await page.screenshot({ path: path.join(OUT, `station-match-${screen.tag}.png`) });
  }
  await page.context().close();
}

// The scoreboard in every result and match state, with very long names.
await checkLongBoards();

await browser.close();
console.log(failures ? `\n${failures} check(s) failed.` : "\nAll checks passed.");
process.exit(failures ? 1 : 0);
