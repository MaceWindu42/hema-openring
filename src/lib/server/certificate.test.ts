import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { fingerprintStart, hostWithoutPort, readRootCertificate } from "./certificate";

// A throwaway certificate authority made with openssl for this test only.
const CA = `-----BEGIN CERTIFICATE-----
MIIBizCCATGgAwIBAgIUAL0pQICQfu08ihJVReZuKXIR2+IwCgYIKoZIzj0EAwIw
GzEZMBcGA1UEAwwQVGVzdCBPcGVuUmluZyBDQTAeFw0yNjExMjUwODQ1MzhaFw0z
NjExMjIwODQ1MzhaMBsxGTAXBgNVBAMMEFRlc3QgT3BlblJpbmcgQ0EwWTATBgcq
hkjOPQIBBggqhkjOPQMBBwNCAASqNFt8upHUzx6aeNzS8yPfOCZrW1mh79sWLLZj
B8fZKhg9QOBS4zrgTiLtmS+YgI+RTVhRT+Dce1D/eXi/qJaro1MwUTAdBgNVHQ4E
FgQUndICU3OxCQGnhE9hMOehdx+EUPwwHwYDVR0jBBgwFoAUndICU3OxCQGnhE9h
MOehdx+EUPwwDwYDVR0TAQH/BAUwAwEB/zAKBggqhkjOPQQDAgNIADBFAiEAobmb
EWC9iXyNBp4EUCiyWxiZiDnB+q8KxuH0xiX6TY0CIHHTAd0dtez784/OIXawUXfe
tG5mxsAbUokyarTQSmHT
-----END CERTIFICATE-----
`;

// A certificate that is not an authority's, which must not be offered.
const LEAF = `-----BEGIN CERTIFICATE-----
MIIBcDCCARagAwIBAgIUZUTQDXf6GJ2MtXs2Agl35LL0C9QwCgYIKoZIzj0EAwIw
DzENMAsGA1UEAwwEbGVhZjAeFw0yNjExMjUwODQ1MzhaFw0yNjEyMjUwODQ1Mzha
MA8xDTALBgNVBAMMBGxlYWYwWTATBgcqhkjOPQIBBggqhkjOPQMBBwNCAASTeqtD
IVQytWfcKUfjzvYWiUB1J6EBw2+kib7MTDJlsoXB3tx2alMagE7u6PRFl/7NsiCo
3TN34SOzBFiZUvwQo1AwTjAdBgNVHQ4EFgQU4ylih3D/ljkA4p6l21jGsKK4fWUw
HwYDVR0jBBgwFoAU4ylih3D/ljkA4p6l21jGsKK4fWUwDAYDVR0TAQH/BAIwADAK
BggqhkjOPQQDAgNIADBFAiBjFHzbkI3o1Zz5ToRR/eRpQHfsBQxepy2ykF3W9Aoo
lgIhAN+HhVCjlyrmOI/8d7i3aI+oNhekMFDOWzGopG30DtbE
-----END CERTIFICATE-----
`;

const folder = fs.mkdtempSync(path.join(os.tmpdir(), "openring-certificate-"));
afterAll(() => fs.rmSync(folder, { recursive: true, force: true }));

function file(name: string, text: string): string {
  const where = path.join(folder, name);
  fs.writeFileSync(where, text);
  return where;
}

describe("the secure address's root certificate", () => {
  it("reads the authority's name, fingerprints and end date", () => {
    const certificate = readRootCertificate(file("ca.pem", CA));
    expect(certificate).not.toBeNull();
    expect(certificate!.name).toBe("Test OpenRing CA");
    expect(certificate!.sha256).toBe(
      "3F:98:98:9F:AD:57:F3:62:85:B1:4F:DC:31:81:C6:E0:D6:97:8F:76:E1:33:BF:7C:95:9B:3D:64:79:50:E5:2F",
    );
    expect(certificate!.sha1.split(":")).toHaveLength(20);
    expect(certificate!.validTo.toISOString().slice(0, 10)).toBe("2036-11-22");
    expect(certificate!.pem).toContain("BEGIN CERTIFICATE");
    expect(certificate!.der[0]).toBe(0x30);
  });

  it("offers nothing when there is no file, a damaged one, or one that is not an authority's", () => {
    expect(readRootCertificate(path.join(folder, "missing.pem"))).toBeNull();
    expect(readRootCertificate(file("bad.pem", "not a certificate"))).toBeNull();
    expect(readRootCertificate(file("leaf.pem", LEAF))).toBeNull();
  });

  it("shortens a fingerprint to the 8 pairs the server's screen shows", () => {
    expect(fingerprintStart("3F:98:98:9F:AD:57:F3:62:85:B1:4F:DC")).toBe("3F:98:98:9F:AD:57:F3:62");
  });

  it("takes the host a browser used, without the port", () => {
    expect(hostWithoutPort("192.168.1.10:3400")).toBe("192.168.1.10");
    expect(hostWithoutPort("OpenRing.local:3400")).toBe("openring.local");
    expect(hostWithoutPort("[fd00::5]:3400")).toBe("[fd00::5]");
    expect(hostWithoutPort("openring.local")).toBe("openring.local");
    expect(hostWithoutPort('"><script>')).toBeNull();
    expect(hostWithoutPort(null)).toBeNull();
  });
});
