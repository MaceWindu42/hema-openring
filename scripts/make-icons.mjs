// Makes the browser icons from the OpenRing mark (public/openring-mark.svg):
// the tab icon (src/app/favicon.ico), the phone home screen icon and the
// icons the web app manifest lists. Run it after changing the mark:
//
//   node scripts/make-icons.mjs
//
// It uses sharp, which comes with Next.js. The pictures it writes are
// committed, so a build never needs to run it.
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const root = path.resolve(import.meta.dirname, "..");
const svg = await readFile(path.join(root, "public", "openring-mark.svg"));

async function png(size) {
  return sharp(svg, { density: Math.max(72, (72 * size) / 64) * 2 })
    .resize(size, size)
    .png()
    .toBuffer();
}

for (const [name, size] of [
  ["apple-touch-icon.png", 180],
  ["icon-192.png", 192],
  ["icon-512.png", 512],
]) {
  await writeFile(path.join(root, "public", name), await png(size));
}

// An ICO file is a short directory followed by the pictures. Each picture
// may be a whole PNG file, which every current browser reads.
const sizes = [16, 32, 48];
const images = await Promise.all(sizes.map(png));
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
await writeFile(path.join(root, "src", "app", "favicon.ico"), Buffer.concat([header, ...entries, ...images]));

// Larger copies to look at, outside the repository's published files.
if (process.argv.includes("--preview")) {
  const out = process.argv[process.argv.indexOf("--preview") + 1];
  for (const size of [16, 32, 64, 256]) await writeFile(path.join(out, `mark-${size}.png`), await png(size));
}
console.log("Icons written.");
