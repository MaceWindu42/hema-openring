// What the server's Station settings button (StationSettingsButton.tsx)
// says when asking the server to open the station's settings screen
// fails. With no answer at all, the server cannot pass the request on,
// but the station itself offers Station settings in the top right corner
// of its touchscreen once the server has been silent for half a minute
// (installer/pi/stage-openring/00-kiosk/files/offline.html, opened by
// openring-kiosk), so the button says where to look.
import { ApiError } from "@/lib/client/api";

export const OPEN_SETTINGS_OFFLINE =
  "The server did not answer, so it cannot pass this on. If it stays away, this station offers Station settings in the top right corner of its screen within a minute.";

export function openSettingsProblem(problem: unknown): string {
  if (problem instanceof ApiError) return problem.offline ? OPEN_SETTINGS_OFFLINE : problem.message;
  return "That did not work. Try again.";
}
