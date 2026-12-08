// Makes every OpenRing picture from the two originals in branding/source
// (see branding/README.md for the list):
//
//   openring-icon-shield.webp   the icon: the shield with "OR" and two
//                               crossed longswords, on a transparent ground
//   openring-logo-badge.jpg     the logo: the round badge with the name, on
//                               a near-black square
//
// Run it after changing either original:
//
//   node scripts/make-icons.mjs [--preview FOLDER]
//
// It uses sharp, which comes with Next.js. The pictures it writes are
// committed, so a build never needs to run it. --preview also writes larger
// copies on a light, a dark and a magenta ground to FOLDER, to look at.
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { deflateSync } from "node:zlib";
import sharp from "sharp";

const root = path.resolve(import.meta.dirname, "..");
const source = path.join(root, "branding", "source");
const publicDir = path.join(root, "public");
const kioskFiles = path.join(root, "installer", "pi", "stage-openring", "00-kiosk", "files");
// The app's background (--color-ink in src/app/globals.css), behind the
// pictures that cannot be transparent.
const ink = { r: 10, g: 12, b: 16 };
const written = [];

async function save(file, buffer) {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, buffer);
  written.push(`${path.relative(root, file).replaceAll("\\", "/")} (${Math.round(buffer.length / 1024)} KB)`);
}

// A small PNG: 256 colours and transparency, which these flat drawings
// keep with no visible change at the sizes they are shown.
const small = (image) => image.png({ palette: true, quality: 95, effort: 10, compressionLevel: 9 });

// RGBA pixels, made square around what is drawn (alpha at least 4), with
// `margin` of the side as empty border all round.
async function squareAround({ data, info }, margin) {
  let minX = info.width, minY = info.height, maxX = 0, maxY = 0;
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      if (data[(y * info.width + x) * 4 + 3] >= 4) {
        minX = Math.min(minX, x); maxX = Math.max(maxX, x);
        minY = Math.min(minY, y); maxY = Math.max(maxY, y);
      }
    }
  }
  const width = maxX - minX + 1;
  const height = maxY - minY + 1;
  const side = Math.ceil(Math.max(width, height) / (1 - 2 * margin));
  const cut = await sharp(data, { raw: info }).extract({ left: minX, top: minY, width, height }).raw().toBuffer();
  return sharp({ create: { width: side, height: side, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: cut, raw: { width, height, channels: 4 }, left: Math.floor((side - width) / 2), top: Math.floor((side - height) / 2) }])
    .png()
    .toBuffer();
}

// ---- The icon ---------------------------------------------------------------
// The original is already transparent. Its ground holds a few nearly
// invisible stray pixels (alpha 1 to 3) out at the edges, which would spoil
// the trim, so those are cleared first.
const iconRaw = await sharp(path.join(source, "openring-icon-shield.webp")).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
for (let i = 3; i < iconRaw.data.length; i += 4) if (iconRaw.data[i] < 4) iconRaw.data[i] = 0;
const icon = await squareAround(iconRaw, 0.02);
const iconAt = (size) => sharp(icon).resize(size, size, { kernel: "lanczos3" });

// The icon on the app's dark ground, the drawing `scale` of the side.
async function iconOnInk(size, scale) {
  const inner = Math.round(size * scale);
  const drawn = await iconAt(inner).png().toBuffer();
  return sharp({ create: { width: size, height: size, channels: 4, background: { ...ink, alpha: 1 } } })
    .composite([{ input: drawn, left: Math.floor((size - inner) / 2), top: Math.floor((size - inner) / 2) }])
    .flatten({ background: ink })
    .png({ compressionLevel: 9, effort: 10 })
    .toBuffer();
}

// In the app's pages (OpenRingMark), up to a TV scoreboard's corner.
await save(path.join(publicDir, "openring-icon.png"), await small(iconAt(512)).toBuffer());
// The web app manifest's icons (src/app/manifest.ts), transparent...
await save(path.join(publicDir, "icon-192.png"), await small(iconAt(192)).toBuffer());
await save(path.join(publicDir, "icon-512.png"), await small(iconAt(512)).toBuffer());
// ...and one for phones that cut every icon to their own shape (a circle,
// say): the drawing inside the middle 80%, the safe zone, on the dark ground.
await save(path.join(publicDir, "icon-maskable-512.png"), await iconOnInk(512, 0.72));
// The phone home screen icon (iOS): opaque, which iOS wants.
await save(path.join(publicDir, "apple-touch-icon.png"), await iconOnInk(180, 0.86));
// The ring station's own pages (waiting.html, station-settings.html).
await save(path.join(kioskFiles, "openring-icon.png"), await small(iconAt(160)).toBuffer());

// The browser tab icon. An ICO file is a short directory followed by the
// pictures. Each picture may be a whole PNG file, which every current
// browser reads.
// At 16 pixels the swords are a blur, so that size shows the shield alone
// (a square around it in the original).
const shield = await sharp(iconRaw.data, { raw: iconRaw.info }).extract({ left: 520, top: 600, width: 960, height: 960 }).png().toBuffer();
const tabIcon = (size) => (size <= 16 ? sharp(shield).resize(size, size, { kernel: "lanczos3" }) : iconAt(size));
const sizes = [16, 32, 48];
const images = await Promise.all(sizes.map((size) => tabIcon(size).png({ compressionLevel: 9 }).toBuffer()));
const header = Buffer.alloc(6);
header.writeUInt16LE(0, 0);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(sizes.length, 4);
let offset = 6 + 16 * sizes.length;
const entries = sizes.map((size, index) => {
  const entry = Buffer.alloc(16);
  entry.writeUInt8(size, 0);
  entry.writeUInt8(size, 1);
  entry.writeUInt8(0, 2);
  entry.writeUInt8(0, 3);
  entry.writeUInt16LE(1, 4);
  entry.writeUInt16LE(32, 6);
  entry.writeUInt32LE(images[index].length, 8);
  entry.writeUInt32LE(offset, 12);
  offset += images[index].length;
  return entry;
});
await save(path.join(root, "src", "app", "favicon.ico"), Buffer.concat([header, ...entries, ...images]));

