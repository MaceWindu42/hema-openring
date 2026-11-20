// The secret used to sign cookies. It is made up on first start and kept in
// the data folder, so nobody has to edit a settings file to try the app.
// Deleting the file signs everyone out and a new one is made.
import crypto from "node:crypto";
import fs from "node:fs";
import { dataDir, secretFile } from "./paths";

const cache = globalThis as unknown as { __scoringSecret?: { file: string; key: Buffer } };

export function getSecret(): Buffer {
  if (process.env.APP_SECRET && process.env.APP_SECRET.length >= 32) {
    return Buffer.from(process.env.APP_SECRET, "utf8");
  }
  const file = secretFile();
  if (cache.__scoringSecret?.file === file) return cache.__scoringSecret.key;

  let key: Buffer | null = null;
  try {
    const text = fs.readFileSync(file, "utf8").trim();
    if (/^[0-9a-f]{64}$/.test(text)) key = Buffer.from(text, "hex");
  } catch {
    // No file yet: made below.
  }
  if (!key) {
    key = crypto.randomBytes(32);
    fs.mkdirSync(dataDir(), { recursive: true });
    fs.writeFileSync(file, key.toString("hex") + "\n", { mode: 0o600 });
  }
  cache.__scoringSecret = { file, key };
  return key;
}
