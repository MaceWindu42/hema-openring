// The desk's note about slow storage reads the server's health address,
// and says nothing at all when the address is missing or does not answer.
import { describe, expect, it } from "vitest";
import { readServerHealth } from "./server-health";

const answer = (status: number, body: unknown) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

describe("reading the server's storage speed", () => {
  it("says slow or fast when the server says so", async () => {
    expect(await readServerHealth(answer(200, { storage: "slow", writeMs: 180 }))).toBe("slow");
    expect(await readServerHealth(answer(200, { storage: "fast", writeMs: 2 }))).toBe("fast");
  });

  it("says nothing for an older server with no such address, an error, or an answer it cannot read", async () => {
    expect(await readServerHealth(answer(404, { error: "Not found" }))).toBeNull();
    expect(await readServerHealth(answer(500, {}))).toBeNull();
    expect(await readServerHealth(answer(200, { storage: "unknown" }))).toBeNull();
    expect(await readServerHealth((async () => new Response("not json", { status: 200 })) as unknown as typeof fetch)).toBeNull();
    expect(
      await readServerHealth((async () => {
        throw new TypeError("Failed to fetch");
      }) as unknown as typeof fetch),
    ).toBeNull();
  });
});
