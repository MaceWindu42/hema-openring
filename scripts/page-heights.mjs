// How long the desk's pages are on a big event, in pixels, at 1280 by 800
// and at 375 by 812. For checking that a page with a hundred people and a
// few hundred matches stays a few screens long.
//
// It builds the big event itself, through the app's own addresses: the
// made-up tournament, about 100 more made-up fighters (some not checked
// in yet), the starting "Open" division with 40 people drawn into 2
// pools of 20 on 3 rings, which makes about 380 waiting pool matches, and
// a "Big pools" division with 64 people in 8 pools of 8.
//
// Run it only against a freshly started copy with an EMPTY data folder.
// Never point it at a real event.
//
//   node scripts/page-heights.mjs http://localhost:3402
//
// It needs Playwright's Chromium once: npx playwright install chromium
import { chromium } from "playwright";

const base = (process.argv[2] ?? "http://localhost:3400").replace(/\/$/, "");
const origin = new URL(base).origin;
const ORGANISER = "desk";
const PASSWORD = "page-heights-only-password";
const CODE = "HALL42";

const cookies = new Map();
async function call(pathname, body) {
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
    json = { text: text.slice(0, 200) };
  }
  if (response.status >= 400) console.log(`WARN ${pathname} ${body?.action ?? ""}: ${response.status} ${json?.error ?? json?.text ?? ""}`);
  return json;
}

const setup = await call("/api/setup", { eventName: "Page height test", organiserName: ORGANISER, password: PASSWORD, eventCode: CODE, loadDemo: true });
if (setup?.error) await call("/api/auth/sign-in", { name: ORGANISER, password: PASSWORD });

let data = await call("/api/desk");
const open = data.divisions.find((division) => division.name === "Open");
const others = data.divisions.filter((division) => division.id !== open.id).map((division) => division.id);
await call("/api/desk", { action: "updateSettings", restSeconds: 0 });

if (!data.divisions.some((division) => division.started && division.id === open.id)) {
  // 40 in Open, as on the owner's server, 2 of them not here yet.
  await call("/api/desk", { action: "addMadeUpFighters", count: 38, divisionIds: [open.id], ready: true });
  await call("/api/desk", { action: "addMadeUpFighters", count: 2, divisionIds: [open.id], ready: false });
  // About 50 more in the made-up divisions, a third of them not here yet.
  await call("/api/desk", { action: "addMadeUpFighters", count: 34, divisionIds: others, ready: true });
  await call("/api/desk", { action: "addMadeUpFighters", count: 16, divisionIds: [others[0]], ready: false });
  // Open's draw takes everyone entered, so all 40 are in 2 pools of 20.
  await call(`/api/desk/divisions/${open.id}`, { action: "setCheckIn", drawNeedsCheckIn: false });
  const preview = (await call(`/api/desk/divisions/${open.id}`, { action: "previewDraw", poolCount: 2, drawNumber: 4242 })).preview;
  await call(`/api/desk/divisions/${open.id}`, {
    action: "acceptDraw",
    poolCount: 2,
    drawNumber: 4242,
    expect: preview.pools.map((pool) => pool.members.map((member) => member.id)),
  });
  await call(`/api/desk/divisions/${open.id}`, { action: "setPoolRing", poolNumber: 1, ringNumber: 2 });
  await call(`/api/desk/divisions/${open.id}`, { action: "setPoolRing", poolNumber: 2, ringNumber: 3 });
  await call(`/api/desk/divisions/${open.id}`, { action: "makePoolMatches" });
}

// A bigger division: 64 people in 8 pools of 8, drawn and on the rings.
if (!data.divisions.some((division) => division.name === "Big pools")) {
  const ruleSetId = data.ruleSets[0].id;
  await call("/api/desk", { action: "addDivision", name: "Big pools", ruleSetId });
  const big = (await call("/api/desk")).divisions.find((division) => division.name === "Big pools");
  await call("/api/desk", { action: "addMadeUpFighters", count: 64, divisionIds: [big.id], ready: true });
  const preview = (await call(`/api/desk/divisions/${big.id}`, { action: "previewDraw", poolCount: 8, drawNumber: 6464 })).preview;
  await call(`/api/desk/divisions/${big.id}`, {
    action: "acceptDraw",
    poolCount: 8,
    drawNumber: 6464,
    expect: preview.pools.map((pool) => pool.members.map((member) => member.id)),
  });
  for (let pool = 1; pool <= 8; pool++) await call(`/api/desk/divisions/${big.id}`, { action: "setPoolRing", poolNumber: pool, ringNumber: ((pool - 1) % 3) + 1 });
  await call(`/api/desk/divisions/${big.id}`, { action: "makePoolMatches" });
}

data = await call("/api/desk");
const waiting = data.rings.reduce((sum, ring) => sum + ring.status.waiting, 0);
console.log(`People: ${data.fighters.length}. Waiting matches: ${waiting}.`);

const pages = [
  "/desk",
  "/desk/planner",
  "/desk/check-in",
  "/desk/fighters",
  "/desk/matches",
  "/desk/matches?ring=2",
  "/desk/brackets",
  `/desk/brackets?division=${open.id}`,
  "/desk/divisions",
  ...data.divisions.map((division) => `/desk/division/${division.id}`)];
const names = {
  ...Object.fromEntries(data.divisions.map((division) => [`/desk/division/${division.id}`, `division ${division.name}`])),
  [`/desk/brackets?division=${open.id}`]: "/desk/brackets (Open)",
};

const browser = await chromium.launch();
const sizes = [
  { name: "1280x800", width: 1280, height: 800 },
  { name: "375x812", width: 375, height: 812, mobile: true },
];
const rows = [];
for (const size of sizes) {
  const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, isMobile: Boolean(size.mobile), hasTouch: Boolean(size.mobile), reducedMotion: "reduce" });
  await context.addCookies([...cookies].map(([name, value]) => ({ name, value, url: base })));
  const page = await context.newPage();
  for (const address of pages) {
    await page.goto(base + address, { waitUntil: "networkidle", timeout: 120_000 }).catch(() => undefined);
    await page.waitForTimeout(800);
    // A development server may reload the page while it compiles: try again.
    let measured = null;
    for (let attempt = 0; attempt < 3 && measured === null; attempt++) {
      measured = await page
        .evaluate(() => ({ height: document.scrollingElement.scrollHeight, wide: document.scrollingElement.scrollWidth > window.innerWidth + 1 }))
        .catch(async () => {
          await page.waitForLoadState("networkidle").catch(() => undefined);
          await page.waitForTimeout(1500);
          return null;
        });
    }
    measured ??= { height: 0, wide: false };
    rows.push({ page: names[address] ?? address, size: size.name, height: measured.height, screens: (measured.height / size.height).toFixed(1), sideways: measured.wide });
  }
  await context.close();
}
await browser.close();

console.log("\nPage, size, height (px), screens, sideways scroll");
for (const row of rows) console.log(`${row.page.padEnd(32)} ${row.size.padEnd(9)} ${String(row.height).padStart(7)} ${row.screens.padStart(6)} ${row.sideways ? "SIDEWAYS" : ""}`);
