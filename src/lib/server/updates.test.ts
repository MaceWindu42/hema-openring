import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { compareVersions, stationState, stationSummary, statusHeadline } from "../updates-view";
import { fileResponse, manifestResponse } from "./station-update";
import {
  forgetStations,
  listStations,
  noteRingAddress,
  noteStation,
  plainAddress,
  readCheck,
  readServerInfo,
  readStationBundle,
  readUpdatesView,
  readUsb,
  requestUpdate,
  ringsAtAddress,
} from "./updates";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "openring-updates-"));
const requests = path.join(root, "requests");
const status = path.join(root, "update-status");
const stations = path.join(root, "station-updates");
const data = path.join(root, "data");
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

beforeEach(() => {
  for (const folder of [requests, status, stations, data]) {
    fs.rmSync(folder, { recursive: true, force: true });
    fs.mkdirSync(folder, { recursive: true });
  }
  process.env.OPENRING_REQUESTS_DIR = requests;
  process.env.OPENRING_UPDATE_STATUS_DIR = status;
  process.env.OPENRING_STATION_UPDATES_DIR = stations;
  process.env.DATA_DIR = data;
  forgetStations();
});

const write = (folder: string, name: string, text: string | Buffer) => fs.writeFileSync(path.join(folder, name), text);
const request = () => fs.readFileSync(path.join(requests, "request"), "utf8");

describe("requests to the server's updater", () => {
  it("leaves one plain request with the action and an id", () => {
    const id = requestUpdate("check");
    expect(request()).toBe(`action=check\nid=${id}\n`);
    expect(id).toMatch(/^[0-9a-f]{16}$/);
    // Nothing else is left in the folder.
    expect(fs.readdirSync(requests)).toEqual(["request"]);
  });

  it("passes only the number of a file found on a USB stick", () => {
    requestUpdate("usb-install", { file: 2 });
    expect(request()).toMatch(/^action=usb-install\nid=[0-9a-f]+\nfile=2\n$/);
  });

  it("refuses a USB install without a proper file number", () => {
    expect(() => requestUpdate("usb-install")).toThrow(/Choose one of the files/);
    expect(() => requestUpdate("usb-install", { file: 0 })).toThrow(/Choose one of the files/);
    expect(() => requestUpdate("usb-install", { file: 1.5 })).toThrow(/Choose one of the files/);
    expect(fs.existsSync(path.join(requests, "request"))).toBe(false);
  });

  it("passes the choice of releases only or test versions too, and nothing else", () => {
    requestUpdate("channel", { channel: "test" });
    expect(request()).toMatch(/^action=channel\nid=[0-9a-f]+\nchannel=test\n$/);
    fs.rmSync(path.join(requests, "request"));
    requestUpdate("channel", { channel: "releases" });
    expect(request()).toMatch(/\nchannel=releases\n$/);
    fs.rmSync(path.join(requests, "request"));
    expect(() => requestUpdate("channel")).toThrow(/releases only or test versions/);
    expect(() => requestUpdate("channel", { channel: "nightly" as never })).toThrow(/releases only or test versions/);
    expect(fs.existsSync(path.join(requests, "request"))).toBe(false);
  });

  it("refuses anything that is not one of its actions", () => {
    expect(() => requestUpdate("rm -rf" as never)).toThrow(/does not do that/);
  });

  it("waits while the server has not picked up the last request", () => {
    requestUpdate("check");
    expect(() => requestUpdate("install")).toThrow(/not started on the last request/);
  });

  it("waits while the server is working, unless it has been silent for hours", () => {
    const now = Date.parse("2026-11-25T12:00:00Z");
    write(status, "status.json", JSON.stringify({ state: "working", step: "Loading", updated: "2026-11-25T11:59:00Z" }));
    expect(() => requestUpdate("install", {}, now)).toThrow(/still busy/);
    write(status, "status.json", JSON.stringify({ state: "working", step: "Loading", updated: "2026-11-25T08:00:00Z" }));
    expect(() => requestUpdate("install", {}, now)).not.toThrow();
  });

  it("says updates need the server stick when the folders are not there", () => {
    process.env.OPENRING_REQUESTS_DIR = path.join(root, "nowhere");
    expect(() => requestUpdate("check")).toThrow(/server stick/);
    expect(readUpdatesView().available).toBe(false);
  });
});

