// Checks start-up on the ring station touchscreens by touch alone: the
// event code typed on the on-screen keypad reaches the ring choice, and a
// ring tapped there opens the scorekeeper page. No keyboard is used.
//
//   800 by 480    a cheap 7 inch DSI screen, about 133 pixels per inch
//   1280 by 720   the Raspberry Pi Touch Display 2 (7 inch) turned to
//                 landscape, about 210 pixels per inch
//   1280 by 800   the Waveshare 10.1-DSI-TOUCH-A (10.1 inch), about 150
//
// For each screen it checks that the keypad is open by itself on a
// touchscreen, that the page fits with no scrolling (also with a wrong
// code's message), that every key is at least 8 mm wide and 7 mm tall on
// the glass, and that Delete and Continue work. Then, with a mouse and a
// keyboard instead (a laptop): the keypad is closed, the keyboard types the
// code, and Show and Hide the keypad work and are remembered. And on a
// phone: no keypad, the phone's own keyboard does it.
// Last, as a ring station's own browser (a pretend station at a made-up
// address, as in scorekeeper-720.mjs) on each touchscreen, with the event
// grown to 14 rings: after a wrong code, Station settings and Hide the
// keypad are on the screen; and on the Change ring page, with the screen
// already set as a ring, the page fits, the way back to that ring and
// Station settings are on the screen, and every "Ring 14" is on one line.
//
// It prints PASS or FAIL for each check and exits non-zero on any failure.
// With --pictures it also saves screenshots to docs/screenshots/.
//
// Run it only against a freshly started copy with an EMPTY data folder: it
// sets up the made-up tournament. Never point it at a real event.
//
//   node scripts/station-start.mjs http://localhost:3510 [--pictures]
//
// It needs Playwright's Chromium once: npx playwright install chromium
import { chromium } from "playwright";
import path from "node:path";

const base = (process.argv[2] ?? "http://localhost:3400").replace(/\/$/, "");
const pictures = process.argv.includes("--pictures");
const origin = new URL(base).origin;
const CODE = "TAP2RING";
const OUT = path.resolve("docs/screenshots");

