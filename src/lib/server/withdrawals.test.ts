// Withdrawing a person from a division, against a real data file with the
// made-up tournament loaded (everyone checked in, no rest time): before the
// draw, in the pools (forfeit and set aside, and how the tables differ),
// after the pools before the bracket, in a single and a double elimination
// bracket, and taking a withdrawal back.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { parseCsv } from "@/lib/csv";
import type { PublicState } from "@/lib/public-types";
import { beats, playMatch, stageMatches, view } from "@/test/division-helpers";
import { freshThreeRings } from "@/test/helpers";
import { closeDb, type Db } from "./db";
import { acceptDraw, confirmAdvancement, divisionResultsCsv, makePoolMatches, previewDraw, setDivisionFormat } from "./divisions";
import { forgetPublicBody, loadPublicState } from "./public-state";
import { receiveEntries } from "./receive";
import { eventWithdrawalPreview, undoWithdrawal, withdrawFromDivision, withdrawFromEvent } from "./withdrawals";

let db: Db;
const OPEN = "demo-division";
const WOMENS = "demo-division-2";
const SECRET = "PRIVATE-WITHDRAW sprained ankle, seen by the medic";

beforeEach(async () => {
  db = await freshThreeRings();
  forgetPublicBody();
});

afterAll(async () => {
  await closeDb();
});

// Draws the longsword division into two pools of four and puts the
// matches on the rings. Returns the pools' people in drawn order.
async function drawPools(): Promise<string[][]> {
  await acceptDraw(db, OPEN, { poolCount: 2, drawNumber: 424242 });
  await makePoolMatches(db, OPEN);
  return (await view(db, OPEN)).pools.map((pool) => pool.members.map((member) => member.id));
}

const theirMatches = async (eventId: string, personId: string) =>
  (await db.match.findMany({ where: { eventId, stage: { not: null }, OR: [{ redFighterId: personId }, { blueFighterId: personId }] }, orderBy: { createdAt: "asc" } }));

const row = async (personId: string) => (await view(db, OPEN)).pools.flatMap((pool) => pool.rows).find((item) => item.fighter.id === personId) ?? null;

describe("before the draw", () => {
  it("leaves them out of the draw, keeps the reason private, and can be taken back", async () => {
    const message = await withdrawFromDivision(db, OPEN, { personId: "demo-fighter-8", reason: "left", note: SECRET });
    expect(message).toMatch(/will not be drawn/);
    const preview = await previewDraw(db, OPEN, { poolCount: 2, drawNumber: 1 });
    expect(preview.pools.flatMap((pool) => pool.members.map((member) => member.id))).not.toContain("demo-fighter-8");
    const person = (await view(db, OPEN)).people.find((item) => item.id === "demo-fighter-8");
    expect(person).toMatchObject({ status: "withdrawn", withdraw: null, withdrawal: { reason: "Left the event", note: SECRET, pools: "", changed: 0, undoBlocked: null } });

    expect(await undoWithdrawal(db, OPEN, "demo-fighter-8")).toMatch(/entered in Try-it longsword again/);
    expect((await previewDraw(db, OPEN, { poolCount: 2, drawNumber: 1 })).pools.flatMap((pool) => pool.members)).toHaveLength(8);
  });

  it("needs a reason, and is not done twice", async () => {
    await expect(withdrawFromDivision(db, OPEN, { personId: "demo-fighter-8", reason: "bored" })).rejects.toThrow(/Choose why/);
    await withdrawFromDivision(db, OPEN, { personId: "demo-fighter-8", reason: "other" });
    await expect(withdrawFromDivision(db, OPEN, { personId: "demo-fighter-8", reason: "other" })).rejects.toThrow(/already withdrawn/);
  });
});

