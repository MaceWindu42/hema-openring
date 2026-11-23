// The outbox's sums: sequence numbers, tombstones, batches and catching up.
import { describe, expect, it } from "vitest";
import { LINK_LIMITS, scoringAddress, type BuiltObject } from "./contract";
import { batches, catchUp, dueRows, reconcile, toOutgoing, utf8Bytes, type OutboxRow } from "./outbox";

const hashOf = (object: BuiltObject) => JSON.stringify([object.divisionId, object.data]);
const match = (id: string, score: number): BuiltObject => ({ kind: "match", id, divisionId: "div-1", data: { a: { entrantId: "e1", score }, b: { deskId: "p2" }, status: "live" } });

function apply(stored: OutboxRow[], built: BuiltObject[]): OutboxRow[] {
  const { created, changed } = reconcile(stored, built, hashOf);
  const byKey = new Map(stored.map((row) => [`${row.kind}|${row.objectId}`, row]));
  for (const row of [...created, ...changed]) byKey.set(`${row.kind}|${row.objectId}`, row);
  return [...byKey.values()];
}
const acknowledge = (rows: OutboxRow[]) => rows.map((row) => ({ ...row, sentSeq: row.seq }));

describe("sequence numbers", () => {
  it("start at 1, rise by one for each change, and stay put when nothing changed", () => {
    let rows = apply([], [match("m1", 0)]);
    expect(rows).toMatchObject([{ objectId: "m1", seq: 1, sentSeq: 0, deleted: false }]);
    rows = apply(acknowledge(rows), [match("m1", 0)]);
    expect(rows[0]).toMatchObject({ seq: 1, sentSeq: 1 });
    expect(dueRows(rows)).toEqual([]);
    rows = apply(rows, [match("m1", 3)]);
    expect(rows[0]).toMatchObject({ seq: 2, sentSeq: 1 });
    rows = apply(rows, [match("m1", 4)]);
    expect(rows[0].seq).toBe(3);
    expect(dueRows(rows).map((row) => row.seq)).toEqual([3]);
  });

  it("take an object back with a tombstone one higher, keeping its division, and bring it back one higher again", () => {
    let rows = acknowledge(apply([], [match("m1", 0), match("m2", 0)]));
    rows = apply(rows, [match("m1", 0)]);
    const gone = rows.find((row) => row.objectId === "m2");
    expect(gone).toMatchObject({ seq: 2, deleted: true, divisionId: "div-1", data: "" });
    expect(toOutgoing(gone as OutboxRow)).toEqual({ kind: "match", id: "m2", seq: 2, divisionId: "div-1", deleted: true });
    rows = apply(acknowledge(rows), [match("m1", 0)]);
    expect(dueRows(rows)).toEqual([]);
    rows = apply(rows, [match("m1", 0), match("m2", 1)]);
    expect(rows.find((row) => row.objectId === "m2")).toMatchObject({ seq: 3, deleted: false });
  });

  it("never pass the largest number the website takes", () => {
    const rows = apply([{ kind: "match", objectId: "m1", divisionId: "div-1", seq: LINK_LIMITS.seqMax, hash: "old", deleted: false, data: "{}", sentSeq: 0, rejectedSeq: 0 }], [match("m1", 1)]);
    expect(rows[0].seq).toBe(LINK_LIMITS.seqMax);
  });

  it("leave an object the website refused until it changes", () => {
    let rows = apply([], [match("m1", 0)]);
    rows = rows.map((row) => ({ ...row, rejectedSeq: row.seq }));
    expect(dueRows(rows)).toEqual([]);
    rows = apply(rows, [match("m1", 2)]);
    expect(dueRows(rows).map((row) => row.seq)).toEqual([2]);
  });

  it("send people added at the desk and matches before what points at them", () => {
    const rows = apply(
      [],
      [
        { kind: "tournament_state", id: "tournament", divisionId: null, data: { status: "live", at: "2026-12-05T16:00:00Z" } },
        { kind: "ring", id: "ring-1", divisionId: null, data: { name: "Ring 1" } },
        match("m1", 0),
        { kind: "desk_entrant", id: "p2", divisionId: null, data: { name: "Dana Walk-In" } },
      ],
    );
    expect(dueRows(rows).map((row) => row.kind)).toEqual(["desk_entrant", "match", "ring", "tournament_state"]);
  });
});

