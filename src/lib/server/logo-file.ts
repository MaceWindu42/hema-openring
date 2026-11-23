// Checks an uploaded logo before it is kept. Only PNG, JPEG, WebP and SVG
// pictures up to LOGO_MAX_BYTES are taken. The kind of picture is read from
// the file's own bytes, never from its name.
//
// An SVG file can carry a script or point at files elsewhere on the
// internet. Neither is wanted: a script has no business in a logo, and the
// app must work with no internet. Such a file is refused with a plain
// reason, not quietly changed, so what is shown is exactly what was chosen.
// Logos are only ever shown as pictures (an <img>), where a browser never
// runs a script anyway, and are served with headers that forbid one.
import crypto from "node:crypto";
import { HttpError } from "./http";

export const LOGO_MAX_BYTES = 1024 * 1024;

export type LogoMime = "image/png" | "image/jpeg" | "image/webp" | "image/svg+xml";

const startsWith = (bytes: Uint8Array, prefix: number[], at = 0) => prefix.every((value, index) => bytes[at + index] === value);

function kindOf(bytes: Uint8Array): LogoMime | null {
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) && startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)) return "image/webp";
  const head = Buffer.from(bytes.subarray(0, 4096)).toString("utf8").replace(/^﻿/, "").trimStart().toLowerCase();
  if ((head.startsWith("<?xml") || head.startsWith("<svg") || head.startsWith("<!--")) && head.includes("<svg")) return "image/svg+xml";
  return null;
}

// What makes an SVG file unsafe or not self-contained, with the words to
// tell the organiser.
const SVG_REFUSALS: [RegExp, string][] = [
  [/<script[\s>/]/i, "it contains a script"],
  [/\son[a-z]+\s*=/i, "it contains a script"],
  [/javascript:/i, "it contains a script"],
  [/<(foreignobject|iframe|embed|object|audio|video)[\s>/]/i, "it contains something other than a picture"],
  [/<!(entity|doctype)/i, "it contains settings a picture does not need"],
  [/@import/i, "it loads other files"],
  [/url\(\s*["']?\s*(?!#|data:image\/)/i, "it loads other files"],
  [/href\s*=\s*["']\s*(?!#|data:image\/(png|jpe?g|webp|gif);)/i, "it loads other files"],
];

export function checkSvg(text: string): string | null {
  for (const [pattern, reason] of SVG_REFUSALS) if (pattern.test(text)) return reason;
  return null;
}

export interface CheckedLogo {
  id: string;
  mime: LogoMime;
  data: Uint8Array<ArrayBuffer>;
}

export function checkLogo(bytes: Uint8Array): CheckedLogo {
  if (bytes.length === 0) throw new HttpError(400, "That file is empty.");
  if (bytes.length > LOGO_MAX_BYTES) {
    throw new HttpError(413, "That picture is larger than 1 MB. Save it smaller (a logo needs no more than about 600 pixels across) and try again.");
  }
  const mime = kindOf(bytes);
  if (!mime) throw new HttpError(400, "That file is not a picture this app can use. Use a PNG, JPEG, WebP or SVG file.");
  if (mime === "image/svg+xml") {
    const reason = checkSvg(Buffer.from(bytes).toString("utf8"));
    if (reason) {
      throw new HttpError(400, `That SVG file cannot be used because ${reason}. Save it again as a plain picture, or use a PNG file instead.`);
    }
  }
  const data = new Uint8Array(new ArrayBuffer(bytes.length));
  data.set(bytes);
  // Named after its own bytes: the same picture is kept once, and a screen
  // may keep its copy for as long as it likes.
  const id = crypto.createHash("sha256").update(data).digest("hex").slice(0, 32);
  return { id, mime, data };
}