describe("what the updater reports", () => {
  it("reads the last look for a newer version, with the release notes", () => {
    write(
      status,
      "check.json",
      JSON.stringify({ checked: "2026-11-25T10:00:00Z", online: true, current: "0.1.1", latest: "0.2.0", available: true, message: "" }),
    );
    write(status, "release.json", JSON.stringify({ tag_name: "v0.2.0", name: "HEMA OpenRing 0.2.0", body: "Updates from the desk.", html_url: "https://github.com/x/y/releases/tag/v0.2.0" }));
    const check = readCheck();
    expect(check).toMatchObject({ online: true, latest: "0.2.0", available: true, notes: "Updates from the desk.", releaseName: "HEMA OpenRing 0.2.0" });
    expect(check?.releaseUrl).toBe("https://github.com/x/y/releases/tag/v0.2.0");
  });

  it("reads the server's version and its choice of updates", () => {
    const server = { version: "0.4.0-test.12", previous: "0.3.0", appImage: "openring-server:0.4.0-test.12", caddyImage: "caddy:2", stationVersion: "0.4.0-test.12" };
    write(status, "server.json", JSON.stringify({ ...server, channel: "test" }));
    expect(readServerInfo()).toEqual({ ...server, channel: "test" });
    write(status, "server.json", JSON.stringify({ ...server, channel: "releases" }));
    expect(readServerInfo()?.channel).toBe("releases");
    // An updater from before the choice says nothing about it.
    write(status, "server.json", JSON.stringify(server));
    expect(readServerInfo()?.channel).toBe("");
    write(status, "server.json", JSON.stringify({ ...server, channel: "nightly" }));
    expect(readServerInfo()?.channel).toBe("");
  });

  it("only links to the release page on GitHub", () => {
    write(status, "check.json", JSON.stringify({ online: true, latest: "0.2.0", available: true }));
    write(status, "release.json", JSON.stringify({ html_url: "javascript:alert(1)" }));
    expect(readCheck()?.releaseUrl).toBe("");
  });

  it("says there was no internet without failing", () => {
    write(status, "check.json", JSON.stringify({ checked: "2026-11-25T10:00:00Z", online: false, latest: "", available: false, message: "There is no internet just now." }));
    expect(readCheck()).toMatchObject({ online: false, available: false, message: "There is no internet just now.", notes: "" });
  });

  it("ignores a damaged file", () => {
    write(status, "check.json", "{ not json");
    expect(readCheck()).toBeNull();
  });

  it("lists the update files found on USB sticks, numbered", () => {
    write(
      status,
      "usb.json",
      JSON.stringify({
        looked: "2026-11-25T10:00:00Z",
        files: [
          { id: 1, name: "openring-server-update-0.2.0.tar.gz", version: "0.2.0", size: "130M" },
          { id: 0, name: "bad" },
          { id: "2; rm", name: "bad" },
        ],
      }),
    );
    expect(readUsb()?.files).toEqual([{ id: 1, name: "openring-server-update-0.2.0.tar.gz", version: "0.2.0", size: "130M" }]);
  });
});

const MANIFEST = "openring-update 1\nkind ring-station\nversion 0.2.0\nmin-from 0.1.1\nbuilt 2026-11-25T10:00:00Z\npart abc kiosk.tar.gz\n";

