// Screenshots of every screen in realistic states, for a design review.
//
// It starts from a freshly started OpenRing with an EMPTY data folder, sets
// an event up through the app's own addresses (the way smoke-test.mjs does),
// and photographs each page at the sizes it is used at:
//
//   - setup, sign-in and start-up, before and after the event exists;
//   - every desk page, empty and then busy, at 1280 by 800 and 375 by 812;
//   - the scorekeeper in each state at 1280 by 800;
//   - the ring scoreboard in each state at 1920 by 1080 and 1280 by 720;
//   - the overview's pages and a scorecard with 3 rings and with 12 rings;
//   - the live page's tabs at 375 by 812 and 320 by 640;
//   - loading, offline and reconnecting states.
//
// The busy event: the made-up tournament over two days, about 40 more
// made-up fighters, a division's pools partly played, a single and a double
// elimination bracket partly played, sudden death, a medical hold, a final
// call, a gear check round, a withdrawal and overview screens told to show
// different things.
//
// Each picture is also checked for sideways scrolling, text smaller than
// docs/DESIGN.md allows for its setting, touch targets that are too small,
// text whose contrast is below WCAG AA, text cut off with no way to read
// it, em or en dashes, and console errors. The results go in checks.json
// beside the pictures, and index.md lists every picture.
//
// Run it only against a freshly started copy with an empty data folder. It
// refuses a server that is already set up. Never point it at a real event.
//
//   npm run screenshots                          (expects http://localhost:3400)
//   node scripts/screenshots.mjs http://localhost:3500
//
// It needs Playwright's Chromium once: npx playwright install chromium
import { chromium } from "playwright";
import { mkdirSync, writeFileSync, readdirSync, rmSync, statSync } from "node:fs";
import path from "node:path";

const base = (process.argv[2] ?? "http://localhost:3400").replace(/\/$/, "");
const origin = new URL(base).origin;
const OUT = path.resolve("docs/screenshots/review");
const EVENT = "Riverside Longsword Open";
const ORGANISER = "desk";
const PASSWORD = "screenshots-only-password";
const CODE = "HALL42";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const warnings = [];
const warn = (text) => {
  warnings.push(text);
  console.log(`WARN  ${text}`);
};

// ---------------------------------------------------------------------------
// Talking to the server, as smoke-test.mjs does
// ---------------------------------------------------------------------------

function jar() {
  const cookies = new Map();
  const call = async (pathname, body, extraHeaders = {}) => {
    const response = await fetch(base + pathname, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        Origin: origin,
        ...(cookies.size ? { Cookie: [...cookies].map(([name, value]) => `${name}=${value}`).join("; ") } : {}),
        ...extraHeaders,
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
    return { status: response.status, json, text, location: response.headers.get("location") };
  };
  call.cookies = () => [...cookies].map(([name, value]) => ({ name, value, url: base }));
  return call;
}

function must(r, label) {
  if (r.status >= 400) warn(`${label}: ${r.status} ${r.json?.error ?? r.json?.text ?? ""}`);
  return r;
}

const org = jar();
const desk = async () => (await org("/api/desk")).json;
const division = async (id) => (await org(`/api/desk/divisions/${id}`)).json;
const divisionAct = async (id, body, label) => must(await org(`/api/desk/divisions/${id}`, body), label ?? `${body.action} on ${id}`);
const deskAct = async (body, label) => must(await org("/api/desk", body), label ?? body.action);

// One screen per ring, as at a real event.
const ringJars = new Map();
async function ringDevice(number) {
  if (!ringJars.has(number)) {
    const device = jar();
    must(await device("/api/device/register", { code: CODE }), `ring ${number} enters the code`);
    must(await device("/api/device/claim", { role: "ring", ringNumber: number }), `ring ${number} is claimed`);
    ringJars.set(number, device);
  }
  return ringJars.get(number);
}

// A real ring screen asks the server for its ring every second or two, which
// is how the desk, the scoreboard and the overview know it is connected.
// These scripted screens do the same while the pictures are taken, so no
// screen shows "not connected" by mistake.
const overviewJars = {};
const keepAlive = setInterval(() => {
  for (const [number, device] of ringJars) void device(`/api/rings/${number}/score`).catch(() => undefined);
  for (const tv of Object.values(overviewJars)) void tv("/api/device/me").catch(() => undefined);
}, 1500);

let entryNumber = 0;
// One entry in a match record. "ago" puts it that many milliseconds in the
// past, so a clock started "ago" reads as running for that long.
const entry = (matchId, kind, extra = {}, ago = 0) => ({ id: `shot-${String(++entryNumber).padStart(5, "0")}`, matchId, kind, clockMs: 0, createdAt: Date.now() - ago, ...extra });

async function send(ringNumber, entries, label = `ring ${ringNumber}`) {
  const device = await ringDevice(ringNumber);
  const r = await device(`/api/rings/${ringNumber}/exchanges`, { sentAt: Date.now(), entries });
  const refused = (r.json?.results ?? []).filter((result) => result.status === "rejected");
  if (r.status >= 400 || refused.length) warn(`${label}: ${r.status} ${refused.map((result) => result.reason).join(" | ") || r.json?.error || ""}`);
  return r;
}

const other = (side) => (side === "red" ? "blue" : "red");

// A whole match at its ring: the winner lands three high hits, the other
// one low hit, which ends it on the 7 point lead. Then the result.
async function playMatch(ringNumber, matchId, winner = "red") {
  const loser = other(winner);
  const at = (clockMs) => 160000 - clockMs;
  return send(ringNumber, [
    entry(matchId, "clock_start", {}, at(0)),
    entry(matchId, "hit", { side: winner, categoryId: "high", clockMs: 9000 }, at(9000)),
    entry(matchId, "hit", { side: loser, categoryId: "low", clockMs: 21000 }, at(21000)),
    entry(matchId, "hit", { side: winner, categoryId: "high", clockMs: 38000 }, at(38000)),
    entry(matchId, "hit", { side: winner, categoryId: "high", clockMs: 52000 }, at(52000)),
    entry(matchId, "clock_stop", { clockMs: 52000 }, at(52000)),
    entry(matchId, "result", { clockMs: 52000 }, at(56000)),
  ], `play ${matchId} on ring ${ringNumber}`);
}

// The match a ring's screens show now, from the desk's list.
async function currentOn(ringNumber) {
  const ring = (await desk()).rings.find((item) => item.number === ringNumber);
  return ring?.matches.find((match) => match.status === "on now") ?? ring?.matches.find((match) => match.status === "next") ?? null;
}

// ---------------------------------------------------------------------------
// Browsers and pictures
// ---------------------------------------------------------------------------

const SIZES = {
  desk: { width: 1280, height: 800 },
  phone: { width: 375, height: 812, mobile: true },
  small: { width: 320, height: 640, mobile: true },
  ring: { width: 1280, height: 800 },
  tv: { width: 1920, height: 1080 },
  tv720: { width: 1280, height: 720 },
};
const SIZE_TAG = { desk: "1280", phone: "375", small: "320", ring: "1280", tv: "1080p", tv720: "720p" };

let browser;
const openPages = [];

// A page at a size, signed in as the given jars (the organiser, a ring
// screen or an overview screen), or as nobody.
async function openPage(sizeName, ...jars) {
  const size = SIZES[sizeName];
  const context = await browser.newContext({
    viewport: { width: size.width, height: size.height },
    deviceScaleFactor: 1,
    isMobile: Boolean(size.mobile),
    hasTouch: Boolean(size.mobile),
    colorScheme: "dark",
    reducedMotion: "reduce",
  });
  for (const signedIn of jars) await context.addCookies(signedIn.cookies());
  const page = await context.newPage();
  page.sizeName = sizeName;
  page.errors = [];
  page.on("console", (message) => {
    if (message.type() === "error") page.errors.push(message.text().slice(0, 300));
  });
  page.on("pageerror", (error) => page.errors.push(`page error: ${String(error.message ?? error).slice(0, 300)}`));
  openPages.push(page);
  return page;
}

async function go(page, address, settle = 1200) {
  try {
    await page.goto(base + address, { waitUntil: "domcontentloaded", timeout: 30000 });
  } catch (error) {
    warn(`could not open ${address}: ${error.message.split("\n")[0]}`);
  }
  await sleep(settle);
}

const SETTING = { desk: "desk", phone: "desk", small: "desk", ring: "ring", tv: "tv", tv720: "tv" };

// What each setting needs, from docs/DESIGN.md: the smallest text and the
// smallest touch target. TV text is sized to the screen: the caption step is
// min(1.5vw, 2.7vh).
function rulesFor(setting, size) {
  if (setting === "ring") return { setting, minFont: 18, minTarget: 56 };
  if (setting === "tv") return { setting, minFont: Math.min(size.width * 0.015, size.height * 0.027), minTarget: null };
  return { setting, minFont: 14, minTarget: 48 };
}

const shots = [];
const results = {};

// Takes one picture: <area>-<page>-<state>-<size>.png, checks the page, and
// notes it for index.md.
async function shoot(page, area, pageName, state, description, { fullPage = true, setting } = {}) {
  const size = SIZES[page.sizeName];
  const name = `${area}-${pageName}-${state}-${SIZE_TAG[page.sizeName]}`;
  const rules = rulesFor(setting ?? SETTING[page.sizeName], size);
  let found;
  try {
    found = await page.evaluate(runChecks, rules);
  } catch (error) {
    found = { error: error.message.split("\n")[0] };
  }
  found.consoleErrors = page.errors.splice(0);
  found.url = page.url().replace(base, "");
  found.setting = rules.setting;
  try {
    await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage, animations: "disabled", caret: "hide" });
  } catch (error) {
    warn(`picture ${name}: ${error.message.split("\n")[0]}`);
    return;
  }
  results[name] = found;
  shots.push({ name, area, description, size: `${size.width} by ${size.height}` });
  const count = ["smallText", "smallTargets", "lowContrast", "cutOff", "dashes", "consoleErrors"].reduce((sum, key) => sum + (found[key]?.length ?? 0), 0) + (found.overflowX ? 1 : 0);
  console.log(`shot  ${name}${count ? `  (${count} findings)` : ""}`);
}

