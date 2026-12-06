"use client";

// The Updates tab on the desk: this server's version, looking for a newer
// one (needs internet), installing it, installing from a USB stick, going
// back, and which ring stations have updated. The server's own updater
// does the work (openring-update); this page only asks it, and shows what
// it says while it works. Updates are for home, before an event: the event
// data is never changed, and there is always a way back. It also holds the
// choice of releases only or test versions too, and the way to send
// feedback about a test version.
import { type ReactNode, useEffect, useRef, useState } from "react";
import { APP_SHORT_NAME } from "@/lib/app";
import { ApiError, api } from "@/lib/client/api";
import type { UpdateChannel, UpdatesView } from "@/lib/server/updates";
import { busy, feedbackUrl, isTestVersion, stationState, stationSummary, stationsFollow, statusHeadline, whenText } from "@/lib/updates-view";
import { Badge, Button, ButtonLink, Card, GuideLink, HowThisWorks } from "../ui/parts";

// One of the two choices of which versions to look for.
function ChannelChoice({
  checked,
  disabled,
  title,
  onChoose,
  children,
}: {
  checked: boolean;
  disabled: boolean;
  title: string;
  onChoose: () => void;
  children: ReactNode;
}) {
  return (
    <label className={`flex min-h-12 min-w-0 items-start gap-3 rounded-xl border p-3 ${disabled ? "" : "cursor-pointer"} ${checked ? "border-accent bg-raised" : "border-line"}`}>
      <input type="radio" name="update-channel" className="mt-1 h-6 w-6 shrink-0" checked={checked} disabled={disabled} onChange={onChoose} />
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{title}</span>
        <span className="block text-base text-soft">{children}</span>
      </span>
    </label>
  );
}

// A link to the feedback form for this test version, on GitHub.
function FeedbackLink({ version }: { version: string }) {
  return (
    <ButtonLink small icon="external" href={feedbackUrl(version)} target="_blank" rel="noreferrer">
      Send feedback about this test version
    </ButtonLink>
  );
}

const ADDRESS = "/api/desk/updates";

type Message = { tone: "good" | "warn"; text: string };

