// The certificate behind the secure address (https), for the page at
// /certificate and its downloads.
//
// Caddy, in front of the app (see docker/https), makes a small certificate
// authority of its own. Its root certificate is public: it is what a device
// installs to trust this server. caddy-run copies it into a folder the app
// can read (/certificate in the app's container). The authority's private
// key never leaves Caddy's own folder.
//
// When there is no such file, this server has no secure address, and the
// page says so.
import fs from "node:fs";
import { X509Certificate } from "node:crypto";

export function certificateFile(): string {
  return process.env.OPENRING_CERTIFICATE_FILE || "/certificate/openring-ca.pem";
}

export type RootCertificate = {
  // The certificate as text (PEM), and as the bytes devices install (DER).
  pem: string;
  der: Buffer;
  // "3F:A2:..." as devices show them.
  sha256: string;
  sha1: string;
  // The name devices list it under, such as "HEMA OpenRing server CA".
  name: string;
  validTo: Date;
};

// The root certificate, or null when there is none (or it is not a
// certificate authority's).
export function readRootCertificate(file = certificateFile()): RootCertificate | null {
  let text: string;
  try {
    // Only known when the app runs, so the build tool must not trace it.
    text = fs.readFileSync(/*turbopackIgnore: true*/ file, "utf8");
  } catch {
    return null;
  }
  try {
    const certificate = new X509Certificate(text);
    if (!certificate.ca) return null;
    return {
      pem: certificate.toString(),
      der: certificate.raw,
      sha256: certificate.fingerprint256,
      sha1: certificate.fingerprint,
      name: commonName(certificate.subject),
      validTo: new Date(certificate.validTo),
    };
  } catch {
    return null;
  }
}

function commonName(subject: string): string {
  const line = subject.split("\n").find((part) => part.startsWith("CN="));
  return line ? line.slice(3) : subject;
}

// The first 8 of the 32 pairs, which the server's own screen shows.
export function fingerprintStart(fingerprint: string): string {
  return fingerprint.split(":").slice(0, 8).join(":");
}

// The host a browser used, without the port: "192.168.1.10" from
// "192.168.1.10:3400", "[fd00::5]" from "[fd00::5]:3400". Only characters
// an address can have, or null.
export function hostWithoutPort(host: string | null): string | null {
  if (!host) return null;
  const match = /^(\[[0-9a-fA-F:.]+\]|[A-Za-z0-9.-]+)(?::[0-9]{1,5})?$/.exec(host.trim());
  return match ? match[1].toLowerCase() : null;
}