// Runs inside the page. Everything it needs is passed in or defined here.
function runChecks({ minFont, minTarget }) {
  const LIMIT = 25;
  const out = { overflowX: null, smallText: [], smallTargets: [], lowContrast: [], cutOff: [], dashes: [] };
  const seen = { smallText: new Set(), smallTargets: new Set(), lowContrast: new Set(), cutOff: new Set(), dashes: new Set() };
  const push = (key, id, item) => {
    if (seen[key].has(id)) return;
    seen[key].add(id);
    if (out[key].length < LIMIT) out[key].push(item);
    else out[`${key}More`] = (out[`${key}More`] ?? 0) + 1;
  };
  const short = (text) => text.replace(/\s+/g, " ").trim().slice(0, 80);

  const doc = document.documentElement;
  const wide = Math.max(doc.scrollWidth, document.body?.scrollWidth ?? 0);
  if (wide > window.innerWidth + 1) out.overflowX = { scrollWidth: wide, viewport: window.innerWidth };

  const shown = (element) => {
    const box = element.getBoundingClientRect();
    if (box.width < 2 || box.height < 2) return false;
    for (let at = element; at; at = at.parentElement) {
      const style = getComputedStyle(at);
      if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0) return false;
      if (style.clip === "rect(0px, 0px, 0px, 0px)" || style.clipPath === "inset(50%)") return false;
    }
    return true;
  };

  const parse = (text) => {
    const match = text.match(/rgba?\(([^)]+)\)/);
    if (!match) return null;
    const parts = match[1].split(/[,\s/]+/).filter(Boolean).map(Number);
    return { r: parts[0], g: parts[1], b: parts[2], a: parts.length > 3 ? parts[3] : 1 };
  };
  const over = (top, under) => ({
    r: top.r * top.a + under.r * (1 - top.a),
    g: top.g * top.a + under.g * (1 - top.a),
    b: top.b * top.a + under.b * (1 - top.a),
    a: 1,
  });
  const luminance = ({ r, g, b }) => {
    const channel = (value) => {
      const v = value / 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
  };
  const ratio = (one, two) => {
    const [light, dark] = [luminance(one), luminance(two)].sort((x, y) => y - x);
    return (light + 0.05) / (dark + 0.05);
  };
  // The colour behind an element: its own and its ancestors' backgrounds,
  // laid over each other. Null when a picture or gradient is behind it.
  const background = (element) => {
    const layers = [];
    for (let at = element; at; at = at.parentElement) {
      const style = getComputedStyle(at);
      if (style.backgroundImage && style.backgroundImage !== "none") return null;
      const colour = parse(style.backgroundColor);
      if (colour && colour.a > 0) {
        layers.push(colour);
        if (colour.a >= 1) break;
      }
    }
    let result = { r: 10, g: 12, b: 16, a: 1 };
    for (const layer of layers.reverse()) result = over(layer, result);
    return result;
  };
  const opacityOf = (element) => {
    let value = 1;
    for (let at = element; at; at = at.parentElement) value *= Number(getComputedStyle(at).opacity);
    return value;
  };
  const titled = (element) => {
    for (let at = element, depth = 0; at && depth < 4; at = at.parentElement, depth++) {
      if (at.getAttribute("title") || at.getAttribute("aria-label")) return true;
    }
    return false;
  };

  // The en dash and the em dash, by code point, so this file has neither.
  const dashes = new RegExp(`[${String.fromCharCode(0x2013, 0x2014)}]`);
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const parents = new Set();
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.textContent.trim()) continue;
    const parent = node.parentElement;
    if (!parent || ["SCRIPT", "STYLE", "NOSCRIPT", "TITLE"].includes(parent.tagName)) continue;
    parents.add(parent);
    if (dashes.test(node.textContent) && shown(parent)) push("dashes", short(node.textContent), { text: short(node.textContent) });
  }
  for (const element of parents) {
    if (!shown(element)) continue;
    const style = getComputedStyle(element);
    const text = short([...element.childNodes].filter((child) => child.nodeType === 3).map((child) => child.textContent).join(" "));
    if (!text) continue;
    const size = parseFloat(style.fontSize);
    if (size < minFont - 0.5) push("smallText", `${text}|${size}`, { text, fontSize: Math.round(size * 10) / 10, min: Math.round(minFont * 10) / 10 });

    const behind = background(element);
    const colour = parse(style.color);
    if (behind && colour) {
      const alpha = colour.a * opacityOf(element);
      const seenColour = over({ ...colour, a: alpha }, behind);
      const value = ratio(seenColour, behind);
      const bold = Number(style.fontWeight) >= 700;
      const large = size >= 24 || (size >= 18.66 && bold);
      const needed = large ? 3 : 4.5;
      if (value < needed) push("lowContrast", `${text}|${value.toFixed(2)}`, { text, ratio: Math.round(value * 100) / 100, needed, fontSize: Math.round(size), colour: style.color, background: `rgb(${Math.round(behind.r)}, ${Math.round(behind.g)}, ${Math.round(behind.b)})` });
    }

    const clipped = ["hidden", "clip"].includes(style.overflowX) || style.textOverflow === "ellipsis";
    const clamped = style.webkitLineClamp && style.webkitLineClamp !== "none";
    if ((clipped && element.scrollWidth > element.clientWidth + 1) || (clamped && element.scrollHeight > element.clientHeight + 1)) {
      if (!titled(element)) push("cutOff", text, { text, shownWidth: element.clientWidth, fullWidth: element.scrollWidth });
    }
  }

  if (minTarget) {
    const targets = document.querySelectorAll("a[href], button, input:not([type=hidden]), select, textarea, summary, [role=button], [role=tab], [role=link]");
    for (const element of targets) {
      let box = element;
      if (element.matches("input[type=checkbox], input[type=radio]")) box = element.closest("label") ?? element;
      if (!shown(box)) continue;
      const rect = box.getBoundingClientRect();
      if (rect.height >= minTarget - 0.5 && rect.width >= minTarget - 0.5) continue;
      const style = getComputedStyle(element);
      const inline = style.display === "inline" && element.tagName === "A";
      const label = short(element.getAttribute("aria-label") || element.textContent || element.getAttribute("value") || element.getAttribute("placeholder") || element.tagName.toLowerCase());
      push("smallTargets", `${label}|${Math.round(rect.width)}x${Math.round(rect.height)}`, { label, width: Math.round(rect.width), height: Math.round(rect.height), min: minTarget, inline });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// The run
// ---------------------------------------------------------------------------

mkdirSync(OUT, { recursive: true });
for (const file of readdirSync(OUT)) if (file.endsWith(".png")) rmSync(path.join(OUT, file));

let r = await org("/");
if (!(r.status === 307 && (r.location ?? "").endsWith("/setup"))) {
  console.log(`${base} is already set up (or not answering). Start it with an empty data folder and run this again.`);
  process.exit(1);
}

browser = await chromium.launch();

// ---- Before the event exists ---------------------------------------------

console.log("\nBefore setup");
for (const size of ["phone", "desk"]) {
  const page = await openPage(size);
  await go(page, "/setup");
  await shoot(page, "setup", "setup", "empty", "The first-run setup form.");
}
{
  const page = await openPage("phone");
  await go(page, "/live", 2500);
  await shoot(page, "live", "now", "not-set-up", "The live page before the event is set up.");
  const tv = await openPage("tv");
  await go(tv, "/overview", 2500);
  await shoot(tv, "overview", "rings", "not-set-up", "The overview before the event is set up.", { fullPage: false });
  const board = await openPage("tv");
  await go(board, "/ring/1/board", 2500);
  await shoot(board, "board", "ring1", "not-set-up", "A ring scoreboard before the event is set up.", { fullPage: false });
}

must(await org("/api/setup", { eventName: EVENT, organiserName: ORGANISER, password: PASSWORD, eventCode: CODE, loadDemo: false }), "setup");

// ---- A fresh event, nothing added -----------------------------------------

console.log("\nA fresh event");
for (const size of ["phone", "desk"]) {
  const page = await openPage(size);
  await go(page, "/desk");
  await shoot(page, "signin", "signin", "empty", "The organiser sign-in page.");
  if (size === "phone") {
    await page.fill("#name", ORGANISER).catch(() => undefined);
    await page.fill("#password", "not-the-password").catch(() => undefined);
    await page.locator("button[type=submit]").click().catch(() => undefined);
    await sleep(1500);
    await shoot(page, "signin", "signin", "wrong-password", "Sign-in after a wrong password.");
  }
  const start = await openPage(size);
  await go(start, "/start");
  await shoot(start, "start", "code", "empty", "Start-up on a ring screen: enter the event code.");
}

const EMPTY_DESK = [
  ["/desk", "today", "Today on a fresh event."],
  ["/desk/rings", "rings", "Rings and screens with nothing joined."],
  ["/desk/matches", "matches", "Matches with none added."],
  ["/desk/check-in", "checkin", "Check-in with nobody entered."],
  ["/desk/planner", "planner", "The day planner with nothing to plan."],
  ["/desk/brackets", "brackets", "Pools and brackets with nothing drawn."],
  ["/desk/divisions", "divisions", "Divisions: only the starting Open division."],
  ["/desk/fighters", "fighters", "Fighters with nobody added."],
];
for (const size of ["desk", "phone"]) {
  const page = await openPage(size, org);
  for (const [address, name, description] of EMPTY_DESK) {
    await go(page, address);
    await shoot(page, "desk", name, "empty", description);
  }
}
// The starting Open division with nobody in it: its first step asks for
// people, never for a draw. Then the "Add a division" wizard, screen by
// screen, and Help.
{
  const OPEN = (await desk()).divisions.find((item) => item.name === "Open")?.id;
  for (const size of ["desk", "phone"]) {
    const page = await openPage(size, org);
    if (OPEN) {
      await go(page, `/desk/division/${OPEN}`, 1800);
      await shoot(page, "desk", "division-new", "empty", "A new division with nobody entered: the step tracker asks for people.");
    }
    await go(page, "/desk/divisions/new", 1800);
    await page.fill("[data-wizard-name]", "Women's longsword").catch(() => warn("no name box in the wizard"));
    for (let step = 1; step <= 6; step++) {
      await shoot(page, "desk", `wizard-step${step}`, "empty", `Add a division, step ${step} of 6.`);
      if (step < 6) {
        await page.locator("[data-wizard-next]").click().catch(() => warn(`no Next on wizard step ${step}`));
        await sleep(500);
      }
    }
    await go(page, "/desk/help");
    await shoot(page, "desk", "help", "empty", "How a tournament runs.");
    await go(page, "/desk/help/cards");
    await shoot(page, "desk", "role-cards", "empty", "The role cards, to print.");
    await page.context().close();
  }
}
{
  const page = await openPage("phone");
  await go(page, "/live", 2500);
  await shoot(page, "live", "now", "empty", "The live page on an event with no matches.");
  const tv = await openPage("tv");
  await go(tv, "/overview", 2500);
  await shoot(tv, "overview", "rings", "empty", "The overview on an event with no matches.", { fullPage: false });
  const board = await openPage("tv");
  await go(board, "/ring/1/board", 2500);
  await shoot(board, "board", "ring1", "no-matches", "A ring scoreboard with nothing to show.", { fullPage: false });
}

// ---- Building the busy event ----------------------------------------------

console.log("\nSetting the event up");
let data = (await deskAct({ action: "loadTwoDayDemo" })).json.data;
await deskAct({ action: "updateSettings", restSeconds: 0, overviewPageSeconds: 6 });
const ruleSetId = data.ruleSets.find((rules) => rules.name.startsWith("Priority"))?.id ?? data.ruleSets[0].id;
const otherRuleSetId = data.ruleSets.find((rules) => rules.id !== ruleSetId)?.id ?? ruleSetId;
const dayOne = data.days.list[0].id;
const SABRE = data.divisions.find((item) => item.name === "Open")?.id;
await divisionAct(SABRE, { action: "rename", name: "Open sabre" });
await divisionAct(SABRE, { action: "setFormat", format: "poolsThenElimination", advanceCount: 8 });
await deskAct({ action: "addDivision", name: "Rapier and dagger", ruleSetId, format: "eliminationOnly", dayId: dayOne });
await deskAct({ action: "addDivision", name: "Sword and buckler", ruleSetId, format: "poolsOnly", dayId: dayOne });
data = await desk();
const RAPIER = data.divisions.find((item) => item.name === "Rapier and dagger").id;
const BUCKLER = data.divisions.find((item) => item.name === "Sword and buckler").id;
const LONGSWORD = "demo-division";
await divisionAct(BUCKLER, { action: "setCheckIn", gearAtRing: "sticker" });

await deskAct({ action: "addMadeUpFighters", count: 18, divisionIds: [SABRE], ready: true });
await deskAct({ action: "addMadeUpFighters", count: 3, divisionIds: [SABRE, BUCKLER], ready: true });
await deskAct({ action: "addMadeUpFighters", count: 3, divisionIds: [SABRE], ready: false });
await deskAct({ action: "addMadeUpFighters", count: 8, divisionIds: [RAPIER], ready: true });
await deskAct({ action: "addMadeUpFighters", count: 6, divisionIds: [BUCKLER], ready: true });

// The made-up longsword division: everyone arrives, as in the walkthrough.
must(await org("/api/desk/check-in", { action: "checkIn", personId: "demo-fighter-8", checkedIn: true }), "check Oscar in");
must(await org("/api/desk/check-in", { action: "gear", personId: "demo-fighter-8", divisionId: LONGSWORD, status: "passed" }), "Oscar's gear");
must(await org("/api/desk/check-in", { action: "gear", personId: "demo-fighter-5", divisionId: LONGSWORD, status: "passed" }), "Rowan's gear");

// The guide: the organiser has ticked what it cannot see for itself.
await deskAct({ action: "guide", step: "divisions", change: "tick" });
await deskAct({ action: "guide", step: "days", change: "tick" });
await deskAct({ action: "guide", step: "rings", change: "tick" });
await deskAct({ action: "guide", step: "website", change: "skip" });
await deskAct({ action: "guide", step: "rehearsal", change: "tick" });

// Draws a division's pools and puts them on the given rings.
async function drawPools(id, poolCount, ringFor, drawNumber) {
  const shown = (await divisionAct(id, { action: "previewDraw", poolCount, drawNumber })).json.preview;
  const expect = shown.pools.map((pool) => pool.members.map((member) => member.id));
  await divisionAct(id, { action: "acceptDraw", poolCount, drawNumber, expect });
  for (let pool = 1; pool <= poolCount; pool++) await divisionAct(id, { action: "setPoolRing", poolNumber: pool, ringNumber: ringFor(pool) });
  await divisionAct(id, { action: "makePoolMatches" });
}

// Confirms who advances (settling ties by lots) on the given rings.
async function makeBracket(id, rings, closingRing) {
  let view = await division(id);
  if (view.advance?.openTies?.length) {
    await divisionAct(id, { action: "drawLots" });
    view = await division(id);
  }
  await divisionAct(id, { action: "setBracketRings", rings, closingRing });
  view = await division(id);
  await divisionAct(id, { action: "confirmAdvance", expect: view.advance.expect, rings, closingRing });
}

const unfinished = async (id) => (await division(id)).matches.filter((match) => match.status !== "finished");

// Longsword: pools on ring 1, filled in, then a bracket of four on ring 1.
await drawPools(LONGSWORD, 2, () => 1, 7);
await divisionAct(LONGSWORD, { action: "fillPool", poolNumber: 1 });
await divisionAct(LONGSWORD, { action: "fillPool", poolNumber: 2 });
await makeBracket(LONGSWORD, [1], 1);
const semis = (await unfinished(LONGSWORD)).filter((match) => match.stage === "Semi-final");
await playMatch(1, semis[0].id, "blue");
// The other semi-final is level at time and goes to sudden death.
const levelSemi = semis[1].id;
await send(1, [
  entry(levelSemi, "clock_start", {}, 200000),
  entry(levelSemi, "hit", { side: "red", categoryId: "low", clockMs: 14000 }, 186000),
  entry(levelSemi, "hit", { side: "blue", categoryId: "high", clockMs: 41000 }, 159000),
  entry(levelSemi, "hit", { side: "red", categoryId: "high", clockMs: 88000 }, 112000),
  entry(levelSemi, "hit", { side: "blue", categoryId: "low", clockMs: 102000 }, 98000),
  entry(levelSemi, "clock_stop", { clockMs: 120000 }, 80000),
  entry(levelSemi, "sudden_death_start", { clockMs: 120000 }, 45000),
  entry(levelSemi, "clock_start", { clockMs: 120000 }, 30000),
  entry(levelSemi, "double", { higher: "red", clockMs: 127000 }, 23000),
], "sudden death on ring 1");

// Open sabre: four pools on ring 2. Pool A played, pool B started.
await drawPools(SABRE, 4, () => 2, 11);
let sabreMatches = (await division(SABRE)).matches;
let played = 0;
for (const match of sabreMatches.filter((item) => item.stage === "Pool A")) await playMatch(2, match.id, played++ % 3 === 0 ? "blue" : "red");
for (const match of sabreMatches.filter((item) => item.stage === "Pool B").slice(0, 4)) await playMatch(2, match.id, played++ % 2 === 0 ? "blue" : "red");
// Someone in pool C is injured before fighting: their matches are forfeits.
const sabreView = await division(SABRE);
const poolC = sabreView.pools.find((pool) => pool.name?.endsWith("C") || pool.number === 3);
const leaving = poolC?.members?.[1]?.id ?? sabreView.people.find((person) => person.status !== "withdrawn")?.id;
await divisionAct(SABRE, { action: "withdraw", personId: leaving, reason: "injury", note: "Wrist, seen by first aid", pools: "forfeit" });
// The match on now at ring 2 is held for a medical check.
const onTwo = await currentOn(2);
if (onTwo) {
  await send(2, [
    entry(onTwo.id, "clock_start", {}, 80000),
    entry(onTwo.id, "hit", { side: "red", categoryId: "high", clockMs: 12000 }, 68000),
    entry(onTwo.id, "hit", { side: "blue", categoryId: "low", clockMs: 31000 }, 49000),
    entry(onTwo.id, "hit", { side: "blue", categoryId: "high", clockMs: 47000 }, 33000),
    entry(onTwo.id, "hold_start", { clockMs: 58000 }, 22000),
  ], "medical hold on ring 2");
} else warn("nothing on ring 2 for the medical hold");

// Rapier and dagger: double elimination on ring 3, the first round played
// and one losers match.
await divisionAct(RAPIER, { action: "setFormat", bracketType: "double" });
await makeBracket(RAPIER, [3], 3);
for (let turn = 0; turn < 5; turn++) {
  const next = (await unfinished(RAPIER))[0];
  if (!next) break;
  await playMatch(3, next.id, turn % 2 ? "blue" : "red");
}

// Sword and buckler checks the gear sticker at the ring: its pools go on
// ring 3 after the bracket, and the round is under way.
await drawPools(BUCKLER, 2, () => 3, 5);
const scoreThree = (await (await ringDevice(3))("/api/rings/3/score")).json;
const roundPeople = scoreThree.gearRound?.flatMap((round) => round.people) ?? [];
if (roundPeople.length < 6) warn(`the gear round on ring 3 has ${roundPeople.length} people`);
const gearEntries = roundPeople.slice(0, 5).map((person, index) => entry(person.matchId, "gear", { side: person.side, check: "sticker", passed: index !== 3 }));
await send(3, gearEntries, "gear stickers on ring 3");

// The overview screens around the hall, each told what to show.
for (const [key, view] of [
  ["everything", { show: "everything" }],
  ["rings", { show: "rings", rings: [1, 2] }],
  ["divisions", { show: "divisions", divisionIds: [SABRE] }],
  ["section", { show: "section", divisionId: RAPIER, section: "losers-whole" }],
]) {
  const tv = jar();
  must(await tv("/api/device/register", { code: CODE }), `overview ${key} enters the code`);
  must(await tv("/api/device/claim", { role: "overview" }), `overview ${key} is claimed`);
  const me = (await tv("/api/device/me")).json;
  await deskAct({ action: "setOverviewView", deviceId: me.device.id, view }, `overview ${key} told what to show`);
  overviewJars[key] = tv;
}

// A final call on ring 3, made again before each group of pictures so it
// is still counting down.
async function freshCall() {
  const match = await currentOn(3);
  if (!match) return warn("nothing on ring 3 for the final call");
  if (match.call) await send(3, [entry(match.id, "call_end")], "end the call");
  await send(3, [entry(match.id, "call_start", { side: "blue" }, 8000)], "final call on ring 3");
}

// ---- The busy event, three rings ------------------------------------------

console.log("\nThe busy event, three rings");
await freshCall();
const DESK = [
  ["/desk", "today", "Today: the guide, three rings, needs attention."],
  ["/desk/rings", "rings", "Rings and screens: ring tiles, screens and overview screens."],
  ["/desk/matches", "matches", "Matches: all rings."],
  ["/desk/matches?ring=2", "matches-ring2", "Matches: ring 2's list."],
  ["/desk/check-in", "checkin", "Check-in at the door."],
  ["/desk/check-in?show=gearToCheck", "checkin-gear", "Check-in filtered to gear to check."],
  ["/desk/planner", "planner", "The day planner with predicted bracket matches."],
  [`/desk/brackets?division=${SABRE}`, "brackets-pools", "Pools and brackets: Open sabre's pools part played."],
  [`/desk/brackets?division=${LONGSWORD}`, "brackets-single", "Pools and brackets: a single elimination bracket part played."],
  [`/desk/brackets?division=${RAPIER}`, "brackets-double", "Pools and brackets: a double elimination bracket part played."],
  ["/desk/divisions", "divisions", "Divisions on two days."],
  [`/desk/division/${SABRE}`, "division-pools", "A division page: pools part played, a withdrawal."],
  [`/desk/division/${LONGSWORD}`, "division-single", "A division page: single elimination, sudden death on."],
  [`/desk/division/${RAPIER}`, "division-double", "A division page: double elimination part played."],
  [`/desk/division/${BUCKLER}`, "division-gear", "A division page: gear sticker checked at the ring."],
  ["/desk/fighters", "fighters", "Fighters: about 50 people."],
  ["/desk/settings", "settings-event", "Settings: Event tab, with two days."],
  ["/desk/settings?tab=looks", "settings-looks", "Settings: Colours and logos."],
  ["/desk/settings?tab=rules", "settings-rules", "Settings: Rule sets."],
  ["/desk/settings?tab=website", "settings-website", "Settings: Website link, not set up."],
  ["/desk/settings?tab=backup", "settings-backup", "Settings: Backup."],
  ["/desk/settings?tab=try", "settings-try", "Settings: Try it."],
  ["/desk/settings?tab=updates", "settings-updates", "Settings: Updates."],
  [`/desk/rulesets/${ruleSetId}`, "ruleset", "A rule set in plain words."],
  [`/desk/rulesets/compare?a=${ruleSetId}&b=${otherRuleSetId}`, "ruleset-compare", "Two rule sets side by side."],
  ["/certificate", "certificate", "The certificate page for the secure address."],
];
for (const size of ["desk", "phone"]) {
  const page = await openPage(size, org);
  for (const [address, name, description] of DESK) {
    await go(page, address, name.startsWith("division") || name === "planner" ? 1800 : 1200);
    await shoot(page, address === "/certificate" ? "certificate" : "desk", name, "busy", description);
  }
  // The slow storage note on Today, as on a server running from a stick.
  await page.route("**/api/server-health", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ storage: "slow", writeMs: 180, stallMs: 900, pollMs: {} }) }));
  await go(page, "/desk", 2000);
  await shoot(page, "desk", "today", "slow-storage", "Today with the slow storage note.", { fullPage: false });
  await page.unroute("**/api/server-health");
  if (size === "phone") {
    await page.getByRole("button", { name: "Open the menu" }).click().catch(() => warn("no menu button"));
    await sleep(600);
    await shoot(page, "desk", "menu", "open", "The desk menu open on a phone.", { fullPage: false });
  }
}

