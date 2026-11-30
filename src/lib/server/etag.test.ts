// The desk's "nothing new" answer: the same picture gives the same
// fingerprint whatever the server's clock says, a page that sends it back
// gets a 304 with no body, and any change gives a new fingerprint.
import { afterAll, describe, expect, it } from "vitest";
import { freshDemo } from "@/test/helpers";
import { closeDb } from "./db";
import { loadDeskData, updateSettings } from "./desk";
import { fingerprint, jsonOrNotModified } from "./etag";

afterAll(async () => {
  await closeDb();
});

const asked = (etag?: string) => new Request("http://localhost/api/desk", { headers: etag ? { "If-None-Match": etag } : {} });

describe("the desk's fingerprint", () => {
  it("leaves the server's clock out", () => {
    expect(fingerprint({ serverNow: 1, rings: [1, 2] })).toBe(fingerprint({ serverNow: 2, rings: [1, 2] }));
    expect(fingerprint({ serverNow: 1, rings: [1, 2] })).not.toBe(fingerprint({ serverNow: 1, rings: [1, 3] }));
  });

  it("answers 304 with no body and the server's time when nothing changed, and the whole picture otherwise", async () => {
    const data = { serverNow: 5, name: "Test event" };
    const first = jsonOrNotModified(asked(), data, 5);
    expect(first.status).toBe(200);
    const etag = first.headers.get("etag") ?? "";
    expect(etag).toMatch(/^".+"$/);
    expect(await first.json()).toEqual(data);

    const again = jsonOrNotModified(asked(etag), { ...data, serverNow: 9 }, 9);
    expect(again.status).toBe(304);
    expect(await again.text()).toBe("");
    expect(again.headers.get("x-server-time")).toBe("9");
    expect(again.headers.get("cache-control")).toBe("no-store");

    const changed = jsonOrNotModified(asked(etag), { ...data, name: "Renamed" }, 10);
    expect(changed.status).toBe(200);
    expect(changed.headers.get("etag")).not.toBe(etag);
  });

  it("is the same for two loads of an unchanged event, and changes when the event does", async () => {
    const db = await freshDemo();
    const one = await loadDeskData(db, "desk", 1_000);
    const two = await loadDeskData(db, "desk", 2_000);
    expect(fingerprint(one as unknown as Record<string, unknown>)).toBe(fingerprint(two as unknown as Record<string, unknown>));
    await updateSettings(db, { restSeconds: 120 });
    const three = await loadDeskData(db, "desk", 3_000);
    expect(fingerprint(three as unknown as Record<string, unknown>)).not.toBe(fingerprint(one as unknown as Record<string, unknown>));
  });
});
