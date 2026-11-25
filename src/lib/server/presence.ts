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
}

const holder = globalThis as unknown as { __openringPresence?: Presence };

function store(): Presence {
  holder.__openringPresence ??= { devices: new Map(), rings: new Map() };
  return holder.__openringPresence;
}

const ringKey = (deviceId: string, ringNumber: number) => `${deviceId}:${ringNumber}`;

export function noteDeviceSeen(deviceId: string, now = Date.now()): void {
  store().devices.set(deviceId, now);
}

export function noteRingSeen(deviceId: string, ringNumber: number, now = Date.now()): void {
  store().rings.set(ringKey(deviceId, ringNumber), now);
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