// The live page.
await freshCall();
const starred = (await desk()).fighters.filter((fighter) => fighter.divisions.length > 0).slice(0, 3).map(({ id, name, club }) => ({ id, name, club }));
for (const size of ["phone", "small"]) {
  const page = await openPage(size);
  await page.addInitScript((stars) => {
    try {
      window.localStorage.setItem("openring.live.starred", stars);
    } catch {
      // A page that cannot keep stars shows none.
    }
  }, JSON.stringify(starred));
  for (const [tab, description] of [
    ["now", "Live page: Now, one card per ring."],
    ["next", "Live page: Next."],
    ["results", "Live page: Results."],
    ["brackets", "Live page: Brackets, every division."],
    ["my-fighters", "Live page: My fighters with three people starred."],
  ]) {
    await go(page, `/live#${tab}`, 2500);
    await shoot(page, "live", tab, "busy", description);
  }
  if (size === "phone") {
    await go(page, "/live#brackets", 2500);
    await page.getByRole("button", { name: /Rapier and dagger/ }).first().click().catch(() => warn("no Rapier and dagger button on the live page"));
    await sleep(1500);
    await shoot(page, "live", "brackets", "double-elimination", "Live page: a double elimination bracket.");
    await go(page, "/live#brackets", 2500);
    await page.getByRole("button", { name: /Open sabre/ }).first().click().catch(() => warn("no Open sabre button on the live page"));
    await sleep(1500);
    await shoot(page, "live", "brackets", "pools", "Live page: pool tables part played.");
    await go(page, "/live#results", 2500);
    await page.locator("main button, main a").filter({ hasText: /beat|won|forfeit/i }).first().click().catch(() => warn("no result to open on the live page"));
    await sleep(1500);
    await shoot(page, "live", "results", "scorecard", "Live page: a result's scorecard.", { fullPage: false });
  }
}

