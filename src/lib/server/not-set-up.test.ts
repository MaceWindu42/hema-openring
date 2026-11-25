// Before the event is set up, the scoreboard and the public picture answer
// plainly that it is not set up, as a normal answer: the screens show it,
// and the browser logs no error (the design review counted a 404 and a 409
// as console errors on every screen waiting for setup).
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { GET as boardGet } from "@/app/api/rings/[ring]/board/route";
import { GET as liveGet } from "@/app/api/live/route";
import { freshDb, freshThreeRings } from "@/test/helpers";
import { closeDb } from "./db";
import { forgetPublicBody } from "./public-state";

const ring = (number: number) => ({ params: Promise.resolve({ ring: String(number) }) });

beforeEach(() => forgetPublicBody());

afterAll(async () => {
  await closeDb();
});

describe("a server not set up yet", () => {
  it("answers the scoreboard and the public picture with notSetUp", async () => {
    await freshDb();
    const board = await boardGet(new Request("http://scores.test/api/rings/1/board"), ring(1));
    expect(board.status).toBe(200);
    expect(await board.json()).toEqual({ notSetUp: true });
    const live = await liveGet(new Request("http://scores.test/api/live?for=overview"));
    expect(live.status).toBe(200);
    expect((await live.json()).notSetUp).toBe(true);
  });

  it("still says a ring that is not there is not there, once set up", async () => {
    await freshThreeRings();
    expect((await boardGet(new Request("http://scores.test/api/rings/9/board"), ring(9))).status).toBe(404);
    expect((await boardGet(new Request("http://scores.test/api/rings/1/board"), ring(1))).status).toBe(200);
  });
});
