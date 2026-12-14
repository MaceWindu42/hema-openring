// Someone who checks in after their division's pools were drawn: the door
// says so, the division page and Today list them, and the pools can still
// be drawn again until a pool match starts.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { freshThreeRings } from "@/test/helpers";
import { NOW, beats, view } from "@/test/division-helpers";
import { deskAlerts } from "@/lib/desk-today";
import { setCheckedIn } from "./check-in";
import { closeDb, type Db } from "./db";
import { loadDeskData } from "./desk";
import { acceptDraw, makePoolMatches, previewDraw } from "./divisions";

let db: Db;
const OPEN = "demo-division";
const LATE = "demo-fighter-3";

beforeEach(async () => {
  db = await freshThreeRings();
  await db.person.update({ where: { id: LATE }, data: { checkedIn: false } });
  const preview = await previewDraw(db, OPEN, { poolCount: 2 });
  expect(preview.leftOut.map((item) => item.id)).toEqual([LATE]);
  await acceptDraw(db, OPEN, { poolCount: 2, drawNumber: preview.drawNumber });
});

afterAll(async () => {
  await closeDb();
});

const lateOnDesk = async () => (await loadDeskData(db, "desk")).divisions.find((division) => division.id === OPEN)?.arrivedAfterDraw;

describe("arriving after the draw", () => {
  it("is said at the door, on the division's page and on Today", async () => {
    const name = (await db.person.findUniqueOrThrow({ where: { id: LATE } })).name;
    // Not here yet: not in the draw, and not listed as arrived.
    expect((await view(db, OPEN)).checkIn.outsideDraw).toEqual({ arrived: [], missing: [{ id: LATE, name }] });
    expect((await lateOnDesk())?.names).toEqual([]);

    const message = await setCheckedIn(db, LATE, true, new Date(NOW));
    expect(message).toBe(`${name} is checked in, after the draw for Try-it longsword, so they are not in it. The division's page says what can still be done.`);
    expect((await view(db, OPEN)).checkIn.outsideDraw).toEqual({ arrived: [{ id: LATE, name }], missing: [] });
    expect(await lateOnDesk()).toEqual({ names: [name], canRedraw: true });
    const alert = deskAlerts(await loadDeskData(db, "desk")).find((item) => item.text.startsWith("Arrived after the draw"));
    expect(alert).toMatchObject({ tone: "warn", href: `/desk/division/${OPEN}` });
    expect(alert?.text).toContain("Until the first pool match starts you can draw the pools again.");
  });

  it("can still be put right by drawing again with the matches on the rings, until a pool match starts", async () => {
    await setCheckedIn(db, LATE, true, new Date(NOW));
    await makePoolMatches(db, OPEN);
    const shown = await view(db, OPEN);
    expect(shown.locks.pools).toBeNull();
    expect(await lateOnDesk()).toMatchObject({ canRedraw: true });
    // Drawing again puts them in, and the matches back on the rings.
    const preview = await previewDraw(db, OPEN, { poolCount: 2 });
    await acceptDraw(db, OPEN, { poolCount: 2, drawNumber: preview.drawNumber });
    const after = await view(db, OPEN);
    expect(after.checkIn.outsideDraw.arrived).toEqual([]);
    expect(after.poolMatchesMade).toBe(true);
    expect((await lateOnDesk())?.names).toEqual([]);
  });

  it("says the pools are fixed once a pool match has started", async () => {
    await makePoolMatches(db, OPEN);
    const [first] = (await view(db, OPEN)).pools[0].members;
    const [, second] = (await view(db, OPEN)).pools[0].members;
    await beats(db, OPEN, "pool", first.id, second.id);
    await setCheckedIn(db, LATE, true, new Date(NOW));
    expect(await lateOnDesk()).toMatchObject({ canRedraw: false });
    const alert = deskAlerts(await loadDeskData(db, "desk")).find((item) => item.text.startsWith("Arrived after the draw"));
    expect(alert).toMatchObject({ tone: "neutral" });
    expect(alert?.text).toMatch(/not in the pools, which are fixed now\.$/);
  });
});
