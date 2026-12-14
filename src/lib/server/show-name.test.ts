// "Show its name": an overview screen shows its own name for a few seconds
// when the desk asks, so the TVs can be told apart.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { freshThreeRings, ringDevice } from "@/test/helpers";
import { closeDb, type Db } from "./db";
import { deviceInfo } from "./devices";
import { SHOW_NAME_MS, showNameUntil, showScreenName } from "./show-name";

let db: Db;

beforeEach(async () => {
  db = await freshThreeRings();
});

afterAll(async () => {
  await closeDb();
});

describe("show its name", () => {
  it("asks one screen to show its name for a few seconds, and only that screen", async () => {
    const screen = await db.device.create({ data: { label: "Screen 4, Chrome on Linux", role: "overview", codeEpoch: 0 } });
    const other = await db.device.create({ data: { label: "Screen 5", role: "overview", codeEpoch: 0 } });
    expect(showNameUntil(screen.id, 1000)).toBeNull();
    expect(await showScreenName(db, screen.id, 1000)).toBe("Screen 4 shows its name for about 10 seconds, as soon as it next checks in (within a few seconds).");
    expect(showNameUntil(screen.id, 1000)).toBe(1000 + SHOW_NAME_MS);
    expect(showNameUntil(screen.id, 1000 + SHOW_NAME_MS)).toBeNull();
    expect(showNameUntil(other.id, 1000)).toBeNull();
    // Long enough to be seen after the screen's next check-in, every 4 seconds.
    expect(SHOW_NAME_MS).toBeGreaterThanOrEqual(10_000 + 4_000);
  });

  it("says so for a screen that is no longer listed", async () => {
    await expect(showScreenName(db, "gone")).rejects.toThrow(/no longer on the list/);
  });

  it("reaches the screen in what it is told when it checks in", async () => {
    const { id, cookie } = await ringDevice(db, 1);
    await db.device.update({ where: { id }, data: { role: "overview", ringNumber: null } });
    const ask = () => deviceInfo(db, new Request("http://scores.test/api/device/me", { headers: { cookie } }));
    expect((await ask()).device?.showNameUntil).toBeNull();
    await showScreenName(db, id);
    const info = await ask();
    expect(info.device?.showNameUntil).toBeGreaterThan(info.serverNow);
    expect(info.device?.label).toBe("Test screen 1");
  });
});
