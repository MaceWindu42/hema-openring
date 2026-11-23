// The outbox: what has been sent to the website and what is waiting.
//
// Each object this app sends keeps a sequence number ("seq") that goes up by
// one each time the object changes, and the number the website last
// acknowledged ("sentSeq"). Anything whose seq is above sentSeq is due. The
// website only replaces an object when the seq it is sent is higher than
// the one it holds (section 9 of the agreement), so a resend is harmless and
// an old copy arriving late changes nothing.
//
// Plain functions: no database, no network. The server keeps the rows in
// the data file (the LinkObject table), so the numbers survive a restart.
import { LINK_LIMITS, SEND_ORDER, type BuiltObject, type ObjectKind, type OutgoingObject } from "./contract";

export interface OutboxRow {
  kind: ObjectKind;
  objectId: string;
  divisionId: string | null;
  seq: number;
  hash: string;
  deleted: boolean;
  // The object's data as JSON at this seq. Empty for a tombstone.
  data: string;
  sentSeq: number;
  rejectedSeq: number;
}

export const rowKey = (row: { kind: string; objectId?: string; id?: string }) => `${row.kind}|${row.objectId ?? row.id}`;

export interface Reconciled {
  // New rows, and rows whose seq went up (changed, or taken back).
  created: OutboxRow[];
  changed: OutboxRow[];
}

// Compares what is built now with what is stored. A new object starts at
// seq 1. A changed one goes up by one. One that is no longer built is taken
// back with a tombstone, one higher again. "hashOf" fingerprints an object.
export function reconcile(stored: readonly OutboxRow[], built: readonly BuiltObject[], hashOf: (object: BuiltObject) => string): Reconciled {
  const byKey = new Map(stored.map((row) => [rowKey(row), row]));
  const seen = new Set<string>();
  const created: OutboxRow[] = [];
  const changed: OutboxRow[] = [];
  for (const object of built) {
    const key = rowKey(object);
    if (seen.has(key)) continue;
    seen.add(key);
    const hash = hashOf(object);
    const row = byKey.get(key);
    if (!row) {
      created.push({
        kind: object.kind,
        objectId: object.id,
        divisionId: object.divisionId,
        seq: 1,
        hash,
        deleted: false,
        data: JSON.stringify(object.data),
        sentSeq: 0,
        rejectedSeq: 0,
      });
    } else if (row.deleted || row.hash !== hash) {
      changed.push({ ...row, divisionId: object.divisionId, seq: nextSeq(row.seq), hash, deleted: false, data: JSON.stringify(object.data) });
    }
  }
  for (const row of stored) {
    if (row.deleted || seen.has(rowKey(row))) continue;
    // Keeps its divisionId: a pool, bracket, placing or division state is
    // refused without one, even when it is being taken back.
    changed.push({ ...row, seq: nextSeq(row.seq), hash: "deleted", deleted: true, data: "" });
  }
  return { created, changed };
}

function nextSeq(seq: number): number {
  return Math.min(seq + 1, LINK_LIMITS.seqMax);
}

// Rows the website has not acknowledged at their present seq, and has not
// refused at it either. A refused object waits until it changes again.
export function dueRows(rows: readonly OutboxRow[]): OutboxRow[] {
  const order = (kind: ObjectKind) => SEND_ORDER.indexOf(kind);
  return rows
    .filter((row) => row.seq > row.sentSeq && row.seq !== row.rejectedSeq)
    .sort((a, b) => order(a.kind) - order(b.kind) || a.objectId.localeCompare(b.objectId));
}

export function toOutgoing(row: OutboxRow): OutgoingObject {
  const item: OutgoingObject = { kind: row.kind, id: row.objectId, seq: row.seq };
  if (row.divisionId !== null) item.divisionId = row.divisionId;
  if (row.deleted) item.deleted = true;
  else item.data = JSON.parse(row.data) as Record<string, unknown>;
  return item;
}

// Splits what is due into requests that keep to the website's limits: at
// most "maxObjects" objects, and a body comfortably under the size limit.
export function batches(rows: readonly OutboxRow[], maxObjects: number = LINK_LIMITS.objectsPerBatch, maxBytes = Math.floor(LINK_LIMITS.bodyBytes * 0.9)): OutboxRow[][] {
  const out: OutboxRow[][] = [];
  let current: OutboxRow[] = [];
  let bytes = 20;
  for (const row of rows) {
    const size = utf8Bytes(JSON.stringify(toOutgoing(row))) + 1;
    if (current.length > 0 && (current.length >= maxObjects || bytes + size > maxBytes)) {
      out.push(current);
      current = [];
      bytes = 20;
    }
    current.push(row);
    bytes += size;
  }
  if (current.length > 0) out.push(current);
  return out;
}

const encoder = new TextEncoder();
export const utf8Bytes = (text: string) => encoder.encode(text).length;

export interface RemoteObject {
  kind: string;
  id: string;
  seq: number;
  deleted: boolean;
}

// After a restart, a change of address or code, or time offline: lines the
// outbox up with what the website says it holds (GET /objects, section 12).
//   The website holds the same seq: acknowledged, unless one side is a
//   tombstone and the other is not, which is sent again one higher.
//   The website holds a higher seq (this app was put back from an older
//   backup, say): the seq is raised above it and the object sent again.
//   The website holds a lower seq, or nothing: sent again. A tombstone for
//   something the website never had needs no sending.
// Objects the website holds that this app knows nothing about are left
// alone: they may belong to another scoring computer on the same
// tournament. Returns the rows that changed.
export function catchUp(stored: readonly OutboxRow[], remote: readonly RemoteObject[]): OutboxRow[] {
  const held = new Map(remote.map((item) => [`${item.kind}|${item.id}`, item]));
  const out: OutboxRow[] = [];
  for (const row of stored) {
    const there = held.get(rowKey(row));
    let next: OutboxRow = row;
    if (!there) {
      next = row.deleted ? { ...row, sentSeq: row.seq } : { ...row, sentSeq: 0 };
    } else if (there.seq > row.seq) {
      next = row.deleted && there.deleted ? { ...row, seq: there.seq, sentSeq: there.seq } : { ...row, seq: nextSeq(there.seq), sentSeq: Math.min(row.sentSeq, there.seq) };
    } else if (there.seq === row.seq) {
      next = there.deleted === row.deleted ? { ...row, sentSeq: row.seq } : { ...row, seq: nextSeq(row.seq), sentSeq: row.seq };
    } else {
      next = { ...row, sentSeq: Math.min(row.sentSeq, there.seq) };
    }
    if (next.seq !== row.seq || next.sentSeq !== row.sentSeq) out.push(next);
  }
  return out;
}