// ---- The logo ---------------------------------------------------------------
// The badge sits on an even near-black ground (about #181b20, varying by 4
// at most). That ground is made transparent where it joins the edge of the
// picture: a flood fill from the edges over pixels close to the ground's
// colour, so nothing dark inside the badge (the mask's mesh, the outlines)
// is touched. Pixels part way between the ground and the drawing, the
// smooth edge, get part transparency, with the ground's colour taken out
// of them, so the edge stays smooth on any background with no dark fringe.
async function cutOutBadge() {
  const { data, info } = await sharp(path.join(source, "openring-logo-badge.jpg")).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width, height } = info;
  // The ground's colour: the mean of the top 150 rows.
  const ground = [0, 0, 0];
  for (let i = 0; i < width * 150 * 3; i += 3) for (let c = 0; c < 3; c++) ground[c] += data[i + c];
  for (let c = 0; c < 3; c++) ground[c] /= width * 150;
  const distance = (p) => Math.hypot(data[p * 3] - ground[0], data[p * 3 + 1] - ground[1], data[p * 3 + 2] - ground[2]);
  // Up to `clear` the ground (fully transparent); from `solid` the drawing.
  const clear = 7;
  const solid = 16;
  const reached = new Uint8Array(width * height);
  const stack = [];
  const visit = (p) => {
    if (!reached[p] && distance(p) < solid) {
      reached[p] = 1;
      stack.push(p);
    }
  };
  for (let x = 0; x < width; x++) { visit(x); visit((height - 1) * width + x); }
  for (let y = 0; y < height; y++) { visit(y * width); visit(y * width + width - 1); }
  while (stack.length) {
    const p = stack.pop();
    const x = p % width;
    if (x > 0) visit(p - 1);
    if (x < width - 1) visit(p + 1);
    if (p >= width) visit(p - width);
    if (p < width * (height - 1)) visit(p + width);
  }
  const rgba = Buffer.alloc(width * height * 4);
  for (let p = 0; p < width * height; p++) {
    const alpha = reached[p] ? Math.min(1, Math.max(0, (distance(p) - clear) / (solid - clear))) : 1;
    for (let c = 0; c < 3; c++) {
      const seen = data[p * 3 + c];
      rgba[p * 4 + c] = alpha > 0 ? Math.round(Math.min(255, Math.max(0, (seen - (1 - alpha) * ground[c]) / alpha))) : 0;
    }
    rgba[p * 4 + 3] = Math.round(alpha * 255);
  }
  return squareAround({ data: rgba, info: { width, height, channels: 4 } }, 0.01);
}
const logo = await cutOutBadge();
const logoAt = (size) => sharp(logo).resize(size, size, { kernel: "lanczos3" });

// For the app's pages (sign-in, first setup, the front page) and the README:
// WebP, which keeps the badge's shading and its transparency at a fifth of
// a PNG's size.
for (const size of [512, 1024]) {
  await save(path.join(publicDir, `openring-logo-${size}.webp`), await logoAt(size).webp({ quality: 88, alphaQuality: 90, effort: 6 }).toBuffer());
}
// The ring station's start-up screen (Plymouth, installer/pi), scaled down
// on the station to fit each screen. A plain RGBA PNG, the kind Plymouth's
// own themes use, rather than one with a colour table.
// The ring station's waiting page shows the same badge, faint, behind its
// words: the 512 WebP, beside the page on the station.
await save(path.join(kioskFiles, "openring-logo.webp"), await logoAt(512).webp({ quality: 88, alphaQuality: 90, effort: 6 }).toBuffer());
await save(path.join(kioskFiles, "plymouth-openring", "openring-logo.png"), await logoAt(640).png({ compressionLevel: 9, palette: false }).toBuffer());
// The same logo for a station from a card made before Plymouth was on it
// (installer/pi/stage-openring/00-kiosk/files/openring-kiosk-splash, which
// ring station updates bring): its pixels already on the dark background,
// red, green and blue, compressed with zlib, after two lines of header.
// Python reads that with what it has built in, faster than a PNG.
{
  const { data, info } = await logoAt(640).flatten({ background: ink }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const header = Buffer.from(`OPENRING-SPLASH 1\n${info.width} ${info.height}\n`, "ascii");
  await save(path.join(kioskFiles, "openring-splash.bin"), Buffer.concat([header, deflateSync(data, { level: 9 })]));
}

if (process.argv.includes("--preview")) {
  const out = process.argv[process.argv.indexOf("--preview") + 1];
  await mkdir(out, { recursive: true });
  for (const [name, image] of [["icon", icon], ["logo", logo]]) {
    for (const [ground, colour] of [["light", "#ffffff"], ["dark", "#0a0c10"], ["magenta", "#ff00ff"]]) {
      await sharp(image).resize(640, 640).flatten({ background: colour }).png().toFile(path.join(out, `${name}-on-${ground}.png`));
    }
  }
  for (const size of [16, 32, 48]) {
    const tiny = await tabIcon(size).png().toBuffer();
    await sharp(tiny).resize(size * 8, size * 8, { kernel: "nearest" }).flatten({ background: "#ffffff" }).png().toFile(path.join(out, `favicon-${size}-x8.png`));
  }
}
console.log(`Written:\n  ${written.join("\n  ")}`);
