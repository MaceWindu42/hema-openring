// The secure address's root certificate as text (PEM), for ring stations
// and other computers that fetch it by themselves. See
// src/lib/server/certificate.ts.
import { readRootCertificate } from "@/lib/server/certificate";

export const dynamic = "force-dynamic";

export function GET(): Response {
  const certificate = readRootCertificate();
  if (!certificate) {
    return new Response("This server has no secure address, so there is no certificate.\n", {
      status: 404,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
    });
  }
  return new Response(certificate.pem, {
    headers: {
      "Content-Type": "application/x-pem-file",
      "Content-Disposition": 'inline; filename="openring-ca.pem"',
      "Cache-Control": "no-store",
    },
  });
}