describe("in the pools", () => {
  it("offers the choice between forfeit and set aside while their pool matches are not all done", async () => {
    const [poolA] = await drawPools();
    const options = (await view(db, OPEN)).people.find((item) => item.id === poolA[0])?.withdraw;
    expect(options).toMatchObject({ stage: "pools", choosePools: true, canRemakeBracket: false, blocked: null });
  });

  it("forfeits their remaining pool matches: each opponent is given the win, and results already fought stay", async () => {
    const [poolA] = await drawPools();
    const [x, a, b, c] = poolA;
    await beats(db, OPEN, "pool", x, a);
    const message = await withdrawFromDivision(db, OPEN, { personId: x, reason: "injury", note: SECRET });
    expect(message).toMatch(/given to their opponents as forfeits\. 2 matches were changed/);
    const matches = await theirMatches(OPEN, x);
    expect(matches.filter((match) => match.endReason === "forfeit")).toHaveLength(2);
    for (const match of matches.filter((item) => item.endReason === "forfeit")) {
      expect(match.status).toBe("finished");
      expect(match.endSide).toBe(match.redFighterId === x ? "red" : "blue");
      expect(match.winner).toBe(match.redFighterId === x ? "blue" : "red");
    }
    // They stay in the table, with the win they fought for and two losses.
    expect(await row(x)).toMatchObject({ fought: 3, wins: 1, losses: 2 });
    expect(await row(a)).toMatchObject({ fought: 1, wins: 0, losses: 1 });
    expect((await row(b))?.wins).toBe(1);
    expect((await row(c))?.wins).toBe(1);
    expect((await view(db, OPEN)).people.find((item) => item.id === x)?.withdrawal).toMatchObject({ reason: "Injury", pools: "forfeit", changed: 2 });
  });

  it("sets all their pool results aside: they are in no table, and their matches not fought are taken off the rings", async () => {
    const [poolA] = await drawPools();
    const [x, a] = poolA;
    await beats(db, OPEN, "pool", x, a);
    const message = await withdrawFromDivision(db, OPEN, { personId: x, reason: "injury", pools: "setAside" });
    expect(message).toMatch(/set aside/);
    // The fought match is kept in the record, the other two are gone.
    const matches = await theirMatches(OPEN, x);
    expect(matches).toHaveLength(1);
    expect(matches[0].status).toBe("finished");
    const shown = await view(db, OPEN);
    expect(shown.pools[0].rows.map((item) => item.fighter.id)).not.toContain(x);
    expect(shown.pools[0].setAside).toEqual([shown.people.find((item) => item.id === x)?.name]);
    expect(shown.pools[0].total).toBe(3);
    // The loss to them no longer counts against their opponent.
    expect(await row(a)).toMatchObject({ fought: 0, wins: 0, losses: 0 });
  });

  it("gives different tables for the two choices", async () => {
    const [poolA] = await drawPools();
    const [x, a, b, c] = poolA;
    // x beats a and b; c is left.
    await beats(db, OPEN, "pool", x, a);
    await beats(db, OPEN, "pool", x, b);
    await withdrawFromDivision(db, OPEN, { personId: x, reason: "injury" });
    const forfeit = (await view(db, OPEN)).pools[0].rows.map((item) => [item.fighter.id, item.wins, item.losses]);
    expect(forfeit).toContainEqual([c, 1, 0]);
    expect(forfeit).toContainEqual([a, 0, 1]);
    expect(forfeit).toContainEqual([x, 2, 1]);
    await undoWithdrawal(db, OPEN, x);
    await withdrawFromDivision(db, OPEN, { personId: x, reason: "injury", pools: "setAside" });
    const aside = (await view(db, OPEN)).pools[0].rows.map((item) => [item.fighter.id, item.wins, item.losses]);
    expect(aside.map((item) => item[0])).toEqual(expect.arrayContaining([a, b, c]));
    expect(aside).toHaveLength(3);
    for (const item of aside) expect(item.slice(1)).toEqual([0, 0]);
  });

  it("takes a forfeit back: the matches are waiting on their rings again", async () => {
    const [poolA] = await drawPools();
    const x = poolA[0];
    await withdrawFromDivision(db, OPEN, { personId: x, reason: "injury" });
    expect(await undoWithdrawal(db, OPEN, x)).toMatch(/3 forfeits were reopened/);
    const matches = await theirMatches(OPEN, x);
    expect(matches.map((match) => match.status)).toEqual(["queued", "queued", "queued"]);
    expect(matches.every((match) => match.startedAt === null)).toBe(true);
    // They can be fought as usual.
    const verdicts = await playMatch(db, matches[0].id, { red: 3 });
    expect(verdicts.every((verdict) => verdict.status === "accepted")).toBe(true);
  });

  it("takes a set aside back: the matches taken off are put back on their ring", async () => {
    const [poolA] = await drawPools();
    const x = poolA[0];
    await withdrawFromDivision(db, OPEN, { personId: x, reason: "other", pools: "setAside" });
    expect(await theirMatches(OPEN, x)).toHaveLength(0);
    expect(await undoWithdrawal(db, OPEN, x)).toMatch(/3 matches were put back on their rings/);
    const matches = await theirMatches(OPEN, x);
    expect(matches).toHaveLength(3);
    expect((await view(db, OPEN)).pools[0].total).toBe(6);
  });

  it("is refused while they are in a match that has started", async () => {
    const [poolA] = await drawPools();
    const x = poolA[0];
    const [first] = await theirMatches(OPEN, x);
    const ring = await db.ring.findUniqueOrThrow({ where: { id: first.ringId } });
    await receiveEntries(db, { ringNumber: ring.number, deviceId: null, sentAt: 1_000, entries: [{ id: "withdraw-live-1", matchId: first.id, kind: "clock_start", clockMs: 0, createdAt: 1_000 }] });
    expect((await view(db, OPEN)).people.find((item) => item.id === x)?.withdraw?.blocked).toMatch(/has started\. Finish it there first/);
    await expect(withdrawFromDivision(db, OPEN, { personId: x, reason: "injury" })).rejects.toThrow(/has started/);
  });
});

