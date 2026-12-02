// Resetting an organiser's password when nobody can sign in. Being at the
// server itself is what counts: only there can a one-time reset code be made.
//
// The code is made by the command openring-reset-password
// (scripts/reset-password.mjs), run on the server: in a terminal, with
// "docker compose exec openring openring-reset-password" or
// "npm run reset-password", or by the server stick's own screen. It writes
// reset-code.json into the data folder, holding only a salted hash of the
// code and when it runs out (15 minutes), and shows the code itself only in
// that terminal or on that screen. The app never sees the code until it is
// typed, never logs it, and never puts it in an address.
//
// The sign-in page's "Forgot the password?" takes the code, the organiser's
// sign-in name and a new password. A right code works once: it is taken
// away before the password is changed. Wrong codes are counted per address
// and for everyone together (ratelimit.ts).
//
// On the server stick, the page can also ask for a code on the server's
// screen: it leaves an empty file named reset-code in /openring/requests
// (the one folder the app may write to, see updates.ts), and the screen
// (openring-console) runs openring-reset-password and shows the code.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { RESET_CODE_MINUTES, normaliseResetCode, passwordProblem } from "@/lib/organisers";
import type { Db } from "./db";
import { HttpError } from "./http";
import { organiserByName, setPassword } from "./organisers";
import { dataDir } from "./paths";
import { clearFailures, isBlocked, recordFailure } from "./ratelimit";
import { requestsDir, updatesAvailable } from "./updates";

export const RESET_FILE = "reset-code.json";
export const SCREEN_REQUEST = "reset-code";

const ALL = "reset:all";

interface StoredCode {
  id: string;
  hash: string;
  expires: number;
}

export function resetCodeFile(): string {
  return path.join(dataDir(), RESET_FILE);
}

// The same sum as scripts/reset-password.mjs.
export function codeHash(id: string, code: string): string {
  return crypto.createHash("sha256").update(`${id}:${normaliseResetCode(code)}`).digest("hex");
}

function readStored(): StoredCode | null {
  let text: string;
  try {
    const file = resetCodeFile();
    if (!fs.lstatSync(/*turbopackIgnore: true*/ file).isFile()) return null;
    text = fs.readFileSync(/*turbopackIgnore: true*/ file, "utf8");
  } catch {
    return null;
  }
  try {
    const data = JSON.parse(text) as Partial<StoredCode>;
    if (typeof data.id !== "string" || !/^[0-9a-f]{32}$/.test(data.id)) return null;
    if (typeof data.hash !== "string" || !/^[0-9a-f]{64}$/.test(data.hash)) return null;
    if (typeof data.expires !== "number" || !Number.isFinite(data.expires)) return null;
    return { id: data.id, hash: data.hash, expires: data.expires };
  } catch {
    return null;
  }
}

function removeStored(): void {
  fs.rmSync(/*turbopackIgnore: true*/ resetCodeFile(), { force: true });
}

// When the code waiting to be used runs out, or null when there is none.
export function resetCodeWaitingUntil(now = Date.now()): number | null {
  const stored = readStored();
  return stored && stored.expires > now ? stored.expires : null;
}

// Takes the code away so it can never be used again. False when another
// request took it first.
function claim(id: string): boolean {
  const taken = `${resetCodeFile()}.used-${crypto.randomBytes(6).toString("hex")}`;
  try {
    fs.renameSync(/*turbopackIgnore: true*/ resetCodeFile(), taken);
  } catch {
    return false;
  }
  let same = false;
  try {
    same = (JSON.parse(fs.readFileSync(/*turbopackIgnore: true*/ taken, "utf8")) as { id?: unknown }).id === id;
  } catch {
    same = false;
  }
  fs.rmSync(/*turbopackIgnore: true*/ taken, { force: true });
  return same;
}

const WRONG = "That reset code is not right. Check it and try again, or make a new one.";
const TOO_MANY = "Too many wrong tries. Wait a minute, then try again.";

// Checks the code, then sets the organiser's new password, which signs them
// out everywhere. "address" is who is asking, for counting wrong codes.
// Answers the organiser and their new signInEpoch, to sign this browser in.
export async function resetWithCode(
  db: Db,
  input: { code: string; name: string; password: string },
  address: string,
  now = Date.now(),
): Promise<{ staffId: string; epoch: number }> {
  const key = `reset:${address}`;
  if (isBlocked(key, now) || isBlocked(ALL, now)) throw new HttpError(429, TOO_MANY);
  const wrong = (message: string, status = 400): never => {
    recordFailure(key, now);
    recordFailure(ALL, now);
    throw new HttpError(status, message);
  };

  const stored = readStored();
  if (!stored) return wrong("There is no reset code waiting. Make one at the server first, as described above.");
  const given = Buffer.from(codeHash(stored.id, input.code), "hex");
  const right = crypto.timingSafeEqual(given, Buffer.from(stored.hash, "hex"));
  if (!right) return wrong(WRONG);
  if (stored.expires <= now) {
    removeStored();
    return wrong(`That reset code has run out: a code works for ${RESET_CODE_MINUTES} minutes. Make a new one.`);
  }

  // The code is right. Someone holding it may see who the organisers are.
  const staff = await organiserByName(db, input.name);
  if (!staff) {
    const names = (await db.staff.findMany({ orderBy: { createdAt: "asc" } })).map((row) => row.name);
    throw new HttpError(400, `No organiser has the sign-in name "${input.name.trim()}". The organisers are: ${names.join(", ")}.`);
  }
  // Checked before the code is used up, so a too short password can be
  // typed again with the same code.
  const problem = passwordProblem(input.password);
  if (problem) throw new HttpError(400, problem);

  if (!claim(stored.id)) return wrong(WRONG);
  clearFailures(key);
  const epoch = await setPassword(db, staff.id, input.password);
  return { staffId: staff.id, epoch };
}

// True when this server can show a code on its own screen: the server
// stick, which shares the requests folder with the app.
export function screenCodeAvailable(): boolean {
  return updatesAvailable();
}

// Asks the server stick's screen for a code. Refused while a code made in
// the last 15 minutes still works, so nobody can swap the code on the screen
// while someone is typing it.
export function requestScreenCode(now = Date.now()): { until: number | null } {
  if (!screenCodeAvailable()) {
    throw new HttpError(409, "This server has no screen of its own for codes. Use the command described on this page.");
  }
  const until = resetCodeWaitingUntil(now);
  if (until !== null) return { until };
  const target = path.join(requestsDir(), SCREEN_REQUEST);
  const temporary = path.join(requestsDir(), `.${SCREEN_REQUEST}-${crypto.randomBytes(6).toString("hex")}`);
  try {
    fs.writeFileSync(/*turbopackIgnore: true*/ temporary, "", { mode: 0o644 });
    fs.renameSync(/*turbopackIgnore: true*/ temporary, target);
  } catch {
    fs.rmSync(/*turbopackIgnore: true*/ temporary, { force: true });
    throw new HttpError(500, "The server's screen could not be asked. Use the command described on this page instead.");
  }
  return { until: null };
}