// The ring scoreboards and the scorekeepers, three rings.
await freshCall();
for (const size of ["tv", "tv720"]) {
  for (const [number, state, description] of [
    [1, "sudden-death", "Scoreboard: sudden death in a semi-final."],
    [2, "medical-hold", "Scoreboard: medical hold."],
    [3, "final-call", "Scoreboard: a final call counting down."],
  ]) {
    const page = await openPage(size);
    await go(page, `/ring/${number}/board`, 2500);
    await shoot(page, "board", `ring${number}`, state, description, { fullPage: false });
    await page.context().close();
  }
}
for (const [number, state, description] of [
  [1, "sudden-death", "Scorekeeper: sudden death."],
  [2, "medical-hold", "Scorekeeper: medical hold."],
  [3, "final-call", "Scorekeeper: a final call, with the gear check round open."],
]) {
  const page = await openPage("ring", await ringDevice(number));
  await go(page, `/ring/${number}/score`, 2500);
  await shoot(page, "scorekeeper", `ring${number}`, state, description);
  if (number === 3) {
    await page.getByRole("button", { name: /open the gear check list/i }).first().click().catch(() => undefined);
    await sleep(800);
    await shoot(page, "scorekeeper", "ring3", "gear-round", "Scorekeeper: the gear check round list.");
  }
  await page.context().close();
}