describe("after the pools, before the bracket", () => {
  it("lets the next person in the standings move up, and asks for a fresh confirmation", async () => {
    const pools = await drawPools();
    // Everyone beats the people drawn after them, by more in pool A, so
    // nobody is level.
    for (const [index, members] of pools.entries()) {
      for (let winner = 0; winner < members.length; winner++) {
        for (let loser = winner + 1; loser < members.length; loser++) await beats(db, OPEN, "pool", members[winner], members[loser], 3 - index);
      }
    }
    const before = (await view(db, OPEN)).advance?.expect ?? [];
    expect(before).toHaveLength(4);
    const top = before[0];
    expect((await view(db, OPEN)).people.find((item) => item.id === top)?.withdraw?.stage).toBe("afterPools");
    expect(await withdrawFromDivision(db, OPEN, { personId: top, reason: "left" })).toMatch(/next person in the standings moves up/);
    const after = (await view(db, OPEN)).advance?.expect ?? [];
    expect(after).toHaveLength(4);
    expect(after).not.toContain(top);
    expect(after.slice(0, 3)).toEqual(before.slice(1));
    // A page still showing the old list is refused.
    await expect(confirmAdvancement(db, OPEN, { ringNumber: 1, expect: before })).rejects.toThrow(/standings have changed/);
    await confirmAdvancement(db, OPEN, { ringNumber: 1, expect: after });
    // They keep their place in the tables, marked withdrawn.
    expect(await row(top)).toMatchObject({ wins: 3, losses: 0 });
  });
});

// The made-up women's division: seven people, elimination only, no bronze
// match, a bye for the top seed.
async function makeBracket(type: "single" | "double"): Promise<string[]> {
  if (type === "double") await setDivisionFormat(db, WOMENS, { bracketType: "double" });
  const seeds = (await view(db, WOMENS)).advance?.expect ?? [];
  await confirmAdvancement(db, WOMENS, { ringNumber: 1, expect: seeds });
  return seeds;
}

const openBracket = async () => (await stageMatches(db, WOMENS, "bracket")).filter((match) => match.status === "queued");

// Plays every match that is waiting until none is left: the better seed wins.
async function playOut(seeds: string[]): Promise<void> {
  const seedOf = (id: string) => seeds.indexOf(id) + 1 || 999;
  for (let turn = 0; turn < 60; turn++) {
    const [match] = await openBracket();
    if (!match) return;
    const verdicts = await playMatch(db, match.id, seedOf(match.redFighterId) < seedOf(match.blueFighterId) ? { red: 3 } : { blue: 3 });
    expect(verdicts.every((verdict) => verdict.status === "accepted")).toBe(true);
  }
}

