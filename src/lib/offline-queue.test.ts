import { describe, expect, it } from "vitest";
import { newEntryId, OfflineQueue, type QueueStore, type SendOutcome } from "./offline-queue";
import type { EntryVerdict, WireEntry } from "./ring-types";

// Stands in for the device's saved storage.
class MemoryStore implements QueueStore {
  value: string | null = null;
  failWrites = false;
  read() {
    return this.value;
  }
  write(value: string) {
    if (this.failWrites) throw new Error("storage is full");
    this.value = value;
  }
}

// Stands in for the server: it keeps what it is given, skips ids it already
// has, and can be switched offline. "loseAnswer" stores the batch and then
// drops the reply, which is what a connection that dies mid-request does.
class FakeServer {
  stored: WireEntry[] = [];
  online = true;
  loseAnswer = false;
  refuse: string | null = null;
  rejectIds = new Set<string>();
  calls: string[][] = [];

  send = async (entries: WireEntry[]): Promise<SendOutcome> => {
    this.calls.push(entries.map((entry) => entry.id));
    if (!this.online) return { kind: "offline" };
    if (this.refuse) return { kind: "refused", message: this.refuse };
    const verdicts: EntryVerdict[] = entries.map((entry) => {
      if (this.rejectIds.has(entry.id)) return { status: "rejected", reason: "not allowed" };
      if (this.stored.some((kept) => kept.id === entry.id)) return { status: "duplicate" };
      this.stored.push(entry);
      return { status: "accepted" };
    });
    if (this.loseAnswer) throw new Error("connection lost");
    return { kind: "delivered", verdicts };
  };

  get ids() {
    return this.stored.map((entry) => entry.id);
  }
}

let counter = 0;
const entry = (id = `entry-${++counter}`): WireEntry => ({
  id,
  matchId: "match-1",
  kind: "no_exchange",
  clockMs: 0,
  createdAt: 1000,
});