const SCREENS = [
  { tag: "800x480", width: 800, height: 480, inches: 7, name: "cheap 7 inch DSI screen" },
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
const expect = (ok, text, detail = "") => (ok ? pass(text) : fail(`${text}${detail ? `: ${detail}` : ""}`));

const first = await fetch(`${base}/`, { redirect: "manual" });
if (!(first.status === 307 && (first.headers.get("location") ?? "").endsWith("/setup"))) {
  console.log(`${base} is already set up (or not answering). Start it with an empty data folder and run this again.`);
  process.exit(1);
}
const setup = await fetch(`${base}/api/setup`, {
  method: "POST",
  headers: { "Content-Type": "application/json", Origin: origin },
  body: JSON.stringify({ eventName: "Keypad check", organiserName: "desk", password: "keypad-check-only", eventCode: CODE, loadDemo: true }),
});
if (!setup.ok) {
  console.log(`Setting the event up did not work: ${setup.status}`);
  process.exit(1);
}
// The organiser's sign-in, from setting the event up, for changing the
// number of rings later.
const organiser = (setup.headers.getSetCookie?.() ?? []).map((line) => line.split(";")[0]).join("; ");

// Where the keys are, how tall and wide the page is, and where its content
// starts and ends: a page centred on the screen can spill over the top and
// the bottom with no scroll bar.
function measure() {
  const keys = [...document.querySelectorAll("[data-keypad] button")].map((button) => {
    const r = button.getBoundingClientRect();
    return { key: button.dataset.key, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
  });
  const boxes = [...document.querySelectorAll("main *")].map((element) => element.getBoundingClientRect()).filter((r) => r.height > 0);
  return {
    keys,
    viewport: window.innerHeight,
    scrollHeight: document.documentElement.scrollHeight,
    wide: document.documentElement.scrollWidth,
    top: Math.min(...boxes.map((r) => r.top)),
    bottom: Math.max(...boxes.map((r) => r.bottom)),
  };
}
const fits = (m, viewport) => m.scrollHeight <= viewport + 1 && m.top >= 0 && m.bottom <= viewport + 0.5;

const browser = await chromium.launch();
const heading = (page, text) => page.getByRole("heading", { name: text }).waitFor({ timeout: 30000 }).then(() => true, () => false);

for (const screen of SCREENS) {
  const label = `${screen.width}x${screen.height}`;
  const mm = mmPerPx(screen);
  console.log(`\n== ${screen.name}, ${label}, by touch only`);
  const context = await browser.newContext({ viewport: { width: screen.width, height: screen.height }, deviceScaleFactor: 1, colorScheme: "dark", reducedMotion: "reduce", hasTouch: true });
  const page = await context.newPage();
  await page.goto(`${base}/start`, { waitUntil: "domcontentloaded" });
  expect(await heading(page, "Enter the event code"), `${label}: the start page asks for the event code`);
  const opened = await page.locator("[data-keypad]").waitFor({ timeout: 10000 }).then(() => true, () => false);
  expect(opened, `${label}: the keypad is open by itself on a touchscreen`);
  if (!opened) {
    await context.close();
    continue;
  }
  expect((await page.locator("#code").getAttribute("inputmode")) === "none", `${label}: the box asks a tablet not to bring up its own keyboard`);

  const m = await page.evaluate(measure);
  expect(m.keys.length === 38, `${label}: 36 letters and digits, Delete and Continue`, `${m.keys.length} keys`);
  const narrowest = Math.min(...m.keys.map((k) => k.width)) * mm;
  const lowest = Math.min(...m.keys.map((k) => k.height)) * mm;
  expect(narrowest >= 8 && lowest >= 7, `${label}: every key is at least ${narrowest.toFixed(1)} by ${lowest.toFixed(1)} mm`, "want 8 by 7 mm");
  expect(m.keys.every((k) => k.top >= 0 && k.bottom <= m.viewport + 0.5), `${label}: every key is on the screen`);
  expect(fits(m, m.viewport), `${label}: the page fits, no scrolling`, `content from ${Math.round(m.top)} to ${Math.round(m.bottom)}px`);
  expect(m.wide <= screen.width, `${label}: nothing goes off the side`);

  // The start of the code, for the picture, then taken off again.
  for (const character of CODE.slice(0, 4)) await page.locator(`[data-key="${character}"]`).tap();
  if (pictures) await page.screenshot({ path: path.join(OUT, `start-keypad-${screen.tag}.png`), animations: "disabled", caret: "hide" });
  for (let i = 0; i < 4; i += 1) await page.locator('[data-key="delete"]').tap();

  // A wrong code, by touch: the message must not push the keys off.
  for (const character of "WRONG1") await page.locator(`[data-key="${character}"]`).tap();
  await page.locator('[data-key="continue"]').tap();
  const refused = await page.getByRole("alert").waitFor({ timeout: 10000 }).then(() => true, () => false);
  expect(refused, `${label}: a wrong code says so`);
  const wrong = await page.evaluate(measure);
  expect(fits(wrong, wrong.viewport), `${label}: with that message the page still fits`, `content from ${Math.round(wrong.top)} to ${Math.round(wrong.bottom)}px`);
  for (let i = 0; i < 6; i += 1) await page.locator('[data-key="delete"]').tap();
  expect((await page.locator("#code").inputValue()) === "", `${label}: Delete takes the code off one character at a time`);
  expect(await page.locator('[data-key="delete"]').isDisabled(), `${label}: Delete waits while the box is empty`);

  // The right code, with a slip put right.
  for (const character of CODE.slice(0, 4)) await page.locator(`[data-key="${character}"]`).tap();
  await page.locator('[data-key="Q"]').tap();
  await page.locator('[data-key="delete"]').tap();
  for (const character of CODE.slice(4)) await page.locator(`[data-key="${character}"]`).tap();
  expect((await page.locator("#code").inputValue()) === CODE, `${label}: the code typed on the keypad is in the box`, await page.locator("#code").inputValue());
  await page.locator('[data-key="continue"]').tap();
  expect(await heading(page, "Which ring is this screen at?"), `${label}: Continue on the keypad reaches the ring choice`);
  await sleep(300);
  const rings = await page.evaluate(measure);
  expect(fits(rings, screen.height), `${label}: the ring choice fits, no scrolling`, `content from ${Math.round(rings.top)} to ${Math.round(rings.bottom)}px`);
  if (pictures && screen.tag === "720") await page.screenshot({ path: path.join(OUT, `start-rings-${screen.tag}.png`), animations: "disabled", caret: "hide" });
  await page.getByRole("button", { name: /^Ring 1$/ }).tap();
  const scoring = await page.waitForURL(/\/ring\/1\/score$/, { timeout: 60000 }).then(() => true, () => false);
  expect(scoring, `${label}: tapping Ring 1 opens the scorekeeper page`);
  await context.close();
}

console.log("\n== A laptop: a mouse and a keyboard");
{
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, colorScheme: "dark" });
  const page = await context.newPage();
  await page.goto(`${base}/start`, { waitUntil: "domcontentloaded" });
  await heading(page, "Enter the event code");
  await sleep(500);
  expect((await page.locator("[data-keypad]").count()) === 0, "the keypad is closed where there is a mouse");
  expect(await page.getByRole("button", { name: "Show the keypad" }).isVisible(), "Show the keypad is offered");
  await page.getByRole("button", { name: "Show the keypad" }).click();
  expect(await page.locator("[data-keypad]").isVisible(), "Show the keypad opens it");
  await page.reload({ waitUntil: "domcontentloaded" });
  const kept = await page.locator("[data-keypad]").waitFor({ timeout: 10000 }).then(() => true, () => false);
  expect(kept, "it stays open after a restart of the page");
  // The keyboard still types into the box with the keypad open, and a key
  // clicked on the keypad leaves the cursor in the box.
  await page.locator("#code").click();
  await page.keyboard.type(CODE.slice(0, 3).toLowerCase());
  await page.locator('[data-key="2"]').click();
  await page.keyboard.type(CODE.slice(4));
  expect((await page.locator("#code").inputValue()).toUpperCase() === CODE, "a keyboard and the keypad type into the same box", await page.locator("#code").inputValue());
  await page.getByRole("button", { name: "Hide the keypad" }).click();
  expect((await page.locator("[data-keypad]").count()) === 0, "Hide the keypad closes it");
  await page.keyboard.press("Enter");
  expect(await heading(page, "Which ring is this screen at?"), "Enter on the keyboard reaches the ring choice");
  await context.close();
}