describe("in a single elimination bracket", () => {
  it("forfeits each of their matches as it comes up, so the opponent goes through, and they keep the place earned", async () => {
    const seeds = await makeBracket("single");
    const x = seeds[1];
    const options = (await view(db, WOMENS)).people.find((item) => item.id === x)?.withdraw;
    expect(options).toMatchObject({ stage: "bracket", canRemakeBracket: true });
    await withdrawFromDivision(db, WOMENS, { personId: x, reason: "injury", note: SECRET, bracket: "forfeit" });
    const [first] = await theirMatches(WOMENS, x);
    expect(first).toMatchObject({ status: "finished", endReason: "forfeit" });
    await playOut(seeds);
    const shown = await view(db, WOMENS);
    expect(shown.placings).toHaveLength(7);
    const placing = shown.placings?.find((item) => item.fighter.id === x);
    expect(placing).toMatchObject({ withdrawn: true });
    expect(placing?.place).toBeGreaterThan(4);
    // Every match of theirs was a forfeit: they never fought.
    expect((await theirMatches(WOMENS, x)).every((match) => match.endReason === "forfeit")).toBe(true);

    // The public picture says "withdrawn" and never why.
    const state = (await loadPublicState(db)) as PublicState;
    const division = state.divisions.find((item) => item.id === WOMENS);
    expect(division?.withdrawn?.map((fighter) => fighter.id)).toEqual([x]);
    expect(division?.placings?.find((item) => item.fighter.id === x)?.withdrawn).toBe(true);
    const text = JSON.stringify(state);
    expect(text).not.toContain("PRIVATE-WITHDRAW");
    expect(text).not.toContain('"withdrawReason":');
    expect(text).not.toContain('"withdrawNote":');
    expect(text).not.toContain("Injury");

    // The results file marks them withdrawn, and never says why.
    const csv = (await divisionResultsCsv(db, WOMENS)).text;
    const name = shown.people.find((item) => item.id === x)?.name as string;
    expect(parseCsv(csv).find((cells) => cells[2] === name && /^\d/.test(cells[0]))?.[4]).toBe("yes");
    expect(csv).not.toContain("PRIVATE-WITHDRAW");
  });

  it("forfeits a semi-final waiting for them, and the bronze match after it", async () => {
    await db.event.update({ where: { id: WOMENS }, data: { bronzeMatch: true } });
    const seeds = await makeBracket("single");
    // The first round is fought; then the top seed withdraws before the
    // semi-final.
    const seedOf = (id: string) => seeds.indexOf(id) + 1;
    for (const match of await openBracket()) await playMatch(db, match.id, seedOf(match.redFighterId) < seedOf(match.blueFighterId) ? { red: 3 } : { blue: 3 });
    const top = seeds[0];
    const semi = (await openBracket()).find((match) => match.redFighterId === top || match.blueFighterId === top);
    expect(semi?.round).toBe(4);
    await withdrawFromDivision(db, WOMENS, { personId: top, reason: "injury" });
    // The semi-final is a forfeit and the bronze match waits for the other
    // semi-final.
    expect((await db.match.findUniqueOrThrow({ where: { id: semi?.id as string } })).endReason).toBe("forfeit");
    await playOut(seeds);
    const bronze = (await stageMatches(db, WOMENS, "bronze"))[0];
    expect(bronze.endReason).toBe("forfeit");
    const shown = await view(db, WOMENS);
    expect(shown.placings?.find((item) => item.fighter.id === top)).toMatchObject({ place: 4, withdrawn: true });
  });

  it("can take the bracket back before any bracket match starts, so the next person moves up", async () => {
    const seeds = await makeBracket("single");
    const x = seeds[0];
    const message = await withdrawFromDivision(db, WOMENS, { personId: x, reason: "left", bracket: "remake" });
    expect(message).toMatch(/bracket was taken back/);
    const shown = await view(db, WOMENS);
    expect(shown.advanced).toBe(false);
    expect(shown.advance?.expect).toHaveLength(6);
    expect(shown.advance?.expect).not.toContain(x);
    await confirmAdvancement(db, WOMENS, { ringNumber: 1, expect: shown.advance?.expect ?? [] });
    expect((await view(db, WOMENS)).people.find((item) => item.id === x)?.withdrawal?.undoBlocked).toBeNull();
  });

  it("cannot take the bracket back once a bracket match has started", async () => {
    const seeds = await makeBracket("single");
    const [match] = await openBracket();
    await playMatch(db, match.id, { red: 3 });
    const x = seeds[0];
    await expect(withdrawFromDivision(db, WOMENS, { personId: x, reason: "left", bracket: "remake" })).rejects.toThrow(/bracket stands/);
  });

  it("is taken back only while nothing that rests on its forfeits has been fought", async () => {
    const seeds = await makeBracket("single");
    const x = seeds[1];
    await withdrawFromDivision(db, WOMENS, { personId: x, reason: "injury", bracket: "forfeit" });
    // Taken back straight away: the forfeit is reopened.
    expect(await undoWithdrawal(db, WOMENS, x)).toMatch(/1 forfeit was reopened/);
    expect((await theirMatches(WOMENS, x))[0]).toMatchObject({ status: "queued", endReason: null });

    await withdrawFromDivision(db, WOMENS, { personId: x, reason: "injury", bracket: "forfeit" });
    // Their opponent goes on and fights the next round.
    await playOut(seeds);
    await expect(undoWithdrawal(db, WOMENS, x)).rejects.toThrow(/cannot be taken back/);
  });
});