export function Updates() {
  const [view, setView] = useState<UpdatesView | null>(null);
  const [message, setMessage] = useState<Message | null>(null);
  const [sending, setSending] = useState(false);
  // True while the server does not answer during an update: it is
  // starting OpenRing again.
  const [restarting, setRestarting] = useState(false);
  const viewRef = useRef<UpdatesView | null>(null);

  useEffect(() => {
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const load = async () => {
      try {
        const answer = await api<{ updates: UpdatesView }>(ADDRESS, { timeoutMs: 5000 });
        if (stop) return;
        viewRef.current = answer.updates;
        setView(answer.updates);
        setRestarting(false);
      } catch (problem) {
        if (!stop && problem instanceof ApiError && problem.offline && viewRef.current && busy(viewRef.current)) setRestarting(true);
      }
    };
    // Every 2 seconds while the server works on something, else every 15.
    let last = Date.now();
    const tick = () => {
      timer = setTimeout(async () => {
        const working = viewRef.current !== null && busy(viewRef.current);
        if (!document.hidden && (working || Date.now() - last >= 15000)) {
          last = Date.now();
          await load();
        }
        if (!stop) tick();
      }, 2000);
    };
    void load();
    tick();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, []);

  const ask = async (body: Record<string, unknown>, confirm?: string) => {
    if (confirm && !window.confirm(confirm)) return;
    setSending(true);
    setMessage(null);
    try {
      const answer = await api<{ updates: UpdatesView }>(ADDRESS, { body });
      viewRef.current = answer.updates;
      setView(answer.updates);
    } catch (problem) {
      setMessage({ tone: "warn", text: problem instanceof ApiError ? problem.message : "That did not work. Try again." });
    } finally {
      setSending(false);
    }
  };

  if (!view) {
    return (
      <Card title="Updates" aria-busy="true">
        <p className="text-base text-soft">Loading.</p>
      </Card>
    );
  }

  if (!view.available) {
    return (
      <Card title="Updates" description={`This is ${APP_SHORT_NAME} ${view.appVersion}.`}>
        <p className="text-base">
          Updating from the desk works on the {APP_SHORT_NAME} server stick. On another computer, update {APP_SHORT_NAME} the way it was installed, as the
          guide to updates and backups on the project&apos;s website says.
        </p>
        {isTestVersion(view.appVersion) && (
          <div className="notice notice-warn mt-3" role="status">
            <p className="font-semibold">You are on test version {view.appVersion}.</p>
            <p className="mt-1 text-sm">Test versions are for trying new features, not for event days, and may have bugs.</p>
            <div className="mt-2">
              <FeedbackLink version={view.appVersion} />
            </div>
          </div>
        )}
        <HowThisWorks title="Trying a test version on this computer">
          <p>
            Test versions (such as 0.4.0-test.12) are built from the newest work for trying new features and sending feedback. They are not for event
            days and may have bugs. Choosing them from the desk works on the server stick only. Where {APP_SHORT_NAME} runs from its source code with
            Docker, take the newest test version&apos;s tag from the releases page in the source folder, then build again:
          </p>
          <pre className="mt-2 whitespace-pre-wrap break-words text-sm">git fetch --tags{"\n"}git checkout v0.4.0-test.12{"\n"}docker compose up -d --build</pre>
          <p className="mt-2">
            Back to releases: <code>git checkout</code> the newest release&apos;s tag (such as v0.4.0) once it is out, and build again. Built this way, the
            desk shows the next release&apos;s number rather than the test version&apos;s, so name the test version when you send feedback. Keep a
            backup copy of the event first.
          </p>
        </HowThisWorks>
        <GuideLink className="mt-3" page="setup/8-updates-and-backups.md" anchor="updating-openring">
          Updates and backups guide
        </GuideLink>
      </Card>
    );
  }

  const working = busy(view) || sending;
  const headline = statusHeadline(view.status, view.waiting);
  const server = view.server;
  const check = view.check;
  const version = server?.version || view.appVersion;
  const offered = view.stationBundle?.version ?? null;
  const usbFiles = view.usb?.files ?? [];
  const usbFresh = view.status?.action === "usb-list" && view.status.state === "done";
  // The server's report from just after an update by an older updater
  // (0.3.0) does not name the choice yet: it is releases only until chosen.
  const channel: UpdateChannel = server?.channel || "releases";
  const onTest = isTestVersion(version);

  const choose = (next: UpdateChannel) => {
    if (next === channel) return;
    void ask(
      { action: "channel", channel: next },
      next === "test"
        ? `Also offer test versions on this server? Test versions are for trying new features and sending feedback. They are not for event days and may have bugs. Nothing is installed until you press Install. The server looks for the newest version straight away (needs internet).`
        : `Offer releases only from now on? A test version this server has stays until a newer release comes out: it never goes back by itself.`,
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <Card title="Updates" description="Update at home before an event, not in the hall. The event data is never changed, and you can always go back.">
        <ul className="flex flex-col gap-1 text-base">
          <li>
            This server: <strong>{APP_SHORT_NAME} {version}</strong>
            {server?.appImage && server.appImage !== `openring-server:${version}` && <span className="text-soft"> (app {server.appImage.replace(/^openring-server:/, "")})</span>}
          </li>
          <li>Version before the last update: {server?.previous ? server.previous : "none kept yet"}</li>
          <li>Updates: {channel === "test" ? "releases and test versions" : "releases only"}</li>
          <li>
            Last look for a newer version: {check ? whenText(check.checked) : "never"}
            {check && !check.online && " (there was no internet)"}
          </li>
        </ul>

        {onTest && (
          <div className="notice notice-warn mt-4" role="status">
            <p className="font-semibold">You are on test version {version}.</p>
            <p className="mt-1 text-sm">
              Test versions are for trying new features, not for event days, and may have bugs. Tell us what worked and what did not: it helps the next
              release. A free GitHub account is needed.
            </p>
            <div className="mt-2">
              <FeedbackLink version={version} />
            </div>
          </div>
        )}

        {headline && (
          <div className={`notice mt-4 ${headline.tone === "good" ? "notice-good" : headline.tone === "warn" ? "notice-warn" : "border-line"}`} role="status">
            <p className="font-semibold">{headline.text}</p>
            {working && <p className="mt-1 text-sm">The server is working on it. This page follows along by itself.</p>}
            {restarting && <p className="mt-1 text-sm">{APP_SHORT_NAME} is starting again with the new version. This page comes back by itself in a minute or two.</p>}
            {!working && stationsFollow(view.status) && (
              <p className="mt-1 text-sm">
                The ring stations follow by themselves within a minute or two, each when no match is running on its ring.{" "}
                <a className="underline underline-offset-4" href="/desk/stations">
                  See them on the Ring stations page
                </a>
                .
              </p>
            )}
            {view.status?.log && !working && view.status.state === "failed" && (
              <HowThisWorks title="What the server said">
                <pre className="whitespace-pre-wrap break-words text-sm">{view.status.log}</pre>
              </HowThisWorks>
            )}
          </div>
        )}

        {message && (
          <p className="notice notice-warn mt-3" role="alert">
            {message.text}
          </p>
        )}

        <div className="mt-4 flex flex-wrap gap-3">
          <Button onClick={() => void ask({ action: "check" })} disabled={working}>
            Check for updates (needs internet)
          </Button>
          {server?.previous && (
            <Button
              variant="danger"
              disabled={working}
              onClick={() =>
                void ask(
                  { action: "back" },
                  `Go back to ${APP_SHORT_NAME} ${server.previous}? The app and the server's own files go back to that version. The event data stays as it is. Every screen loses the connection for a minute and comes back by itself.`,
                )
              }
            >
              Go back to the previous version ({server.previous})
            </Button>
          )}
        </div>
      </Card>

      {check && check.online && check.latest && (
        <Card
          title={
            check.available
              ? `${isTestVersion(check.latest) ? "Test version" : "Update"} available: ${APP_SHORT_NAME} ${check.latest}`
              : `${APP_SHORT_NAME} is up to date`
          }
          description={
            check.available
              ? `This server has ${version}.`
              : onTest && channel === "releases"
                ? `No release is newer than test version ${version} yet. It is offered here when it comes out.`
                : `${version} is the newest version${channel === "test" ? ", test versions included" : ""}.`
          }
          tone={check.available ? "info" : undefined}
        >
          {check.available && (
            <>
              {isTestVersion(check.latest) && (
                <p className="notice notice-warn mb-3 text-base">This is a test version: for trying new features and sending feedback, not for event days. It may have bugs.</p>
              )}
              {check.notes && (
                <HowThisWorks title="What is new">
                  <pre className="whitespace-pre-wrap break-words text-sm">{check.notes}</pre>
                </HowThisWorks>
              )}
              <div className="mt-3 flex flex-wrap gap-3">
                <Button
                  variant="primary"
                  disabled={working}
                  onClick={() =>
                    void ask(
                      { action: "install" },
                      `Install ${APP_SHORT_NAME} ${check.latest} now? The server downloads it, keeps a copy of the event data, and starts again with the new version. Every screen loses the connection for a few minutes and comes back by itself. If the new version does not start, the server goes back by itself.`,
                    )
                  }
                >
                  Install the update
                </Button>
              </div>
            </>
          )}
        </Card>
      )}

      <Card title="Which versions to offer" description="Releases are for events. Test versions are for trying new features before they are released, and telling us how they work.">
        <fieldset className="flex flex-col gap-2" disabled={working}>
          <legend className="sr-only">Which versions to offer</legend>
          <ChannelChoice checked={channel === "releases"} disabled={working} title="Releases only (recommended for events)" onChoose={() => choose("releases")}>
            Only versions that have been released, tried and written up. The safe choice for a server used at events.
          </ChannelChoice>
          <ChannelChoice
            checked={channel === "test"}
            disabled={working}
            title="Also test versions (to try new features and send feedback)"
            onChoose={() => choose("test")}
          >
            Test versions are built from the newest work, often several a week. They are not for event days and may have bugs. Use them on a server
            you can put back before an event, and switch back here in good time.
          </ChannelChoice>
        </fieldset>
        <div className="mt-3">
          <HowThisWorks>
            <p>
              The server keeps the choice itself, and the server&apos;s own updater and its daily look go by it. With test versions on, Check for updates
              offers the newest release or test version, whichever is newer; nothing is installed until you press Install. Each one is signed with the
              same {APP_SHORT_NAME} release key as a release and checked the same way.
            </p>
            <p className="mt-2">
              Switching back to releases only never installs an older version by itself. A server on a test version (such as 0.4.0-test.12) stays on it,
              and is offered the release (0.4.0) when it comes out. To go back sooner, use Go back to the previous version above. Ring stations follow
              this server either way.
            </p>
          </HowThisWorks>
        </div>
      </Card>

      <Card title="Update from a USB stick" description="With no internet: put openring-server-update-VERSION.tar.gz from the release page on a USB stick and plug it into the server.">
        <div className="flex flex-wrap gap-3">
          <Button onClick={() => void ask({ action: "usb-list" })} disabled={working}>
            Look on the USB stick
          </Button>
        </div>
        {view.usb && (usbFresh || usbFiles.length > 0) && (
          <div className="mt-3">
            {usbFiles.length === 0 ? (
              <p className="text-base">No update file was found on a USB stick ({whenText(view.usb.looked)}).</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {usbFiles.map((file) => (
                  <li key={file.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line p-3">
                    <span className="min-w-0 break-words">
                      <strong>{APP_SHORT_NAME} {file.version}</strong> <span className="text-soft">({file.name}, {file.size})</span>
                    </span>
                    <Button
                      variant="primary"
                      disabled={working}
                      onClick={() =>
                        void ask(
                          { action: "usb-install", file: file.id },
                          `Install ${APP_SHORT_NAME} ${file.version} from the USB stick? The server checks the file, keeps a copy of the event data, and starts again with the new version. Every screen loses the connection for a few minutes and comes back by itself.`,
                        )
                      }
                    >
                      Install this one
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </Card>

      <Card title="Ring stations" description="Ring stations update themselves from this server, never from the internet.">
        <p className="text-base">
          This server offers ring station version <strong>{offered ?? "none"}</strong>. {stationSummary(view.stations, offered)}
        </p>
        {view.stations.length > 0 && (
          <ul className="mt-3 flex flex-col gap-2">
            {view.stations.map((station) => {
              const state = stationState(station, offered);
              return (
                <li key={`${station.name}-${station.address}`} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line p-3">
                  <span className="min-w-0 break-words">
                    <strong>{station.name}</strong> <span className="text-soft">({station.address})</span>: {station.version}, last asked {whenText(new Date(station.seenAt).toISOString())}
                  </span>
                  {state === "current" && <Badge tone="good">Up to date</Badge>}
                  {state === "older" && <Badge tone="warn">Older: updates soon</Badge>}
                  {state === "newer" && <Badge>Newer than this server&apos;s</Badge>}
                </li>
              );
            })}
          </ul>
        )}
        <div className="mt-3">
          <HowThisWorks>
            <p>
              Each ring station asks this server for its update when it starts, and once an hour after that. From 0.4.0 on, a station also hears
              within a few seconds that this server holds a newer one, and asks for it straight away. A newer one is checked against the{" "}
              {APP_SHORT_NAME} release key and installed, while the station says &quot;Updating this station&quot;. Never while a match is running on
              its ring: it waits, and updates within a minute of the match ending. If the new version does not start twice, the station goes back by
              itself.
            </p>
          </HowThisWorks>
        </div>
        <div className="mt-3">
          <ButtonLink href="/desk/stations">Ring stations page: update now, restart</ButtonLink>
        </div>
      </Card>
    </div>
  );
}
