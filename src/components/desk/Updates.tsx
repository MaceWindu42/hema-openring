"use client";

// The Updates tab on the desk: this server's version, looking for a newer
// one (needs internet), installing it, installing from a USB stick, going
// back, and which ring stations have updated. The server's own updater
// does the work (openring-update); this page only asks it, and shows what
// it says while it works. Updates are for home, before an event: the event
// data is never changed, and there is always a way back.
import { useEffect, useRef, useState } from "react";
import { APP_SHORT_NAME } from "@/lib/app";
import { ApiError, api } from "@/lib/client/api";
import type { UpdatesView } from "@/lib/server/updates";
import { busy, stationState, stationSummary, statusHeadline, whenText } from "@/lib/updates-view";
import { Badge, Button, Card, GuideLink, HowThisWorks } from "../ui/parts";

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

  return (
    <div className="flex flex-col gap-4">
      <Card title="Updates" description="Update at home before an event, not in the hall. The event data is never changed, and you can always go back.">
        <ul className="flex flex-col gap-1 text-base">
          <li>
            This server: <strong>{APP_SHORT_NAME} {version}</strong>
            {server?.appImage && server.appImage !== `openring-server:${version}` && <span className="text-soft"> (app {server.appImage.replace(/^openring-server:/, "")})</span>}
          </li>
          <li>Version before the last update: {server?.previous ? server.previous : "none kept yet"}</li>
          <li>
            Last look for a newer version: {check ? whenText(check.checked) : "never"}
            {check && !check.online && " (there was no internet)"}
          </li>
        </ul>

        {headline && (
          <div className={`notice mt-4 ${headline.tone === "good" ? "notice-good" : headline.tone === "warn" ? "notice-warn" : "border-line"}`} role="status">
            <p className="font-semibold">{headline.text}</p>
            {working && <p className="mt-1 text-sm">The server is working on it. This page follows along by itself.</p>}
            {restarting && <p className="mt-1 text-sm">{APP_SHORT_NAME} is starting again with the new version. This page comes back by itself in a minute or two.</p>}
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
          title={check.available ? `Update available: ${APP_SHORT_NAME} ${check.latest}` : `${APP_SHORT_NAME} is up to date`}
          description={check.available ? `This server has ${version}.` : `${version} is the newest version.`}
          tone={check.available ? "info" : undefined}
        >
          {check.available && (
            <>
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
                  {state === "older" && <Badge tone="warn">Older: updates at its next start</Badge>}
                  {state === "newer" && <Badge>Newer than this server&apos;s</Badge>}
                </li>
              );
            })}
          </ul>
        )}
        <div className="mt-3">
          <HowThisWorks>
            <p>
              Each ring station asks this server for its update when it starts, and once an hour after that. A newer one is checked against the
              {APP_SHORT_NAME} release key and installed, while the station says &quot;Updating this station&quot;. Never while a match is running on
              it. If the new version does not start twice, the station goes back by itself.
            </p>
          </HowThisWorks>
        </div>
      </Card>
    </div>
  );
}