describe("the offline queue", () => {
  it("sends entries in the order they were made", async () => {
    const server = new FakeServer();
    const queue = new OfflineQueue(new MemoryStore(), server.send);
    queue.add(entry("a"));
    queue.add(entry("b"));
    queue.add(entry("c"));
    const result = await queue.flush();
    expect(result).toMatchObject({ status: "sent", sent: 3 });
    expect(server.ids).toEqual(["a", "b", "c"]);
    expect(queue.size).toBe(0);
  });

  it("does nothing when there is nothing to send", async () => {
    const server = new FakeServer();
    const queue = new OfflineQueue(new MemoryStore(), server.send);
    expect(await queue.flush()).toMatchObject({ status: "empty", sent: 0 });
    expect(server.calls).toHaveLength(0);
  });

  it("keeps everything while offline and sends it all, in order, on reconnect", async () => {
    const server = new FakeServer();
    server.online = false;
    const queue = new OfflineQueue(new MemoryStore(), server.send);
    queue.add(entry("a"));
    expect((await queue.flush()).status).toBe("offline");
    queue.add(entry("b"));
    queue.add(entry("c"));
    expect((await queue.flush()).status).toBe("offline");
    expect(queue.pending.map((item) => item.id)).toEqual(["a", "b", "c"]);
    expect(server.ids).toEqual([]);

    server.online = true;
    expect(await queue.flush()).toMatchObject({ status: "sent", sent: 3 });
    expect(server.ids).toEqual(["a", "b", "c"]);
    expect(queue.size).toBe(0);
  });

  it("survives a page reload: a new queue on the same storage picks up where the old one stopped", async () => {
    const store = new MemoryStore();
    const server = new FakeServer();
    server.online = false;
    const before = new OfflineQueue(store, server.send);
    before.add(entry("a"));
    before.add(entry("b"));
    await before.flush();

    // The page reloads: the old queue object is gone, the storage is not.
    const after = new OfflineQueue(store, server.send);
    expect(after.pending.map((item) => item.id)).toEqual(["a", "b"]);
    server.online = true;
    await after.flush();
    expect(server.ids).toEqual(["a", "b"]);

    // And a reload after sending does not bring anything back.
    expect(new OfflineQueue(store, server.send).size).toBe(0);
  });

  it("saves each entry before add returns", () => {
    const store = new MemoryStore();
    const queue = new OfflineQueue(store, new FakeServer().send);
    queue.add(entry("a"));
    expect(JSON.parse(store.value ?? "[]")).toHaveLength(1);
  });

  it("does not duplicate anything when the server stored a batch but the answer was lost", async () => {
    const server = new FakeServer();
    const queue = new OfflineQueue(new MemoryStore(), server.send);
    queue.add(entry("a"));
    queue.add(entry("b"));

    server.loseAnswer = true;
    expect((await queue.flush()).status).toBe("offline");
    // The server has them, but the queue cannot know that, so it keeps them.
    expect(server.ids).toEqual(["a", "b"]);
    expect(queue.size).toBe(2);

    server.loseAnswer = false;
    queue.add(entry("c"));
    expect(await queue.flush()).toMatchObject({ status: "sent", sent: 3 });
    expect(server.ids).toEqual(["a", "b", "c"]);
    expect(queue.size).toBe(0);
  });

  it("never runs two sends at once, so batches cannot overtake each other", async () => {
    const server = new FakeServer();
    const queue = new OfflineQueue(new MemoryStore(), server.send);
    queue.add(entry("a"));
    const first = queue.flush();
    const second = queue.flush();
    expect(second).toBe(first);
    await first;
    expect(server.calls).toHaveLength(1);
  });

  it("keeps an entry that was added while a batch was on its way", async () => {
    const server = new FakeServer();
    const queue = new OfflineQueue(new MemoryStore(), server.send);
    queue.add(entry("a"));
    const flushing = queue.flush();
    queue.add(entry("b"));
    await flushing;
    expect(server.ids).toEqual(["a"]);
    expect(queue.pending.map((item) => item.id)).toEqual(["b"]);
    await queue.flush();
    expect(server.ids).toEqual(["a", "b"]);
  });

  it("sends a long queue in batches, still in order", async () => {
    const server = new FakeServer();
    const queue = new OfflineQueue(new MemoryStore(), server.send, 2);
    for (const id of ["a", "b", "c", "d", "e"]) queue.add(entry(id));
    await queue.flush();
    expect(queue.pending.map((item) => item.id)).toEqual(["c", "d", "e"]);
    await queue.flush();
    await queue.flush();
    expect(server.ids).toEqual(["a", "b", "c", "d", "e"]);
    expect(server.calls).toEqual([["a", "b"], ["c", "d"], ["e"]]);
  });

  it("drops an entry the server will not store and reports it, without blocking the rest", async () => {
    const server = new FakeServer();
    server.rejectIds.add("b");
    const queue = new OfflineQueue(new MemoryStore(), server.send);
    for (const id of ["a", "b", "c"]) queue.add(entry(id));
    const result = await queue.flush();
    expect(result.sent).toBe(3);
    expect(result.rejected.map((item) => item.entry.id)).toEqual(["b"]);
    expect(result.rejected[0].reason).toBe("not allowed");
    expect(server.ids).toEqual(["a", "c"]);
    expect(queue.size).toBe(0);
  });

  it("keeps everything when the server refuses the device", async () => {
    const server = new FakeServer();
    server.refuse = "signed out";
    const queue = new OfflineQueue(new MemoryStore(), server.send);
    queue.add(entry("a"));
    expect(await queue.flush()).toMatchObject({ status: "refused", message: "signed out" });
    expect(queue.size).toBe(1);
  });

  it("only removes entries the server answered for", async () => {
    const queue = new OfflineQueue(new MemoryStore(), async () => ({
      kind: "delivered",
      verdicts: [{ status: "accepted" }],
    }));
    queue.add(entry("a"));
    queue.add(entry("b"));
    await queue.flush();
    expect(queue.pending.map((item) => item.id)).toEqual(["b"]);
  });

  it("ignores the same entry added twice", () => {
    const queue = new OfflineQueue(new MemoryStore(), new FakeServer().send);
    const one = entry("a");
    queue.add(one);
    queue.add(one);
    expect(queue.size).toBe(1);
  });

  it("starts empty if the saved queue cannot be read", () => {
    const store = new MemoryStore();
    store.value = "{not json";
    expect(new OfflineQueue(store, new FakeServer().send).size).toBe(0);
  });

  it("keeps working in memory if the device cannot save, and says so", async () => {
    const store = new MemoryStore();
    store.failWrites = true;
    const server = new FakeServer();
    const queue = new OfflineQueue(store, server.send);
    queue.add(entry("a"));
    expect(queue.saveFailed).toBe(true);
    await queue.flush();
    expect(server.ids).toEqual(["a"]);
  });

  it("makes ids that the server accepts and that do not repeat", () => {
    const ids = new Set(Array.from({ length: 500 }, () => newEntryId()));
    expect(ids.size).toBe(500);
    for (const id of ids) expect(id).toMatch(/^[a-f0-9]{32}$/);
  });
});
