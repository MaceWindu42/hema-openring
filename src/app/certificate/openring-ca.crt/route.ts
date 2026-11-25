// The secure address's root certificate, as a file a device installs
// (DER). The type makes an iPhone offer to install it as a profile. See
// src/lib/server/certificate.ts.
import { readRootCertificate } from "@/lib/server/certificate";

export const dynamic = "force-dynamic";

export function GET(): Response {
  const certificate = readRootCertificate();
  if (!certificate) {
    return new Response("This server has no secure address, so there is no certificate to install.\n", {
      status: 404,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
    });
  }
  return new Response(new Uint8Array(certificate.der), {
    headers: {
      "Content-Type": "application/x-x509-ca-cert",
      "Content-Disposition": 'attachment; filename="openring-ca.crt"',
      "Cache-Control": "no-store",
    },
  });
}
