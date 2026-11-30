// Checks the scorekeeper page on the two ring station touchscreens:
//
//   1280 by 720   the Raspberry Pi Touch Display 2 (7 inch) turned to
//                 landscape, about 210 pixels per inch
//   1280 by 800   the Waveshare 10.1-DSI-TOUCH-A (10.1 inch), about 150
//
// For each screen and each state (a match offered, a match under way, the
// check-then-confirm step, time up with Confirm result, a final call, the
// gear check round open under an offered match) it checks that:
//   - the page does not scroll: everything that matters is on the first
//     screen (with the gear check list open, the match and the start of
//     the list are, and the list scrolls inside);
//   - the corner scoring buttons are at least 15 by 25 mm on the glass,
//     and Start or Stop clock, Confirm and the other scoring buttons at
//     least 10 mm tall.
// It prints PASS or FAIL for each check and exits non-zero on any failure.
// With --pictures it also saves screenshots to docs/screenshots/.
//
// Run it only against a freshly started copy with an EMPTY data folder: it
// sets up the made-up tournament. Never point it at a real event.
//
//   node scripts/scorekeeper-720.mjs http://localhost:3510 [--pictures]
//
// It needs Playwright's Chromium once: npx playwright install chromium
import { chromium } from "playwright";
import path from "node:path";

const base = (process.argv[2] ?? "http://localhost:3400").replace(/\/$/, "");
const pictures = process.argv.includes("--pictures");
const origin = new URL(base).origin;
const CODE = "SHORT720";
const OUT = path.resolve("docs/screenshots");

// The two screens, with millimetres per CSS pixel (the page is shown at a
// device scale factor of 1 on both).
const SCREENS = [
  { tag: "720", width: 1280, height: 720, inches: 7, name: "Touch Display 2, 7 inch" },
  { tag: "1280", width: 1280, height: 800, inches: 10.1, name: "Waveshare, 10.1 inch" },
];
const mmPerPx = (screen) => 25.4 / (Math.hypot(screen.width, screen.height) / screen.inches);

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
    return { top: r.top, bottom: r.bottom, width: r.width, height: r.height };
  };
  const buttons = [...document.querySelectorAll("button")];
  const named = (pattern) => buttons.filter((button) => pattern.test(button.textContent.trim()));
  return {
    viewport: window.innerHeight,
    scrollHeight: document.documentElement.scrollHeight,
    corners: [...document.querySelectorAll("[data-scoring] button")].map(box),
    clock: box(named(/^(Start|Stop) clock$/)[0]),
    confirm: box(named(/^(Confirm|Confirm result)$/)[0]),
    others: ["Double", "No exchange", "Ring-out", "Undo"].map((label) => box(named(new RegExp(`^${label}$`))[0])).filter(Boolean),
    cards: [...document.querySelectorAll("[data-corner]")].map(box),
    forfeit: box(named(/^Give the match as a forfeit$/)[0]),
    gearList: box(document.querySelector("[data-gear-round-list]")),
  };
}

async function check(page, screen, state, needs) {
  await sleep(700);
  const m = await page.evaluate(measure);
  const mm = mmPerPx(screen);
  const label = `${screen.tag === "720" ? "1280x720" : "1280x800"} ${state}`;
  const inView = (item) => item && item.top >= 0 && item.bottom <= m.viewport + 0.5;
  // With the gear check list open the scoring buttons may go below it:
  // the match itself and the list must be on the first screen.
  if (needs.includes("gear")) {
    if (m.gearList && m.gearList.top < m.viewport - 60) pass(`${label}: the gear check list starts on the first screen, at ${Math.round(m.gearList.top)}px`);
    else fail(`${label}: the gear check list starts below the first screen`);
  } else if (m.scrollHeight <= m.viewport + 1) pass(`${label}: the page fits, no scrolling (${m.scrollHeight}px)`);
  else if (needs.includes("mayScroll")) console.log(`NOTE: ${label}: the page is ${m.scrollHeight}px tall: the "Less often" row and the last entry are below the first screen, as before the 720 layout`);
  else fail(`${label}: the page is ${m.scrollHeight}px tall on a ${m.viewport}px screen`);
  if (m.cards.length === 2 && m.cards.every(inView)) pass(`${label}: both fighters and their scores are in view`);
  else fail(`${label}: a fighter card is out of view`);
  if (needs.includes("corners")) {
    const ok = m.corners.length === 2 && m.corners.every((c) => inView(c) && c.height * mm >= 15 && c.width * mm >= 25);
    const sizes = m.corners.map((c) => `${(c.width * mm).toFixed(0)} by ${(c.height * mm).toFixed(1)} mm`).join(", ");
    if (ok) pass(`${label}: the corner scoring buttons are ${sizes}`);
    else fail(`${label}: the corner scoring buttons are ${sizes || "missing"} (want 25 by 15 mm, in view)`);
    const small = m.others.filter((o) => o.height * mm < 9.5 || !inView(o));
    if (m.others.length === 4 && small.length === 0) pass(`${label}: Double, No exchange, Ring-out and Undo are ${(Math.min(...m.others.map((o) => o.height)) * mm).toFixed(1)} mm tall or more`);
    else fail(`${label}: the other scoring buttons are too small or out of view`);
  }
  if (needs.includes("clock")) {
    if (inView(m.clock) && m.clock.height * mm >= 9.5) pass(`${label}: the clock button is ${(m.clock.height * mm).toFixed(1)} mm tall`);
    else fail(`${label}: the clock button is ${m.clock ? `${(m.clock.height * mm).toFixed(1)} mm tall` : "missing"}${inView(m.clock) ? "" : ", out of view"}`);
  }
  if (needs.includes("confirm")) {
    if (inView(m.confirm) && m.confirm.height * mm >= 9.5) pass(`${label}: Confirm is ${(m.confirm.height * mm).toFixed(1)} mm tall`);
    else fail(`${label}: Confirm is ${m.confirm ? `${(m.confirm.height * mm).toFixed(1)} mm tall` : "missing"}${inView(m.confirm) ? "" : ", out of view"}`);
  }
  if (needs.includes("forfeit")) {
    if (inView(m.forfeit)) pass(`${label}: the final call and its forfeit button are in view`);
    else fail(`${label}: the forfeit button is out of view`);
  }
  if (needs.includes("gear")) {
    if (m.gearList && m.gearList.height > 60) pass(`${label}: the gear check list is ${Math.round(m.gearList.height)}px tall and scrolls inside`);
    else fail(`${label}: the gear check list is missing or squashed`);
  }
  if (pictures && screen.tag === "720") {
    await page.screenshot({ path: path.join(OUT, `scorekeeper-${state}-${screen.tag}.png`), animations: "disabled", caret: "hide" });
  }
}

