// Signed tokens for cookies. A token is the data plus a signature made with
// the server's secret, so a browser cannot change it or make one up.
import crypto from "node:crypto";

export interface TokenData {
  // "org" for an organiser session, "dev" for a ring device.
  t: "org" | "dev";
  id: string;
  // When the token stops working, in milliseconds since 1970.
  exp: number;
  // An organiser's sign-in count (Staff.signInEpoch) when the token was
  // made. Left out by tokens from before it existed, which count as 0.
  e?: number;
}

function signature(body: string, secret: Buffer): Buffer {
  return crypto.createHmac("sha256", secret).update(body).digest();
}

export function signToken(data: TokenData, secret: Buffer): string {
  const body = Buffer.from(JSON.stringify(data), "utf8").toString("base64url");
  return `${body}.${signature(body, secret).toString("base64url")}`;
}

export function verifyToken(token: string | null | undefined, secret: Buffer, now = Date.now()): TokenData | null {
  if (!token || token.length > 1000) return null;
  const dot = token.indexOf(".");
  if (dot <= 0) return null;
  const body = token.slice(0, dot);
  let given: Buffer;
  try {
    given = Buffer.from(token.slice(dot + 1), "base64url");
  } catch {
    return null;
  }
  const expected = signature(body, secret);
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null;
  try {
    const data = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as TokenData;
    if ((data.t !== "org" && data.t !== "dev") || typeof data.id !== "string" || typeof data.exp !== "number") {
      return null;
    }
    if (data.e !== undefined && !Number.isInteger(data.e)) {
      return null;
    }
    if (data.exp < now) return null;
    return data;
  } catch {
    return null;
  }
}
