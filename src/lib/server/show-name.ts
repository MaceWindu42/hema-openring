// "Show its name": the desk asks an overview screen to show its own name,
// large, for a few seconds, so whoever stands by the TVs can tell which one
// is "Screen 4". The screen hears of it the next time it checks in (every
// few seconds), so the name stays up a little longer than it is shown.
//
// Kept in the server's memory only: it is over in seconds, and a restart
// forgetting it does no harm.
import type { Db } from "./db";
import { HttpError } from "./http";

// How long after the request the screen shows its name. A screen checks in
// every 4 seconds, so it shows the name for about 10 seconds or more.
export const SHOW_NAME_MS = 14_000;

const holder = globalThis as unknown as { __showName?: Map<string, number> };

function asked(): Map<string, number> {
  return (holder.__showName ??= new Map());
}

// Asks a screen to show its name. Returns the line for the desk.
export async function showScreenName(db: Db, deviceId: string, now = Date.now()): Promise<string> {
  const device = await db.device.findUnique({ where: { id: deviceId } });
  if (!device) throw new HttpError(404, "That screen is no longer on the list.");
  for (const [id, until] of asked()) if (until <= now) asked().delete(id);
  asked().set(deviceId, now + SHOW_NAME_MS);
  return `${device.label.split(",")[0]} shows its name for about 10 seconds, as soon as it next checks in (within a few seconds).`;
}

// Until when, on the server's clock, the screen should show its name, or
// null.
export function showNameUntil(deviceId: string, now = Date.now()): number | null {
  const until = asked().get(deviceId);
  return until !== undefined && until > now ? until : null;
}
