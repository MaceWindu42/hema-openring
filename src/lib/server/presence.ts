// When each screen was last heard from, kept in memory only.
//
// Every ring screen asks the server for news every second or two. Writing
// "last seen" to the data file each time meant a write, and on a slow USB
// stick a wait for the stick, many times a second: the server stalled while
// it waited, and every screen saw it as a dropped connection. Nothing needs
// these times after a restart (a screen that is still there is heard from
// again within seconds), so they are never written. The time stored in the
// data file is when the screen entered the code or chose its ring, and the
// later of the two counts.
interface Presence {
  devices: Map<string, number>;
  rings: Map<string, number>;
  // Which admitted screen was last heard from at each network address,
  // and with which event code (its codeEpoch). A ring station's own
  // program asks the server from the same address as its browser, so this
  // tells the server which screen, and which ring, a station is, and that
  // the station has joined the event (see src/lib/server/stations.ts).
  joined: Map<string, { deviceId: string; epoch: number; at: number }>;
}

const holder = globalThis as unknown as { __openringPresence?: Presence };

function store(): Presence {
  holder.__openringPresence ??= { devices: new Map(), rings: new Map(), joined: new Map() };
  return holder.__openringPresence;
}

const ringKey = (deviceId: string, ringNumber: number) => `${deviceId}:${ringNumber}`;

export function noteDeviceSeen(deviceId: string, now = Date.now()): void {
  store().devices.set(deviceId, now);
}

export function noteRingSeen(deviceId: string, ringNumber: number, now = Date.now()): void {
  store().rings.set(ringKey(deviceId, ringNumber), now);
}

// An admitted screen asked from this address.
export function noteJoinedAddress(address: string, deviceId: string, epoch: number, now = Date.now()): void {
  const key = address.trim().toLowerCase().replace(/^::ffff:(?=[0-9.]+$)/, "").slice(0, 64);
  if (!key || key === "unknown") return;
  const joined = store().joined;
  if (!joined.has(key) && joined.size > 1000) joined.clear();
  joined.set(key, { deviceId, epoch, at: now });
}

// The admitted screen last heard from at this address, if any.
export function joinedAt(address: string): { deviceId: string; epoch: number; at: number } | null {
  return store().joined.get(address.trim().toLowerCase().replace(/^::ffff:(?=[0-9.]+$)/, "")) ?? null;
}

// Every address an admitted screen was heard from within the last
// WITHINMS, with the screen: for the desk's Ring stations page, which also
// lists ring screens that have no ring station program reporting.
export function recentJoined(now = Date.now(), withinMs = 2 * 60 * 1000): { address: string; deviceId: string; epoch: number; at: number }[] {
  return [...store().joined.entries()].filter(([, seen]) => now - seen.at < withinMs).map(([address, seen]) => ({ address, ...seen }));
}

// When a screen was last heard from, on the server's clock.
export function deviceSeenAt(device: { id: string; lastSeenAt: Date }): number {
  return Math.max(device.lastSeenAt.getTime(), store().devices.get(device.id) ?? 0);
}

// When a ring's scorekeeper screen was last heard from asking for that ring.
export function ringSeenAt(claim: { deviceId: string; ringNumber: number; lastSeenAt: Date }): number {
  return Math.max(claim.lastSeenAt.getTime(), store().rings.get(ringKey(claim.deviceId, claim.ringNumber)) ?? 0);
}

// Forgets everything. For tests.
export function forgetPresence(): void {
  holder.__openringPresence = undefined;
}