// The overview with three rings: every page it turns to, then a scorecard.
async function overviewPages(label, sizes, jarFor = null) {
  const pages = [];
  for (const size of sizes) {
    const page = await openPage(size, ...(jarFor ? [jarFor] : []));
    await go(page, "/overview", 2500);
    pages.push(page);
  }
  const done = new Set();
  const deadline = Date.now() + 90000;
  while (Date.now() < deadline) {
    const where = await pages[0].evaluate(() => document.querySelector("header [aria-label^='Page ']")?.getAttribute("aria-label") ?? "Page 1 of 1");
    const [, at, of] = where.match(/Page (\d+) of (\d+)/) ?? [null, "1", "1"];
    if (!done.has(at)) {
      done.add(at);
      for (const page of pages) await shoot(page, "overview", `${label}-page${at}`, "busy", `Overview (${label}): page ${at} of ${of}.`, { fullPage: false });
    }
    if (done.size >= Number(of)) break;
    await sleep(700);
  }
  return pages;
}

await freshCall();
const threeRingPages = await overviewPages("3rings", ["tv", "tv720"]);
for (const [key, description] of [
  ["rings", "rings 1 and 2 only"],
  ["divisions", "Open sabre only"],
  ["section", "the rapier losers bracket all the time"],
]) {
  const page = await openPage("tv", overviewJars[key]);
  await go(page, "/overview", 5000);
  await shoot(page, "overview", `view-${key}`, "busy", `An overview screen told to show ${description}.`, { fullPage: false });
  await page.context().close();
}
// The sudden death ends with a clean hit: every overview pops the scorecard.
await send(1, [
  entry(levelSemi, "hit", { side: "blue", categoryId: "high", clockMs: 133000 }),
  entry(levelSemi, "clock_stop", { clockMs: 133000 }),
  entry(levelSemi, "result", { clockMs: 133000 }),
], "sudden death decided");
await sleep(2200);
for (const page of threeRingPages) await shoot(page, "overview", "3rings-scorecard", "sudden-death", "Overview: a scorecard pops up for a sudden death result.", { fullPage: false });
for (const page of threeRingPages) await page.context().close();

