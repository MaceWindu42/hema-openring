// The page that helps a device trust the secure address (https): the
// certificate to download, its fingerprint to compare with the server's
// own screen, and the steps for each kind of device. Open to anyone on the
// network, over the plain address, because a device that does not trust
// the server yet cannot open the secure one without a warning.
import type { Metadata } from "next";
import { headers } from "next/headers";
import { APP_NAME, APP_SHORT_NAME, guideUrl } from "@/lib/app";
import { fingerprintStart, hostWithoutPort, readRootCertificate } from "@/lib/server/certificate";
import { ButtonLink } from "@/components/ui/parts";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Secure address" };

function Steps({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <details className="card">
      <summary className="cursor-pointer text-lg font-semibold">{title}</summary>
      <ol className="mt-3 list-decimal space-y-2 pl-6">{children}</ol>
    </details>
  );
}

// A fingerprint in two lines of 16 pairs, so it fits a phone.
function Fingerprint({ value }: { value: string }) {
  const pairs = value.split(":");
  const lines = [];
  for (let i = 0; i < pairs.length; i += 16) lines.push(pairs.slice(i, i + 16).join(":"));
  return (
    <code className="digits block break-all rounded-lg bg-ink px-3 py-2 text-sm">
      {lines.map((line) => (
        <span key={line} className="block">
          {line}
        </span>
      ))}
    </code>
  );
}

