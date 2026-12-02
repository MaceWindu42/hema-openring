#!/usr/bin/env node
// openring-reset-password: makes a one-time code to reset an organiser's
// password, for when nobody can sign in to the desk. Only someone at the
// server can run it, which is what makes the code safe to trust.
//
//   docker compose exec openring openring-reset-password   (Docker)
//   npm run reset-password                                   (without Docker)
//   sudo openring-reset-password                             (server stick)
//
// It writes reset-code.json into the data folder: a random id, a salted
// hash of the code and when it runs out. The code itself is only printed
// here, never written to a file or a log. Making a new code replaces the
// last one. The app checks it as src/lib/server/reset-code.ts describes.
//
// --screen prints only "CODE EXPIRES ID" (EXPIRES in seconds since 1970),
// for the server stick's own screen (openring-console).
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const MINUTES = 15;
// No 0, 1, I or O, which are easy to mix up when read off a screen.
const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

const args = process.argv.slice(2);
if (args.includes("--help") || args.includes("-h")) {
  console.log("Makes a one-time code to reset an organiser's password. It works once, for 15 minutes.");
  console.log("Type it on the sign-in page under Forgot the password?");
  process.exit(0);
}
const forScreen = args.includes("--screen");

const dataDir = path.resolve(process.env.DATA_DIR || path.join(process.cwd(), "data"));
if (!fs.existsSync(path.join(dataDir, "scoring.db"))) {
  console.error(`No OpenRing data file in ${dataDir}. Run this where OpenRing keeps its data, or set DATA_DIR.`);
  process.exit(1);
}

let code = "";
for (let index = 0; index < 8; index++) code += LETTERS[crypto.randomInt(LETTERS.length)];
const id = crypto.randomBytes(16).toString("hex");
const hash = crypto.createHash("sha256").update(`${id}:${code}`).digest("hex");
const expires = Date.now() + MINUTES * 60 * 1000;

const file = path.join(dataDir, "reset-code.json");
const temporary = path.join(dataDir, `.reset-code-${crypto.randomBytes(6).toString("hex")}`);
try {
  fs.writeFileSync(temporary, JSON.stringify({ id, hash, expires }) + "\n", { mode: 0o600 });
  fs.renameSync(temporary, file);
} catch (error) {
  fs.rmSync(temporary, { force: true });
  console.error(`The code could not be saved in ${dataDir}: ${error instanceof Error ? error.message : error}`);
  process.exit(1);
}

const shown = `${code.slice(0, 4)}-${code.slice(4)}`;
if (forScreen) {
  console.log(`${shown} ${Math.floor(expires / 1000)} ${id}`);
} else {
  console.log("");
  console.log(`  Organiser password reset code: ${shown}`);
  console.log("");
  console.log(`  It works once, for the next ${MINUTES} minutes. On the sign-in page, choose`);
  console.log("  Forgot the password?, then type the code, the organiser's sign-in name and");
  console.log("  a new password. Making another code replaces this one.");
  console.log("");
}
