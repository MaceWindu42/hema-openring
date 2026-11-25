// Moves saved entries from scoring.db-wal into scoring.db, beside the
// server rather than in its way.
//
// In WAL mode a saved entry is appended to the -wal file, and now and then
// the pages there are copied into the data file itself (a "checkpoint"),
// which ends with a wait until the storage has them. SQLite normally does
// that inside whichever save goes over 1000 pages, on the server's one
// thread: on a slow USB stick that copy can take several seconds, and the
// server answers nobody meanwhile. So the app's connection never does it
// (wal_autocheckpoint = 0), and a worker thread with its own connection
// does a small one every few seconds instead. A checkpoint of this kind
// ("PASSIVE") never holds up a save.
//
// If the worker cannot start or stops, the app's connection goes back to
// SQLite's usual checkpoints, so the -wal file never grows without end.
import { Worker } from "node:worker_threads";

export const CHECKPOINT_EVERY_MS = 5000;

// Runs in the worker. Plain JavaScript, so it needs no build step: the
// module is found from the app's folder, as the app itself finds it.
const WORKER_SOURCE = `
const { parentPort, workerData } = require("node:worker_threads");
const Database = require("better-sqlite3");
const db = new Database(workerData.file, { timeout: 1000 });
db.pragma("synchronous = FULL");
const timer = setInterval(() => {
  try {
    db.pragma("wal_checkpoint(PASSIVE)");
  } catch (error) {
    // Busy or locked: the next turn tries again.
  }
}, workerData.everyMs);
parentPort.on("message", (message) => {
  if (message !== "stop") return;
  clearInterval(timer);
  try { db.close(); } catch (error) {}
  parentPort.close();
});
`;

export interface Checkpointer {
  stop(): Promise<void>;
}

// Starts the worker for a data file. onFailure is called once if the worker
// cannot start or stops by itself.
export function startCheckpointer(file: string, onFailure: (error: unknown) => void, everyMs = CHECKPOINT_EVERY_MS): Checkpointer {
  let stopping = false;
  let failed = false;
  const fail = (error: unknown) => {
    if (stopping || failed) return;
    failed = true;
    onFailure(error);
  };
  let worker: Worker;
  try {
    worker = new Worker(WORKER_SOURCE, { eval: true, workerData: { file, everyMs } });
  } catch (error) {
    fail(error);
    return { stop: async () => undefined };
  }
  worker.unref();
  worker.on("error", fail);
  worker.on("exit", (code) => fail(new Error(`The checkpoint worker stopped (${code}).`)));
  return {
    stop: async () => {
      if (stopping) return;
      stopping = true;
      const ended = new Promise<void>((resolve) => worker.once("exit", () => resolve()));
      worker.postMessage("stop");
      // A worker that does not end by itself within a second is ended.
      const timer = setTimeout(() => void worker.terminate(), 1000);
      await ended;
      clearTimeout(timer);
    },
  };
}