describe("batches", () => {
  const many = (count: number, size = 10) =>
    apply(
      [],
      Array.from({ length: count }, (_, index) => ({ kind: "desk_entrant" as const, id: `p${index}`, divisionId: null, data: { name: "x".repeat(size) } })),
    );

  it("hold at most 200 objects", () => {
    const groups = batches(dueRows(many(450)));
    expect(groups.map((group) => group.length)).toEqual([200, 200, 50]);
  });

  it("keep each request body under the size limit", () => {
    const groups = batches(dueRows(many(120, 20_000)));
    expect(groups.length).toBeGreaterThan(1);
    for (const group of groups) {
      const body = JSON.stringify({ objects: group.map(toOutgoing) });
      expect(utf8Bytes(body)).toBeLessThan(LINK_LIMITS.bodyBytes);
    }
    expect(groups.flat()).toHaveLength(120);
  });

  it("follow a smaller batch size after the website said a send was too large", () => {
    expect(batches(dueRows(many(30)), 12).map((group) => group.length)).toEqual([12, 12, 6]);
  });
});

describe("catching up with what the website holds", () => {
  const row = (objectId: string, seq: number, sentSeq: number, deleted = false): OutboxRow => ({ kind: "match", objectId, divisionId: "d", seq, hash: "h", deleted, data: deleted ? "" : "{}", sentSeq, rejectedSeq: 0 });

  it("acknowledges what the website already holds at the same number", () => {
    expect(catchUp([row("m1", 4, 0)], [{ kind: "match", id: "m1", seq: 4, deleted: false }])).toEqual([row("m1", 4, 4)]);
  });

  it("starts above a higher number the website holds, as after a restore from an older backup", () => {
    const [fixed] = catchUp([row("m1", 4, 4)], [{ kind: "match", id: "m1", seq: 9, deleted: false }]);
    expect(fixed.seq).toBe(10);
    expect(dueRows([fixed])).toHaveLength(1);
  });

  it("sends again what the website lost or holds an older copy of", () => {
    expect(catchUp([row("m1", 4, 4)], [])).toEqual([row("m1", 4, 0)]);
    expect(catchUp([row("m1", 4, 4)], [{ kind: "match", id: "m1", seq: 2, deleted: false }])).toEqual([row("m1", 4, 2)]);
  });

  it("needs no tombstone for something the website never had", () => {
    expect(catchUp([row("m1", 3, 0, true)], [])).toEqual([row("m1", 3, 3, true)]);
  });

  it("sends a tombstone one higher when the website still shows something taken back at the same number", () => {
    const [fixed] = catchUp([row("m1", 3, 3, true)], [{ kind: "match", id: "m1", seq: 3, deleted: false }]);
    expect(fixed).toMatchObject({ seq: 4, sentSeq: 3, deleted: true });
  });
});

describe("the address an organiser types", () => {
  it("takes the site address or the full scoring address", () => {
    expect(scoringAddress("https://club.example")).toBe("https://club.example/api/scoring/v1");
    expect(scoringAddress(" https://club.example/ ")).toBe("https://club.example/api/scoring/v1");
    expect(scoringAddress("https://club.example/api/scoring/v1/")).toBe("https://club.example/api/scoring/v1");
    expect(scoringAddress("http://localhost:3401/api/scoring/v1")).toBe("http://localhost:3401/api/scoring/v1");
  });

  it("refuses what is not a web address, in plain words", () => {
    expect(() => scoringAddress("club.example")).toThrow(/not a web address/);
    expect(() => scoringAddress("ftp://club.example")).toThrow(/https/);
    expect(() => scoringAddress("https://user:secret@club.example")).toThrow(/access code goes in its own box/);
    expect(() => scoringAddress("https://club.example/?code=1")).toThrow(/\?/);
    expect(() => scoringAddress("")).toThrow(/Type/);
  });
});
