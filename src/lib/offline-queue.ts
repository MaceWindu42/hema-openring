// The scorekeeper's offline queue.
//
// Every entry the scorekeeper makes goes into this queue first and is saved
// on the device straight away, so it survives a page reload or a restart.
// The queue is then sent to the server in order. An entry only leaves the
// queue when the server has answered for it, so a dropped connection loses
// nothing. Sending the same entry twice is harmless because the server skips
// ids it already has.
//
// The queue knows nothing about browsers or the network: it is given
// somewhere to save itself and a function that sends a batch. That keeps it
// easy to test.
import type { EntryVerdict, WireEntry } from "./ring-types";

export interface QueueStore {
  read(): string | null;
  write(value: string): void;
}

export type SendOutcome =
  // The server answered with one verdict per entry, in order.
  | { kind: "delivered"; verdicts: EntryVerdict[] }
  // No answer (no network, or the server is down). Try again later.
  | { kind: "offline" }
  // The server answered but refused the whole batch, for example because
  // this device has been signed out. Keep everything and tell the person.
  | { kind: "refused"; message: string };

export type SendBatch = (entries: WireEntry[]) => Promise<SendOutcome>;

export interface RejectedEntry {
  entry: WireEntry;
  reason: string;
}

export interface FlushResult {
  status: "empty" | "sent" | "offline" | "refused";
  // How many entries left the queue.
  sent: number;
  // Entries the server would not store. They have left the queue.
  rejected: RejectedEntry[];
  message?: string;
}

export class OfflineQueue {
  private items: WireEntry[] = [];
  private inFlight: Promise<FlushResult> | null = null;
  // True if the last attempt to save the queue on the device failed.
  saveFailed = false;

  constructor(
    private readonly store: QueueStore,
    private readonly send: SendBatch,
    private readonly batchSize = 50,
  ) {
    this.items = this.load();
  }

  private load(): WireEntry[] {
    try {
      const text = this.store.read();
      if (!text) return [];
      const parsed: unknown = JSON.parse(text);
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(
        (item): item is WireEntry =>
          typeof item === "object" && item !== null && typeof (item as WireEntry).id === "string",
      );
    } catch {
      return [];
    }
  }

  private save(): void {
    try {
      this.store.write(JSON.stringify(this.items));
      this.saveFailed = false;
    } catch {
      // The entries are still in memory and will still be sent.
      this.saveFailed = true;
    }
  }

  // Entries waiting to be sent, oldest first.
  get pending(): readonly WireEntry[] {
    return this.items;
  }

  get size(): number {
    return this.items.length;
  }

  // Adds an entry and saves the queue before returning.
  add(entry: WireEntry): void {
    if (this.items.some((item) => item.id === entry.id)) return;
    this.items = [...this.items, entry];
    this.save();
  }

  // Sends the oldest entries. Only one send runs at a time: a second call
  // while one is under way waits for the same answer, so batches can never
  // overtake each other.
  flush(): Promise<FlushResult> {
    if (this.inFlight) return this.inFlight;
    const run = this.flushOnce().finally(() => {
      this.inFlight = null;
    });
    this.inFlight = run;
    return run;
  }

  private async flushOnce(): Promise<FlushResult> {
    if (this.items.length === 0) return { status: "empty", sent: 0, rejected: [] };
    const batch = this.items.slice(0, this.batchSize);

    let outcome: SendOutcome;
    try {
      outcome = await this.send(batch);
    } catch {
      outcome = { kind: "offline" };
    }
    if (outcome.kind === "offline") return { status: "offline", sent: 0, rejected: [] };
    if (outcome.kind === "refused") return { status: "refused", sent: 0, rejected: [], message: outcome.message };

    // Remove exactly the entries the server answered for. Anything added
    // while the batch was on its way stays in the queue.
    const answered = new Set<string>();
    const rejected: RejectedEntry[] = [];
    batch.forEach((entry, index) => {
      const verdict = outcome.verdicts[index];
      if (!verdict) return;
      answered.add(entry.id);
      if (verdict.status === "rejected") rejected.push({ entry, reason: verdict.reason });
    });
    this.items = this.items.filter((item) => !answered.has(item.id));
    this.save();
    return { status: "sent", sent: answered.size, rejected };
  }
}

// A random id for an entry. Does not use crypto.randomUUID, which browsers
// only offer on https pages, and ring devices reach the server over plain
// http on the hall's private network.
export function newEntryId(): string {
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  let text = "";
  for (const byte of bytes) text += byte.toString(16).padStart(2, "0");
  return text;
}