// Start-up on a ring screen with three rings.
for (const size of ["phone", "desk"]) {
  const page = await openPage(size);
  await go(page, "/start");
  await page.fill("#code", CODE).catch(() => warn("no code box on start-up"));
  await page.locator("button[type=submit]").click().catch(() => undefined);
  await sleep(1800);
  await shoot(page, "start", "rings", "3rings", "Start-up: choose a ring, three rings.");
  await page.context().close();
}

// ---- Twelve rings -----------------------------------------------------------

console.log("\nTwelve rings");
await deskAct({ action: "updateSettings", ringCount: 12 });
await deskAct({ action: "addDivision", name: "Messer", ruleSetId, format: "poolsOnly", dayId: dayOne });
data = await desk();
const MESSER = data.divisions.find((item) => item.name === "Messer").id;
await divisionAct(MESSER, { action: "setCheckIn", gearAtRing: "full" });
await deskAct({ action: "addMadeUpFighters", count: 6, divisionIds: [MESSER], ready: true });
await drawPools(MESSER, 1, () => 4, 3);

// People free to fight now in a division: not withdrawn, not on now.
data = await desk();
const busyNames = new Set(data.rings.flatMap((ring) => ring.matches.filter((match) => match.status === "on now").flatMap((match) => [match.red, match.blue])));
const freeIn = (name) => data.fighters.filter((fighter) => fighter.divisions.includes(name) && fighter.withdrawn.length === 0 && fighter.checkedIn && !busyNames.has(fighter.name)).map((fighter) => fighter.id);
const free = { [SABRE]: freeIn("Open sabre"), [RAPIER]: freeIn("Rapier and dagger") };
const nextFree = (divisionId) => free[divisionId].shift();
async function addMatch(ringNumber, divisionId, redFighterId = nextFree(divisionId), blueFighterId = nextFree(divisionId)) {
  const after = (await deskAct({ action: "addMatch", ringNumber, eventId: divisionId, redFighterId, blueFighterId }, `add a match on ring ${ringNumber}`)).json.data;
  return after?.rings.find((ring) => ring.number === ringNumber)?.matches.at(-1)?.id;
}
const heldOnTwo = data.fighters.find((fighter) => fighter.name === onTwo?.red);
await addMatch(5, SABRE, heldOnTwo?.id);
const timeUp = await addMatch(6, SABRE);
const ringSeven = await addMatch(7, SABRE);
await addMatch(7, SABRE);
const ringEight = await addMatch(8, SABRE);
await addMatch(8, SABRE);
await addMatch(9, RAPIER);
await addMatch(9, RAPIER);
await addMatch(10, RAPIER);
const ringEleven = await addMatch(11, SABRE);

// Ring 6: time is up, red ahead, not confirmed yet.
await send(6, [
  entry(timeUp, "clock_start", {}, 140000),
  entry(timeUp, "hit", { side: "red", categoryId: "high", clockMs: 20000 }, 120000),
  entry(timeUp, "hit", { side: "blue", categoryId: "high", clockMs: 47000 }, 93000),
  entry(timeUp, "hit", { side: "red", categoryId: "low", clockMs: 99000 }, 41000),
  entry(timeUp, "clock_stop", { clockMs: 120000 }, 20000),
]);
// Ring 7: a match under way, to be confirmed while the pictures are taken.
await send(7, [
  entry(ringSeven, "clock_start", {}, 70000),
  entry(ringSeven, "hit", { side: "blue", categoryId: "high", clockMs: 10000 }, 60000),
  entry(ringSeven, "hit", { side: "blue", categoryId: "high", clockMs: 33000 }, 37000),
  entry(ringSeven, "hit", { side: "red", categoryId: "low", clockMs: 51000 }, 19000),
  entry(ringSeven, "hit", { side: "blue", categoryId: "high", clockMs: 66000 }, 4000),
  entry(ringSeven, "clock_stop", { clockMs: 66000 }, 4000),
]);
// Ring 8: a match under way. Its clock is stopped between groups of
// pictures and run during them, so it never runs out while they are taken.
await send(8, [
  entry(ringEight, "clock_start", {}, 48000),
  entry(ringEight, "hit", { side: "red", categoryId: "high", clockMs: 9000 }, 39000),
  entry(ringEight, "hit", { side: "blue", categoryId: "low", clockMs: 22000 }, 26000),
  entry(ringEight, "hit", { side: "red", categoryId: "low", clockMs: 35000 }, 13000),
  entry(ringEight, "clock_stop", { clockMs: 48000 }),
]);
let ringEightClock = 48000;
let ringEightFrom = null;
async function runRingEight() {
  ringEightFrom = Date.now();
  await send(8, [entry(ringEight, "clock_start", { clockMs: ringEightClock })], "ring 8 clock runs");
}
async function stopRingEight() {
  if (ringEightFrom === null) return;
  ringEightClock = Math.min(110000, ringEightClock + (Date.now() - ringEightFrom));
  ringEightFrom = null;
  await send(8, [entry(ringEight, "clock_stop", { clockMs: ringEightClock })], "ring 8 clock stops");
}
// Ring 11: the rules have ended it, the table has not confirmed.
await send(11, [
  entry(ringEleven, "clock_start", {}, 60000),
  entry(ringEleven, "hit", { side: "red", categoryId: "high", clockMs: 12000 }, 48000),
  entry(ringEleven, "hit", { side: "red", categoryId: "high", clockMs: 30000 }, 30000),
  entry(ringEleven, "hit", { side: "red", categoryId: "high", clockMs: 47000 }, 13000),
  entry(ringEleven, "clock_stop", { clockMs: 47000 }, 12000),
]);
// Ring screens joined for the rings that have one.
for (const number of [4, 5, 9, 12]) await ringDevice(number);
// Rest between fights back on, as a real event has it.
await deskAct({ action: "updateSettings", restSeconds: 300 });

