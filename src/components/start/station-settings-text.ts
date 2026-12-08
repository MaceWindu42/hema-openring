// What the server's Station settings button (StationSettingsButton.tsx)
// says when asking the server to open the station's settings screen
// fails. With no answer at all, the server cannot pass the request on,
// but the station itself offers Station settings in the top right corner
// of its touchscreen once the server has been silent for half a minute
// (installer/pi/stage-openring/00-kiosk/files/offline.html, opened by
// openring-kiosk), so the button says where to look.
import { ApiError } from "@/lib/client/api";

export const OPEN_SETTINGS_OFFLINE =
  "Could not reach the server, so this button cannot open the settings. The station is probably off the network. If it stays off, the station shows its own Station settings button in the top right corner of this screen within a minute.";

export function openSettingsProblem(problem: unknown): string {
  if (problem instanceof ApiError) return problem.offline ? OPEN_SETTINGS_OFFLINE : problem.message;
  return "That did not work. Try again.";
}