export default async function CertificatePage() {
  const certificate = readRootCertificate();
  const host = hostWithoutPort((await headers()).get("host")) ?? "openring.local";
  const secure = `https://${host}`;
  const plain = `http://${host}:3400`;

  if (!certificate) {
    return (
      <main className="mx-auto w-full max-w-2xl p-4 sm:p-8">
        <p className="text-lg font-semibold text-soft">{APP_NAME}</p>
        <h1 className="mt-1 text-4xl font-bold">Secure address</h1>
        <p className="notice notice-warn mt-6">This server has no secure address (https) set up.</p>
        <p className="mt-4">
          Nothing is lost: everything in {APP_SHORT_NAME} works at the plain address, <code>{plain}</code>.
        </p>
        <p className="hint mt-4">
          The ready-made server stick has the secure address built in. For a server run with Docker by hand, the server guide on the
          project&apos;s website says how to add it.
        </p>
        {/* Nobody is signed in here, so the guides on this server are shut:
            this one points at the project's website. */}
        <ButtonLink small icon="external" className="mt-3" href={guideUrl("setup/2-server.md", "the-secure-address-optional")} target="_blank" rel="noreferrer">
          The server guide (needs the internet)
        </ButtonLink>
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-2xl p-4 sm:p-8">
      <p className="text-lg font-semibold text-soft">{APP_NAME}</p>
      <h1 className="mt-1 text-4xl font-bold">Trust the secure address</h1>

      <div className="mt-6 space-y-4">
        <p>
          This server can be opened at the plain address, <code>{plain}</code>, which works everywhere, and at the
          secure address, <code>{secure}</code>.
        </p>
        <p>
          A browser opens the secure address without a warning only once it trusts this server&apos;s certificate. The
          server made that certificate itself, so your device does not know it yet. Add it once on each device that
          needs the secure address, by following the steps for that device below.
        </p>
        <p className="hint">
          Spectators&apos; phones do not need this: the live page works at the plain address. Ring stations made from the
          ready-made ring station card trust it by themselves.
        </p>
      </div>

      <section className="card mt-6 space-y-4">
        <a className="btn btn-primary w-full sm:w-auto" href="/certificate/openring-ca.crt" download="openring-ca.crt">
          Download the certificate
        </a>
        <p>
          It is called <strong>{certificate.name}</strong>. Before you trust it, check it is this server&apos;s: the
          server&apos;s own screen shows the start of its fingerprint, which must match the start of this one:
        </p>
        <p className="text-2xl font-bold">
          <code className="digits break-all">{fingerprintStart(certificate.sha256)}</code>
        </p>
        <div>
          <p className="label">Whole fingerprint (SHA-256)</p>
          <Fingerprint value={certificate.sha256} />
        </div>
        <div>
          <p className="label">Older fingerprint (SHA-1), which Windows shows as the thumbprint</p>
          <Fingerprint value={certificate.sha1} />
        </div>
      </section>

      <h2 className="mt-8 text-2xl font-bold">Steps for each device</h2>
      <div className="mt-4 space-y-3">
        <Steps title="Windows">
          <li>Press Download the certificate above, then open the downloaded file, openring-ca.crt.</li>
          <li>Press Install Certificate. Choose Current User and press Next.</li>
          <li>
            Choose &quot;Place all certificates in the following store&quot;, press Browse, choose Trusted Root
            Certification Authorities, press OK, then Next and Finish.
          </li>
          <li>
            Windows warns that you are about to install a certificate authority and shows a thumbprint. Check it matches
            the SHA-1 fingerprint above (without the colons), then press Yes.
          </li>
          <li>Close every browser window and open the secure address again. Edge, Chrome and Firefox all use this.</li>
        </Steps>
        <Steps title="Mac">
          <li>Press Download the certificate above, then open the downloaded file, openring-ca.crt.</li>
          <li>Keychain Access opens. If it asks where to add it, choose login.</li>
          <li>
            In Keychain Access, open the login keychain&apos;s certificates and double-click {certificate.name}.
          </li>
          <li>Open Trust and set &quot;When using this certificate&quot; to Always Trust.</li>
          <li>Close the window and type your Mac&apos;s password when asked. Then open the secure address again.</li>
        </Steps>
        <Steps title="iPhone or iPad">
          <li>Open this page in Safari. Press Download the certificate above, and Allow when it asks about a profile.</li>
          <li>
            Open Settings. Tap Profile Downloaded near the top (or General, then VPN &amp; Device Management, then{" "}
            {certificate.name}). Tap Install, type your passcode, and Install again.
          </li>
          <li>
            Then the step people miss: Settings, General, About, Certificate Trust Settings. Turn on {certificate.name}{" "}
            and tap Continue.
          </li>
          <li>Open the secure address again.</li>
        </Steps>
        <Steps title="Android">
          <li>Press Download the certificate above. If the phone says it cannot open the file, that is fine.</li>
          <li>
            Open Settings and search for &quot;CA certificate&quot;. It is usually under Security (or Security and
            privacy), More security settings, Encryption and credentials, Install a certificate, CA certificate.
          </li>
          <li>The phone warns about your data. Tap Install anyway, and choose openring-ca.crt from Downloads.</li>
          <li>Open the secure address again in Chrome.</li>
        </Steps>
        <Steps title="Chromebook">
          <li>Press Download the certificate above.</li>
          <li>
            Open Settings, Privacy and security, Security, Manage certificates. Go to the authorities (on newer
            versions: Local certificates, Custom) and press Import.
          </li>
          <li>Choose openring-ca.crt, tick &quot;Trust this certificate for identifying websites&quot; and press OK.</li>
          <li>Open the secure address again.</li>
        </Steps>
        <Steps title="Firefox, if it still warns">
          <li>Firefox trusts what Windows and Mac trust. If it still warns, open Settings, Privacy &amp; Security.</li>
          <li>Under Certificates press View Certificates, then Authorities, then Import, and choose openring-ca.crt.</li>
          <li>Tick &quot;Trust this CA to identify websites&quot; and press OK.</li>
        </Steps>
      </div>

      <h2 className="mt-8 text-2xl font-bold">Good to know</h2>
      <div className="mt-4 space-y-4">
        <p>
          The certificate lasts until {certificate.validTo.toISOString().slice(0, 10)}. The server renews everything
          else by itself, with no internet, so there is nothing to look after. If the server is set up again from a
          fresh stick, it makes a new certificate, and devices need the new one.
        </p>
        <p>
          Only trust the certificate of your own {APP_SHORT_NAME} server. A device that trusts it would believe any
          address this server vouches for. If the server is lost, remove {certificate.name} from your devices, in the
          same place you added it.
        </p>
        <p>
          Still a warning after adding it? Check that the date and time are right on the device and on the server, and
          close and reopen the browser.
        </p>
      </div>
    </main>
  );
}
