"use client";

// "Station settings", small and out of the way, on pages a ring station
// shows (the start page, and the scorekeeper page while no match is on).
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
export function StationSettingsButton({ className = "", station: known }: { className?: string; station?: boolean }) {
  const asked = useIsStation();
  const station = known ?? asked;
  const [said, setSaid] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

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