describe("the ring station update the server holds", () => {
  it("reads its version from the manifest", () => {
    write(stations, "manifest", MANIFEST);
    expect(readStationBundle()).toEqual({ version: "0.2.0", built: "2026-11-25T10:00:00Z" });
  });

  it("ignores a server update's manifest", () => {
    write(stations, "manifest", MANIFEST.replace("ring-station", "server"));
    expect(readStationBundle()).toBeNull();
  });

  it("serves the manifest, byte for byte, and notes the station's version", async () => {
    write(stations, "manifest", MANIFEST);
    const answer = await manifestResponse(
      new Request("http://server:3400/station-update/manifest?station=ring1&version=0.1.1", { headers: { "x-forwarded-for": "::ffff:192.168.1.21" } }),
    );
    expect(answer.status).toBe(200);
    expect(await answer.text()).toBe(MANIFEST);
    expect(answer.headers.get("X-OpenRing-Busy")).toBe("no");
    expect(listStations()).toMatchObject([{ name: "ring1", version: "0.1.1", address: "192.168.1.21" }]);
  });

  it("answers 404 when it holds none, and still notes the station", async () => {
    const answer = await manifestResponse(new Request("http://server:3400/station-update/manifest?station=ring2&version=0.1.0"));
    expect(answer.status).toBe(404);
    expect(listStations().map((station) => station.name)).toEqual(["ring2"]);
  });

  it("serves the signature and the files", async () => {
    write(stations, "manifest.sig", Buffer.from([1, 2, 3]));
    write(stations, "kiosk.tar.gz", Buffer.from([31, 139, 8]));
    const signature = fileResponse("manifest.sig");
    expect(new Uint8Array(await signature.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
    const files = fileResponse("kiosk.tar.gz");
    expect(files.headers.get("Content-Type")).toBe("application/gzip");
    expect(fileResponse("kiosk.tar.gz").status).toBe(200);
    fs.rmSync(path.join(stations, "kiosk.tar.gz"));
    expect(fileResponse("kiosk.tar.gz").status).toBe(404);
  });
});

describe("ring stations and their versions", () => {
  it("refuses names and versions that are not plain words", () => {
    noteStation({ name: "ring 1<script>", version: "0.1.1", address: "1.2.3.4" });
    noteStation({ name: "ring1", version: "0.1.1; rm", address: "1.2.3.4" });
    expect(listStations()).toEqual([]);
  });

  it("keeps them in a file beside the data file, so a restart remembers", () => {
    noteStation({ name: "ring1", version: "0.1.1", address: "192.168.1.21" }, 1000);
    noteStation({ name: "ring2", version: "0.2.0", address: "192.168.1.22" }, 2000);
    forgetStations();
    expect(listStations().map((station) => `${station.name} ${station.version}`)).toEqual(["ring1 0.1.1", "ring2 0.2.0"]);
    expect(fs.existsSync(path.join(data, "station-versions.json"))).toBe(true);
  });

  it("knows which rings were scored from an address lately", () => {
    noteRingAddress("::ffff:192.168.1.21", 3, 1000);
    expect(ringsAtAddress("192.168.1.21", 2000)).toEqual([3]);
    expect(ringsAtAddress("192.168.1.21", 1000 + 10 * 60 * 1000)).toEqual([]);
    expect(ringsAtAddress("192.168.1.99", 2000)).toEqual([]);
    expect(plainAddress("::1")).toBe("::1");
  });
});

describe("what the Updates tab says", () => {
  it("compares versions as the server and the stations do", () => {
    expect(compareVersions("0.10.0", "0.9.2")).toBe(1);
    expect(compareVersions("0.2.0", "0.2.0")).toBe(0);
    expect(compareVersions("0.1.1", "0.1.1-update-test")).toBe(1);
    expect(compareVersions("0.4.0-test.3", "0.4.0")).toBe(-1);
    expect(compareVersions("0.1.1", "0.2.0")).toBe(-1);
  });

  it("says which stations are older than the server's update", () => {
    const station = (version: string) => ({ name: "ring1", address: "1.2.3.4", version, seenAt: 0 });
    expect(stationState(station("0.1.1"), "0.2.0")).toBe("older");
    expect(stationState(station("0.2.0"), "0.2.0")).toBe("current");
    expect(stationState(station("0.3.0"), "0.2.0")).toBe("newer");
    expect(stationSummary([station("0.1.1"), station("0.2.0")], "0.2.0")).toMatch(/^1 ring station has an older version/);
    expect(stationSummary([station("0.2.0")], "0.2.0")).toBe("Every ring station that has asked has 0.2.0.");
    expect(stationSummary([], "0.2.0")).toMatch(/No ring station has asked/);
  });

  it("puts the updater's step in plain words", () => {
    expect(statusHeadline(null, true)?.text).toBe("Passing the request to the server.");
    const status = { id: "a", action: "install", state: "failed", step: "The update did not work.", started: "", updated: "", log: "" };
    expect(statusHeadline(status, false)).toEqual({ tone: "warn", text: "The update did not work." });
  });
});
