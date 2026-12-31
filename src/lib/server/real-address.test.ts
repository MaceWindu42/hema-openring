// Nobody can choose the address they are counted under.
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { forgetProxyKey, startRealAddresses } from "./real-address";

const KEY = "ab".repeat(32);
const folder = fs.mkdtempSync(path.join(os.tmpdir(), "openring-address-"));
const before = process.env.OPENRING_CERTIFICATE_FILE;
let server: http.Server;

// What the app would read, for a request with these headers.
async function seen(headers: Record<string, string>): Promise<{ address: string; key: boolean }> {
  forgetProxyKey();
  const response = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`, { headers });
  return (await response.json()) as { address: string; key: boolean };
}

beforeAll(async () => {
  process.env.OPENRING_CERTIFICATE_FILE = path.join(folder, "openring-ca.pem");
  startRealAddresses();
  server = http.createServer((request, response) => {
    response.end(JSON.stringify({ address: request.headers["x-forwarded-for"], key: "x-openring-proxy-key" in request.headers }));
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
});

afterAll(async () => {
  await new Promise((done) => server.close(done));
  if (before === undefined) delete process.env.OPENRING_CERTIFICATE_FILE;
  else process.env.OPENRING_CERTIFICATE_FILE = before;
  fs.rmSync(folder, { recursive: true, force: true });
});

describe("the address a request is counted under", () => {
  it("is the connection's own, whatever the request says, when there is no secure address", async () => {
    expect((await seen({})).address).toBe("127.0.0.1");
    expect((await seen({ "x-forwarded-for": "10.0.0.21" })).address).toBe("127.0.0.1");
    expect((await seen({ "x-forwarded-for": "10.0.0.21", "x-openring-proxy-key": KEY })).address).toBe("127.0.0.1");
    expect((await seen({ "x-forwarded-for": "10.0.0.21", "x-openring-proxy-key": "" })).address).toBe("127.0.0.1");
  });

  it("is the one Caddy saw, for a request with Caddy's key, and the key goes no further", async () => {
    fs.writeFileSync(path.join(folder, "proxy-key"), `${KEY}\n`);
    expect(await seen({ "x-forwarded-for": "10.0.0.21", "x-openring-proxy-key": KEY })).toEqual({ address: "10.0.0.21", key: false });
    expect((await seen({ "x-forwarded-for": "1.2.3.4, 10.0.0.21", "x-openring-proxy-key": KEY })).address).toBe("10.0.0.21");
    expect(await seen({ "x-forwarded-for": "10.0.0.21", "x-openring-proxy-key": "cd".repeat(32) })).toEqual({ address: "127.0.0.1", key: false });
    expect((await seen({ "x-forwarded-for": "10.0.0.21" })).address).toBe("127.0.0.1");
  });
});
