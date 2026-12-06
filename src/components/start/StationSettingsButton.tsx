"use client";

// "Station settings", small and out of the way, on pages a ring station
// shows: the start page, the Change ring page, and the scorekeeper page's
// top bar beside Change ring (the "header" look: a button as tall as the
// bar's others, its word hidden on a narrow screen, and what it says shown
// for a few seconds just under the bar, so the bar never grows).
// Only on a ring station: the server says whether the page's address is
// one. Tapping it asks the server, which tells the station the next time
// the station asks for its settings (within a few seconds), and the
// station opens its own settings screen over this page. A page from the
// server cannot open the station's screen itself: see
// src/lib/server/stations.ts. So it needs the server: when the server
// does not answer, the station itself offers Station settings in the top
// right corner of its touchscreen (see station-settings-text.ts).
import { useEffect, useState } from "react";
import { api } from "@/lib/client/api";
import { Icon } from "../ui/icons";
import { openSettingsProblem } from "./station-settings-text";

// Whether this page is shown by a ring station's own browser, as the server
// sees it (its address is a station's). False until the server says.
export function useIsStation(): boolean {
  const [station, setStation] = useState(false);
  useEffect(() => {
    let stop = false;
    api<{ station: boolean }>("/api/station/here", { timeoutMs: 5000 })
      .then((answer) => {
        if (!stop) setStation(answer.station);
      })
      .catch(() => {});
    return () => {
      stop = true;
    };
  }, []);
  return station;
}

// "station" when the page already knows (see useIsStation); otherwise the
// button asks the server itself.
export function StationSettingsButton({
  className = "",
  station: known,
  look = "plain",
}: {
  className?: string;
  station?: boolean;
  look?: "plain" | "header";
}) {
  const asked = useIsStation();
  const station = known ?? asked;
  const [said, setSaid] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // In the top bar, what the button says goes by itself after a while.
  useEffect(() => {
    if (look !== "header" || !said) return;
    const timer = window.setTimeout(() => setSaid(null), 10000);
    return () => window.clearTimeout(timer);
  }, [look, said]);

  if (!station) return null;

  const open = async () => {
    setBusy(true);
    setSaid(null);
    try {
      const answer = await api<{ withinSeconds: number }>("/api/station/open-settings", { body: {} });
      setSaid(`Opening the station settings. This takes up to ${answer.withinSeconds} seconds.`);
    } catch (problem) {
      setSaid(openSettingsProblem(problem));
    } finally {
      setBusy(false);
    }
  };

  if (look === "header") {
    return (
      <div className={`relative ${className}`}>
        <button
          type="button"
          className="btn btn-small whitespace-nowrap text-ring-label short:min-h-12 max-md:min-h-12"
          onClick={() => void open()}
          disabled={busy}
          aria-label="Station settings"
          title="This station's settings: Wi-Fi, server address, screens"
          data-station-settings
        >
          <Icon name="settings" className="h-5 w-5" />
          <span className="max-md:hidden">Settings</span>
        </button>
        {said && (
          <p
            className="absolute right-0 top-full z-20 mt-2 w-72 max-w-[90vw] rounded-lg border border-line bg-panel p-3 text-sm shadow-lg"
            role="status"
            data-station-said
          >
            {said}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 ${className}`}>
      <button type="button" className="btn btn-small btn-quiet" onClick={() => void open()} disabled={busy} data-station-settings>
        <Icon name="settings" className="h-4 w-4" />
        Station settings
      </button>
      {said && (
        <p className="text-sm text-soft" role="status">
          {said}
        </p>
      )}
    </div>
  );
}
