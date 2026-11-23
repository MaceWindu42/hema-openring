// What one overview screen shows. The organiser sets it per screen on the
// desk, so two or three TVs around the hall can each show their own part
// of the event, with no keyboard at the TV. A screen with no setting (or a
// setting it cannot read) shows everything, as every screen always has.
//
//   everything  every ring, what is up next, and every pool table and
//               bracket, in turn
//   rings       only the chosen rings: their live panels, what is up next
//               on them, the pools fought on them, and the parts of a
//               bracket they run
//   divisions   only the chosen divisions' pool tables and brackets
//   section     one part of one division's bracket, all the time
//
// Stored on the screen's Device row as JSON. No server-only imports: the
// overview page reads it too.
import { z } from "zod";

export type OverviewView =
  | { show: "everything" }
  | { show: "rings"; rings: number[] }
  | { show: "divisions"; divisionIds: string[] }
  | { show: "section"; divisionId: string; section: string };

export const EVERYTHING: OverviewView = { show: "everything" };

const id = z.string().min(1).max(64);

export const overviewViewSchema = z.discriminatedUnion("show", [
  z.strictObject({ show: z.literal("everything") }),
  z.strictObject({ show: z.literal("rings"), rings: z.array(z.number().int().min(1).max(99)).min(1, "Choose at least one ring.").max(99) }),
  z.strictObject({ show: z.literal("divisions"), divisionIds: z.array(id).min(1, "Choose at least one division.").max(200) }),
  z.strictObject({ show: z.literal("section"), divisionId: id, section: z.string().min(1).max(64) }),
]);

// Reads a stored setting. Anything missing or unreadable is "everything".
export function readOverviewView(stored: string | null | undefined): OverviewView {
  if (!stored) return EVERYTHING;
  try {
    const parsed = overviewViewSchema.safeParse(JSON.parse(stored));
    return parsed.success ? parsed.data : EVERYTHING;
  } catch {
    return EVERYTHING;
  }
}

export function writeOverviewView(view: OverviewView): string | null {
  return view.show === "everything" ? null : JSON.stringify(view);
}

// The setting in a short sentence for the desk, as in "Rings 1 and 2".
export function describeOverviewView(
  view: OverviewView,
  names: { divisions: { id: string; name: string }[]; sections?: { divisionId: string; key: string; label: string }[] },
): string {
  const list = (items: string[]) => (items.length <= 1 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`);
  const divisionName = (divisionId: string) => names.divisions.find((item) => item.id === divisionId)?.name ?? "A division that has been removed";
  switch (view.show) {
    case "everything":
      return "Everything, in turn";
    case "rings":
      return `${view.rings.length === 1 ? "Ring" : "Rings"} ${list([...view.rings].sort((a, b) => a - b).map(String))} only`;
    case "divisions":
      return `Pools and brackets of ${list(view.divisionIds.map(divisionName))}`;
    case "section": {
      const section = names.sections?.find((item) => item.divisionId === view.divisionId && item.key === view.section);
      const label = section?.label ?? "one part";
      // A part of a double elimination bracket names itself.
      if (/^(winners bracket|losers bracket|grand final)/.test(label)) return `${divisionName(view.divisionId)} ${label}, all the time`;
      return `${divisionName(view.divisionId)} bracket, ${label}, all the time`;
    }
  }
}
