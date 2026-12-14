// The server's plain number address, such as http://192.168.1.10:3400, for
// a poster by the door and the fighter schedule.
//
// A number with "http://" is the one address every phone can open: a name
// such as openring.local is not found by every phone (many Android phones
// do not look names up that way), and a secure address (https) warns on a
// phone that has not trusted this server.
//
// The app runs in Docker, so it cannot see the computer's own network
// addresses. It learns its number from the addresses screens use to reach
// it: the page being made now, if it was opened at a number, or else the
// last number a phone, a TV or a ring screen used (see noteHost). Null when
// nobody has used a number yet: the desk then says to read it off the
// server's own screen.

const holder = globalThis as unknown as { __plainAddress?: { address: string; at: number } | null };

// The plain number address for a Host header, or null when the host is a
// name, the computer itself (127.0.0.1) or not an address at all. The port
// is the one in the header, unless it was the secure address's (no port,
// 443) or the plain web port (80): those are 3400, the app's own port.
export function plainNumberAddress(host: string | null | undefined): string | null {
  if (!host) return null;
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?::(\d{1,5}))?$/.exec(host.trim());
  if (!match) return null;
  const parts = match.slice(1, 5).map(Number);
  if (parts.some((part) => part > 255)) return null;
  if (parts[0] === 127 || parts[0] === 0) return null;
  const port = match[5] && match[5] !== "80" && match[5] !== "443" ? Number(match[5]) : 3400;
  if (port < 1 || port > 65535) return null;
  return `http://${parts.join(".")}:${port}`;
}

// Remembers the number address a screen used to reach the server, if it
// used one.
export function noteHost(host: string | null | undefined, now = Date.now()): void {
  const address = plainNumberAddress(host);
  if (address) holder.__plainAddress = { address, at: now };
}

// The server's plain number address: from this request's own host when
// that is a number, else the last one a screen used, else null.
export function knownPlainAddress(host?: string | null): string | null {
  return plainNumberAddress(host) ?? holder.__plainAddress?.address ?? null;
}

// Forgets what was learnt, for the tests.
export function forgetPlainAddress(): void {
  holder.__plainAddress = null;
}