describe("in a double elimination bracket", () => {
  it("forfeits their matches in both brackets as they come up, and the bracket runs to the end", async () => {
    const seeds = await makeBracket("double");
    const x = seeds[2];
    await withdrawFromDivision(db, WOMENS, { personId: x, reason: "disqualified", bracket: "forfeit" });
    await playOut(seeds);
    const matches = await theirMatches(WOMENS, x);
    // A first forfeit sends them to the losers bracket, where the next
    // match is forfeited too: two losses and out.
    expect(matches.map((match) => match.bracketPart)).toEqual(["winners", "losers"]);
    expect(matches.every((match) => match.status === "finished" && match.endReason === "forfeit")).toBe(true);
    const shown = await view(db, WOMENS);
    expect(shown.placings).toHaveLength(7);
    expect(shown.placings?.find((item) => item.fighter.id === x)).toMatchObject({ withdrawn: true });
    expect(shown.bracket?.grandFinal?.status).toBe("finished");
  });

  it("forfeits their losers bracket match when they withdraw after a first loss", async () => {
    const seeds = await makeBracket("double");
    const seedOf = (id: string) => seeds.indexOf(id) + 1;
    // The first round: the better seed wins.
    const firstRound = (await openBracket()).filter((match) => match.bracketPart === "winners");
    for (const match of firstRound) await playMatch(db, match.id, seedOf(match.redFighterId) < seedOf(match.blueFighterId) ? { red: 3 } : { blue: 3 });
    const loser = firstRound[0].redFighterId === seeds[seeds.length - 1] || seedOf(firstRound[0].redFighterId) > seedOf(firstRound[0].blueFighterId) ? firstRound[0].redFighterId : firstRound[0].blueFighterId;
    await withdrawFromDivision(db, WOMENS, { personId: loser, reason: "injury" });
    await playOut(seeds);
    const losersMatches = (await theirMatches(WOMENS, loser)).filter((match) => match.bracketPart === "losers");
    expect(losersMatches).toHaveLength(1);
    expect(losersMatches[0].endReason).toBe("forfeit");
    expect((await view(db, WOMENS)).placings).toHaveLength(7);
  });
});

describe("in a division with pools only", () => {
  it("keeps the place their results earn, marked withdrawn", async () => {
    await setDivisionFormat(db, OPEN, { format: "poolsOnly" });
    const [poolA, poolB] = await drawPools();
    const x = poolA[0];
    await withdrawFromDivision(db, OPEN, { personId: x, reason: "injury" });
    for (const members of [poolA, poolB]) {
      for (let winner = 0; winner < members.length; winner++) {
        for (let loser = winner + 1; loser < members.length; loser++) {
          const match = (await stageMatches(db, OPEN, "pool")).find(
            (item) => item.status === "queued" && [item.redFighterId, item.blueFighterId].includes(members[winner]) && [item.redFighterId, item.blueFighterId].includes(members[loser]),
          );
          if (match) await beats(db, OPEN, "pool", members[winner], members[loser]);
        }
      }
    }
    const shown = await view(db, OPEN);
    expect(shown.placings).toHaveLength(8);
    expect(shown.placings?.find((item) => item.fighter.id === x)).toMatchObject({ withdrawn: true });
  });
});