console.log("\n== A phone");
{
  const context = await browser.newContext({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: "dark" });
  const page = await context.newPage();
  await page.goto(`${base}/start`, { waitUntil: "domcontentloaded" });
  await heading(page, "Enter the event code");
  await sleep(500);
  expect((await page.locator("[data-keypad]").count()) === 0 && (await page.getByRole("button", { name: "Show the keypad" }).count()) === 0, "no keypad on a phone, which has its own keyboard");
  expect((await page.locator("#code").getAttribute("inputmode")) === "text", "the box asks the phone for its keyboard");
  await context.close();
}

console.log("\n== A ring station, with 14 rings");
{
  const STATION_ADDRESS = "10.77.0.6";
  const beStation = () =>
    fetch(`${base}/api/station/poll`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Forwarded-For": STATION_ADDRESS },
      body: JSON.stringify({ id: "7".repeat(32), key: "8".repeat(64), name: "ring14", version: "0.4.0" }),
    });
  const grown = await fetch(`${base}/api/desk`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: origin, Cookie: organiser },
    body: JSON.stringify({ action: "updateSettings", ringCount: 14 }),
  });
  expect(grown.ok, "the event now has 14 rings", `${grown.status}`);
  // Every button and link in view, wholly on the screen.
  const offScreen = () =>
    [...document.querySelectorAll("main button, main a[href]")]
      .filter((el) => el.checkVisibility())
      .map((el) => ({ text: el.textContent.trim().slice(0, 30), r: el.getBoundingClientRect() }))
      .filter(({ r }) => r.top < -0.5 || r.left < -0.5 || r.bottom > innerHeight + 0.5 || r.right > innerWidth + 0.5)
      .map(({ text }) => text);
  for (const screen of SCREENS) {
    const label = `station ${screen.width}x${screen.height}`;
    await beStation();
    const context = await browser.newContext({
      viewport: { width: screen.width, height: screen.height },
      deviceScaleFactor: 1,
      colorScheme: "dark",
      reducedMotion: "reduce",
      hasTouch: true,
      extraHTTPHeaders: { "X-Forwarded-For": STATION_ADDRESS },
    });
    const page = await context.newPage();
    await page.goto(`${base}/start`, { waitUntil: "domcontentloaded" });
    await page.locator("[data-keypad]").waitFor({ timeout: 30000 });
    await page.locator("[data-station-settings]").waitFor({ timeout: 10000 }).catch(() => undefined);
    for (const character of "WRONG1") await page.locator(`[data-key="${character}"]`).tap();
    await page.locator('[data-key="continue"]').tap();
    await page.getByRole("alert").waitFor({ timeout: 10000 }).catch(() => undefined);
    await sleep(300);
    const wrong = await page.evaluate(measure);
    expect(fits(wrong, screen.height), `${label}: after a wrong code the page fits`, `content from ${Math.round(wrong.top)} to ${Math.round(wrong.bottom)}px`);
    const shown = async (locator) => (await locator.count()) > 0 && (await locator.first().isVisible());
    expect(await shown(page.locator("[data-station-settings]")), `${label}: Station settings shows`);
    expect(await shown(page.getByRole("button", { name: "Hide the keypad" })), `${label}: Hide the keypad shows`);
    const off = await page.evaluate(offScreen);
    expect(off.length === 0, `${label}: every button is on the screen after a wrong code`, off.join(", "));
    for (let i = 0; i < 6; i += 1) await page.locator('[data-key="delete"]').tap();
    for (const character of CODE) await page.locator(`[data-key="${character}"]`).tap();
    await page.locator('[data-key="continue"]').tap();
    await heading(page, "Which ring is this screen at?");
    await page.getByRole("button", { name: /^Ring 2$/ }).tap();
    await page.waitForURL(/\/ring\/2\/score$/, { timeout: 60000 }).catch(() => undefined);
    await page.goto(`${base}/start?change=1`, { waitUntil: "domcontentloaded" });
    await heading(page, "Which ring is this screen at?");
    await page.locator("[data-station-settings]").waitFor({ timeout: 10000 }).catch(() => undefined);
    await page.locator("[data-back-to-ring]").waitFor({ timeout: 10000 }).catch(() => undefined);
    await sleep(300);
    const rings = await page.evaluate(measure);
    expect(fits(rings, screen.height), `${label}: the choice of 14 rings fits, no scrolling`, `content from ${Math.round(rings.top)} to ${Math.round(rings.bottom)}px`);
    const offRings = await page.evaluate(offScreen);
    expect(offRings.length === 0, `${label}: every button is on the screen`, offRings.join(", "));
    expect(await shown(page.locator("[data-back-to-ring]")), `${label}: Back to ring 2 shows`);
    expect(await shown(page.locator("[data-station-settings]")), `${label}: Station settings shows`);
    const wrapped = await page.evaluate(() =>
      [...document.querySelectorAll("[data-ring-choice] button")]
        .filter((button) => /^Ring \d+$/.test(button.textContent.trim()))
        .filter((button) => {
          // The lines its words take (its icon is not counted).
          const walker = document.createTreeWalker(button, NodeFilter.SHOW_TEXT);
          const lines = new Set();
          for (let node = walker.nextNode(); node; node = walker.nextNode()) {
            if (!node.textContent.trim()) continue;
            const range = document.createRange();
            range.selectNodeContents(node);
            for (const r of range.getClientRects()) if (r.width > 1) lines.add(Math.round(r.top));
          }
          return lines.size > 1;
        })
        .map((button) => button.textContent.trim()),
    );
    expect(wrapped.length === 0, `${label}: every ring button's words are on one line`, wrapped.join(", "));
    const spilt = await page.evaluate(() => [...document.querySelectorAll("[data-ring-choice] button")].filter((button) => button.scrollWidth > button.clientWidth + 1).map((button) => button.textContent.trim()));
    expect(spilt.length === 0, `${label}: nothing spills out of its button`, spilt.join(", "));
    if (pictures) await page.screenshot({ path: path.join(OUT, `start-rings-14-${screen.tag}.png`), animations: "disabled", caret: "hide" });
    await context.close();
  }
}

await browser.close();
console.log(failures ? `\n${failures} check(s) failed.` : "\nAll checks passed.");
process.exit(failures ? 1 : 0);