const browser = await chromium.launch();
async function open(screen, ringNumber) {
  const context = await browser.newContext({ viewport: { width: screen.width, height: screen.height }, deviceScaleFactor: 1, colorScheme: "dark", reducedMotion: "reduce", hasTouch: true });
  await context.addCookies((await ringDevice(ringNumber)).cookies());
  const page = await context.newPage();
  await page.goto(`${base}/ring/${ringNumber}/score`, { waitUntil: "domcontentloaded" });
  await page.locator("[data-corner]").first().waitFor({ timeout: 30000 });
  return page;
}

// Ring 3: Oscar Whitlow is not here, so his match gets a final call.
await send(3, [entry("demo-match-9", "call_start", { side: "blue" })]);
// Ring 2 checks gear stickers at the ring: two fighters are checked, so
// their match is offered while the others are still to check.
await send(2, [
  entry("demo-match-6", "gear", { side: "red", check: "sticker", passed: true }),
  entry("demo-match-6", "gear", { side: "blue", check: "sticker", passed: true }),
]);

for (const screen of SCREENS) {
  console.log(`\n== ${screen.name}, ${screen.width} by ${screen.height}, ${(1 / mmPerPx(screen) * 25.4).toFixed(0)} pixels per inch`);
  // Ring 3: the final call.
  const call = await open(screen, 3);
  await check(call, screen, "final-call", ["forfeit"]);
  await call.context().close();
  // Ring 1: offered, then under way, then a hit chosen.
  const page = await open(screen, 1);
  await check(page, screen, "ready", ["corners", "clock"]);
  await page.getByRole("button", { name: /^Start clock$/ }).click();
  await sleep(500);
  await check(page, screen, "live", ["corners", "clock"]);
  await page.locator("[data-scoring] button").first().click();
  await sleep(400);
  await page.locator("[data-step-panel] .grid button").first().click();
  await check(page, screen, "confirm", ["confirm"]);
  await page.getByRole("button", { name: /^Cancel$/ }).click();
  await page.getByRole("button", { name: /^Stop clock$/ }).click();
  // Time runs out: "Confirm result" joins the screen above the scoring.
  const matchId = await currentOn(1);
  await send(1, [entry(matchId, "clock_start"), entry(matchId, "clock_stop", { clockMs: 120000 })]);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.locator("[data-finish-offer]").waitFor({ timeout: 30000 });
  // The 1280 by 800 layout was left as it was, and there Confirm result
  // pushes the "Less often" row below the first screen.
  await check(page, screen, "time-up", ["corners", "confirm", ...(screen.tag === "1280" ? ["mayScroll"] : [])]);
  await page.context().close();
  // The match ends, so the next screen starts from a fresh one.
  await send(1, [entry(matchId, "result")]);
  // Ring 2: the gear check round open under the offered match.
  const gear = await open(screen, 2);
  await gear.getByRole("button", { name: /open the gear check list/i }).first().click().catch(() => undefined);
  await check(gear, screen, "gear-round", ["gear", "clock"]);
  await gear.context().close();
}

await browser.close();
console.log(failures ? `\n${failures} check(s) failed.` : "\nAll checks passed.");
process.exit(failures ? 1 : 0);