describe("from the whole event, on the check-in page", () => {
  // Someone in the longsword pools, also entered in the women's division,
  // which has not drawn them.
  async function inTwo(): Promise<string> {
    const [poolA] = await drawPools();
    const x = poolA[0];
    await db.entry.create({ data: { eventId: WOMENS, personId: x } });
    return x;
  }

  it("says what happens in each of their divisions before anything changes", async () => {
    const x = await inTwo();
    const preview = await eventWithdrawalPreview(db, x);
    expect(preview.lines.map((line) => [line.divisionId, line.blocked])).toEqual([
      [OPEN, null],
      [WOMENS, null],
    ]);
    expect(preview.lines[0].text).toMatch(/remaining pool matches go to their opponents as forfeits/);
    expect(preview.lines[1].text).toMatch(/left out of the draw/);
    // Nothing changed yet.
    expect(await db.entry.count({ where: { personId: x, status: "withdrawn" } })).toBe(0);
  });

  it("withdraws them from every division at once, with one reason and one private note", async () => {
    const x = await inTwo();
    const message = await withdrawFromEvent(db, x, { reason: "injury", note: SECRET });
    expect(message).toMatch(/is withdrawn from Try-it longsword and Try-it women's longsword\.$/);
    const entries = await db.entry.findMany({ where: { personId: x } });
    expect(entries.map((entry) => [entry.status, entry.withdrawReason, entry.withdrawNote])).toEqual([
      ["withdrawn", "injury", SECRET],
      ["withdrawn", "injury", SECRET],
    ]);
    // In the pools it is the usual choice: their matches are forfeits.
    expect((await theirMatches(OPEN, x)).filter((match) => match.endReason === "forfeit")).toHaveLength(3);
    // The public picture says withdrawn, never why.
    forgetPublicBody();
    expect(JSON.stringify(await loadPublicState(db))).not.toContain("PRIVATE-WITHDRAW");
    // Nothing left to withdraw from.
    expect((await eventWithdrawalPreview(db, x)).lines).toEqual([]);
    await expect(withdrawFromEvent(db, x, { reason: "injury" })).rejects.toThrow(/not entered in any division/);
    // Taken back on each division's page, as before.
    expect(await undoWithdrawal(db, WOMENS, x)).toMatch(/entered in Try-it women's longsword again/);
  });

  it("leaves a division where their match has started, and says so", async () => {
    const x = await inTwo();
    const [first] = await theirMatches(OPEN, x);
    const ring = await db.ring.findUniqueOrThrow({ where: { id: first.ringId } });
    await receiveEntries(db, { ringNumber: ring.number, deviceId: null, sentAt: 1_000, entries: [{ id: "withdraw-event-live-1", matchId: first.id, kind: "clock_start", clockMs: 0, createdAt: 1_000 }] });
    const preview = await eventWithdrawalPreview(db, x);
    expect(preview.lines.find((line) => line.divisionId === OPEN)?.blocked).toMatch(/has started/);
    const message = await withdrawFromEvent(db, x, { reason: "left" });
    expect(message).toMatch(/is withdrawn from Try-it women's longsword\. Still entered: Try-it longsword: .* has started/);
    expect((await db.entry.findUniqueOrThrow({ where: { eventId_personId: { eventId: OPEN, personId: x } } })).status).toBe("entered");
    expect((await db.entry.findUniqueOrThrow({ where: { eventId_personId: { eventId: WOMENS, personId: x } } })).status).toBe("withdrawn");
  });

  it("needs a reason", async () => {
    const x = await inTwo();
    await expect(withdrawFromEvent(db, x, { reason: "bored" })).rejects.toThrow(/Choose why/);
    expect(await db.entry.count({ where: { personId: x, status: "withdrawn" } })).toBe(0);
  });
});