await freshCall();
for (const size of ["desk", "phone"]) {
  const page = await openPage(size, org);
  for (const [address, name, description] of [
    ["/desk", "today", "Today with twelve rings."],
    ["/desk/rings", "rings", "Rings and screens with twelve rings."],
    ["/desk/matches", "matches", "Matches: all twelve rings."],
    ["/desk/planner", "planner", "The day planner with twelve rings."],
  ]) {
    await go(page, address, 1800);
    await shoot(page, "desk", name, "12rings", description);
  }
  await page.context().close();
}

// Scoreboards on rings 4 to 12, each in its own state.
for (const size of ["tv", "tv720"]) {
  for (const [number, state, description] of [
    [4, "gear-check", "Scoreboard: gear check before the first match."],
    [5, "waiting-for", "Scoreboard: waiting for a fighter on another ring."],
    [6, "time-up", "Scoreboard: time is up, not confirmed."],
    [8, "live", "Scoreboard: a match under way."],
    [9, "get-ready", "Scoreboard: the next pair, get ready."],
    [11, "match-over", "Scoreboard: the rules ended it, waiting for the table."],
    [12, "no-matches", "Scoreboard: no matches on this ring."],
  ]) {
    const page = await openPage(size);
    if (number === 8) await runRingEight();
    await go(page, `/ring/${number}/board`, 2500);
    await shoot(page, "board", `ring${number}`, state, description, { fullPage: false });
    if (number === 8) await stopRingEight();
    await page.context().close();
  }
  // Reconnecting: the board loses the server.
  if (size === "tv") {
    const page = await openPage(size);
    await go(page, "/ring/8/board", 2500);
    await page.context().setOffline(true);
    await sleep(9000);
    await shoot(page, "board", "ring8", "reconnecting", "Scoreboard: the server cannot be reached.", { fullPage: false });
    await page.context().close();
  }
}
// The splash just after a screen claims ring 10.
for (const size of ["tv", "tv720"]) {
  const page = await openPage(size);
  await go(page, "/ring/10/board", 1500);
  if (size === "tv") await ringDevice(10);
  await sleep(1800);
  await shoot(page, "board", "ring10", "splash", "Scoreboard: the ring number just after a screen claims the ring.", { fullPage: false });
  await page.context().close();
}

// Scorekeepers on rings 4 to 12.
for (const [number, state, description] of [
  [4, "gear-round-full", "Scorekeeper: full gear check round, nobody checked yet."],
  [5, "waiting-for", "Scorekeeper: nothing on this ring can start yet."],
  [6, "time-up", "Scorekeeper: time is up, red ahead."],
  [9, "ready", "Scorekeeper: ready to start."],
  [11, "match-over", "Scorekeeper: the rules ended it, confirm the result."],
  [12, "no-matches", "Scorekeeper: no more matches on this ring."],
]) {
  const page = await openPage("ring", await ringDevice(number));
  await go(page, `/ring/${number}/score`, 2500);
  await shoot(page, "scorekeeper", `ring${number}`, state, description);
  if (number === 6) {
    await page.getByRole("button", { name: "Adjust clock" }).click().catch(() => warn("no Adjust clock button"));
    await sleep(700);
    await shoot(page, "scorekeeper", "ring6", "adjust-clock", "Scorekeeper: adjusting the clock.");
    await page.keyboard.press("Escape").catch(() => undefined);
    await go(page, `/ring/${number}/score`, 2000);
  }
  if (number === 6 || number === 11) {
    await page.getByRole("button", { name: "Confirm result" }).first().click().catch(() => warn(`no Confirm result on ring ${number}`));
    await sleep(700);
    await shoot(page, "scorekeeper", `ring${number}`, "confirm-result", "Scorekeeper: confirm the result step.");
  }
  if (number === 4) {
    await page.getByText("The checklist for each fighter").first().click().catch(() => warn("no checklist on ring 4"));
    await sleep(700);
    await shoot(page, "scorekeeper", "ring4", "gear-checklist", "Scorekeeper: the gear checklist opened in the round.");
  }
  await page.context().close();
}
{
  // Loading: the first answer never comes.
  const page = await openPage("ring", await ringDevice(9));
  await page.route("**/api/rings/9/score**", () => undefined);
  await go(page, "/ring/9/score", 1500);
  await shoot(page, "scorekeeper", "ring9", "loading", "Scorekeeper: loading the ring.");
  await page.context().close();
}
{
  // Ring 8: live, a hit chosen, the points checked, then offline.
  const page = await openPage("ring", await ringDevice(8));
  await runRingEight();
  await go(page, "/ring/8/score", 2500);
  await shoot(page, "scorekeeper", "ring8", "live", "Scorekeeper: a match under way.");
  await page.getByRole("button", { name: /Red scored/ }).first().click().catch(() => warn("no Red scored button"));
  await sleep(600);
  await shoot(page, "scorekeeper", "ring8", "which-call", "Scorekeeper: which call did the referee make?");
  await page.locator("button").filter({ hasText: /^High/ }).first().click().catch(() => warn("no High button"));
  await sleep(600);
  await shoot(page, "scorekeeper", "ring8", "confirm", "Scorekeeper: check the points and confirm.");
  await page.getByRole("button", { name: /^Confirm/ }).first().click().catch(() => warn("no Confirm button"));
  await sleep(1500);
  await page.context().setOffline(true);
  await page.getByRole("button", { name: /Blue scored/ }).first().click().catch(() => undefined);
  await sleep(400);
  await page.locator("button").filter({ hasText: /^Low/ }).first().click().catch(() => undefined);
  await sleep(400);
  await page.getByRole("button", { name: /^Confirm/ }).first().click().catch(() => undefined);
  await sleep(9000);
  await shoot(page, "scorekeeper", "ring8", "offline", "Scorekeeper: offline with an entry waiting to send.");
  await page.context().setOffline(false);
  await sleep(4000);
  await page.context().close();
  await stopRingEight();
}

// The overview with twelve rings, then a result on ring 7 pops a scorecard
// and the ring's board shows the winner.
await freshCall();
await runRingEight();
const stopLater = setTimeout(() => void stopRingEight(), 20000);
const twelvePages = await overviewPages("12rings", ["tv", "tv720"]);
clearTimeout(stopLater);
await stopRingEight();
const winnerBoards = [];
for (const size of ["tv", "tv720"]) {
  const page = await openPage(size);
  await go(page, "/ring/7/board", 2500);
  winnerBoards.push(page);
}
await send(7, [entry(ringSeven, "result", { clockMs: 66000 })], "confirm ring 7");
await sleep(1800);
for (const page of winnerBoards) await shoot(page, "board", "ring7", "winner", "Scoreboard: the winner just after the result is confirmed.", { fullPage: false });
for (const page of twelvePages) await shoot(page, "overview", "12rings-scorecard", "result", "Overview with twelve rings: a scorecard pops up.", { fullPage: false });
for (const page of [...winnerBoards, ...twelvePages]) await page.context().close();
{
  const page = await openPage("tv");
  await go(page, "/overview", 3000);
  await page.context().setOffline(true);
  await sleep(10000);
  await shoot(page, "overview", "12rings", "reconnecting", "Overview: the server cannot be reached.", { fullPage: false });
  await page.context().close();
}
{
  const page = await openPage("tv");
  await page.route("**/api/live**", () => undefined);
  await go(page, "/overview", 1500);
  await shoot(page, "overview", "rings", "loading", "Overview: before the first answer.", { fullPage: false });
  await page.context().close();
}

// The live page with twelve rings, loading and offline.
for (const size of ["phone", "small"]) {
  const page = await openPage(size);
  await go(page, "/live#now", 2500);
  await shoot(page, "live", "now", "12rings", "Live page: Now with twelve rings.");
  await page.context().close();
}
{
  const page = await openPage("phone");
  await page.route("**/api/live**", () => undefined);
  await go(page, "/live#now", 1500);
  await shoot(page, "live", "now", "loading", "Live page: before the first answer.", { fullPage: false });
  await page.context().close();
  const offline = await openPage("phone");
  await go(offline, "/live#now", 2500);
  await offline.context().setOffline(true);
  await sleep(25000);
  await shoot(offline, "live", "now", "offline", "Live page: the server cannot be reached.", { fullPage: false });
  await offline.context().close();
}
{
  const board = await openPage("tv");
  await board.route("**/api/rings/9/board**", () => undefined);
  await go(board, "/ring/9/board", 1500);
  await shoot(board, "board", "ring9", "loading", "Scoreboard: before the first answer.", { fullPage: false });
  await board.context().close();
}

// Start-up with twelve rings.
for (const size of ["phone", "desk"]) {
  const page = await openPage(size);
  await go(page, "/start");
  await page.fill("#code", CODE).catch(() => warn("no code box on start-up"));
  await page.locator("button[type=submit]").click().catch(() => undefined);
  await sleep(1800);
  await shoot(page, "start", "rings", "12rings", "Start-up: choose a ring, twelve rings.");
  await page.context().close();
}

// A big division: 64 people in 8 pools of 8 with the matches on the rings,
// made through the wizard's API, to check the division page stays short.
{
  const made = await deskAct({
    action: "createDivision",
    name: "Big longsword",
    dayId: null,
    ruleSetId,
    recordingLevel: null,
    format: "poolsThenElimination",
    bracketType: "single",
    bronzeMatch: true,
    bracketReset: true,
    advanceMode: "overall",
    advanceCount: 16,
    poolSize: 8,
    gear: "table",
  });
  const BIG = made.json.created;
  await deskAct({ action: "addMadeUpFighters", count: 64, divisionIds: [BIG], ready: true });
  await drawPools(BIG, 8, (pool) => ((pool - 1) % 3) + 1, 640064);
  for (const size of ["desk", "phone"]) {
    const page = await openPage(size, org);
    await go(page, `/desk/division/${BIG}`, 2500);
    const height = await page.evaluate(() => document.scrollingElement.scrollHeight);
    console.log(`height  division with 64 people in 8 pools, ${size}: ${height}px`);
    await shoot(page, "desk", "division-64", "busy", `A division of 64 people in 8 pools of 8 (${height}px tall).`);
    await page.locator("[data-pool='3'] button[aria-expanded]").first().click().catch(() => warn("no pool card to open"));
    await sleep(600);
    await shoot(page, "desk", "division-64", "pool-open", "The same division with Pool C opened, Move on each row.");
    await page.context().close();
  }
}

await browser.close();
clearInterval(keepAlive);

// ---------------------------------------------------------------------------
// What was found
// ---------------------------------------------------------------------------

// The pictures kept in git stay under a size budget: the largest are left
// out (listed in .gitignore beside them) until the rest fit. Every picture
// is still taken and listed in index.md.
const BUDGET_BYTES = 38 * 1024 * 1024;
const sized = shots.map((shot) => ({ shot, bytes: statSync(path.join(OUT, `${shot.name}.png`)).size })).sort((a, b) => b.bytes - a.bytes);
let total = sized.reduce((sum, item) => sum + item.bytes, 0);
const localOnly = new Set();
for (const item of sized) {
  if (total <= BUDGET_BYTES) break;
  localOnly.add(item.shot.name);
  total -= item.bytes;
}
writeFileSync(
  path.join(OUT, ".gitignore"),
  ["# Written by scripts/screenshots.mjs: the largest pictures, kept out of git to stay under the size budget.", ...[...localOnly].sort().map((name) => `${name}.png`), ""].join("\n"),
);

const KEYS = ["overflowX", "smallText", "smallTargets", "lowContrast", "cutOff", "dashes", "consoleErrors"];
const totals = Object.fromEntries(KEYS.map((key) => [key, 0]));
const pagesWith = Object.fromEntries(KEYS.map((key) => [key, 0]));
for (const found of Object.values(results)) {
  for (const key of KEYS) {
    const count = key === "overflowX" ? (found.overflowX ? 1 : 0) : (found[key]?.length ?? 0) + (found[`${key}More`] ?? 0);
    totals[key] += count;
    if (count) pagesWith[key]++;
  }
}
writeFileSync(
  path.join(OUT, "checks.json"),
  JSON.stringify(
    {
      about:
        "Automatic checks from scripts/screenshots.mjs. smallText: text under the docs/DESIGN.md minimum for the setting (desk 14px, ring table 18px, TV min(1.5vw, 2.7vh)). smallTargets: interactive things under 48px (56px on the ring table) in either direction; inline marks a link inside a sentence. lowContrast: text below WCAG AA (4.5, or 3 for large text) against the background worked out from computed styles. cutOff: text clipped or ellipsed with no title or label to read it. dashes: em or en dashes in visible text.",
      base,
      takenAt: new Date().toISOString(),
      pictures: shots.length,
      totals,
      picturesWith: pagesWith,
      warnings,
      pages: results,
    },
    null,
    2,
  ) + "\n",
);

const AREAS = { setup: "Setup", signin: "Sign-in", start: "Start-up", desk: "Organiser desk", certificate: "Certificate", scorekeeper: "Scorekeeper", board: "Ring scoreboard", overview: "Overview", live: "Live page" };
const lines = [
  "# Screenshots for the design review",
  "",
  "Taken by `scripts/screenshots.mjs` (`npm run screenshots`) from a fresh server with made-up data. Names are `<area>-<page>-<state>-<size>.png`. The automatic checks for each picture are in [checks.json](checks.json).",
  "",
];
for (const [area, title] of Object.entries(AREAS)) {
  const inArea = shots.filter((shot) => shot.area === area);
  if (!inArea.length) continue;
  lines.push(`## ${title}`, "");
  for (const shot of inArea) {
    lines.push(
      localOnly.has(shot.name)
        ? `- ${shot.name}.png: ${shot.description} ${shot.size}. Kept local only (too large for git): run the script to make it.`
        : `- [${shot.name}.png](${shot.name}.png): ${shot.description} ${shot.size}.`,
    );
  }
  lines.push("");
}
writeFileSync(path.join(OUT, "index.md"), lines.join("\n"));

console.log(`\n${shots.length} pictures in ${OUT}`);
console.log(`Checks: ${KEYS.map((key) => `${key} ${totals[key]} (on ${pagesWith[key]} pictures)`).join(", ")}`);
if (warnings.length) console.log(`${warnings.length} warnings, listed in checks.json`);
