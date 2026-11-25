"use client";

// The pieces the desk's pages share on an event of several days: the day
// picker (which day a page shows), the day the page shows kept in the
// address ("?day=..."), and the card that says which day is running and
// lets the organiser choose it.
//
// A one-day event shows none of these.
import { useCallback, useState } from "react";
import type { DeskData } from "@/lib/server/desk";
import { Tabs } from "../ui/menus";
import { Button, Card } from "../ui/parts";

export interface PickerDay {
  id: string;
  name: string;
}

// The running day's "Day 2 of 3, Saturday" for the desk's header, or
// undefined on a one-day event.
export function deskDayTitle(data: Pick<DeskData, "days">): string | undefined {
  if (data.days.list.length < 2) return undefined;
  return data.days.list.find((day) => day.id === data.days.currentId)?.title;
}

// The day a page shows: the running day unless the address asks for
// another. Changing it changes the address, so a reload or a link keeps it.
export function useShownDay(days: readonly PickerDay[], currentId: string, asked?: string | null): [string, (id: string) => void] {
  const [shown, setShown] = useState(asked && days.some((day) => day.id === asked) ? asked : currentId);
  const choose = useCallback((id: string) => {
    setShown(id);
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("day", id);
      window.history.replaceState(window.history.state, "", url);
    } catch {
      // The address not changing only matters for a reload.
    }
  }, []);
  return [days.some((day) => day.id === shown) ? shown : currentId, choose];
}

// Tabs for the days, the running one marked. Nothing on a one-day event.
export function DayPicker({ days, value, currentId, onChange, label = "Which day" }: { days: readonly PickerDay[]; value: string; currentId: string; onChange: (id: string) => void; label?: string }) {
  if (days.length < 2) return null;
  return (
    <div data-day-picker>
      <Tabs
        variant="pills"
        title="Day"
        label={label}
        value={value}
        onChange={onChange}
        items={days.map((day) => ({ id: day.id, label: day.name, badge: day.id === currentId ? "running" : undefined }))}
      />
    </div>
  );
}

// Which day is running, how that was decided, and buttons to choose
// another. The rings only offer the running day's matches.
export function RunningDay({ data, act, busy }: { data: DeskData; act: (body: Record<string, unknown>, options?: { confirm?: string }) => Promise<boolean>; busy: boolean }) {
  const days = data.days.list;
  if (days.length < 2) return null;
  const running = days.find((day) => day.id === data.days.currentId) ?? days[0];
  const how = {
    date: `Today's date is ${running.dateText}.`,
    chosen: "You chose it today.",
    kept: "Today's date is none of the event's days, so the day you chose last carries on.",
    guess: "Today's date is none of the event's days. Choose the day that is running.",
  }[data.days.how];
  return (
    <Card
      title={`${running.title} is running`}
      description={`${how} The rings only offer this day's matches. A match already on carries on whatever the day.`}
      tone={data.days.how === "guess" ? "warn" : undefined}
      data-running-day={running.id}
    >
      <div className="flex flex-wrap gap-2">
        {days
          .filter((day) => day.id !== running.id)
          .map((day) => (
            <Button
              key={day.id}
              small
              disabled={busy}
              onClick={() =>
                act(
                  { action: "setCurrentDay", dayId: day.id },
                  { confirm: `Make ${day.name} (${day.dateText}) the running day? The rings will offer its matches only, and stop offering ${running.name}'s.` },
                )
              }
            >
              Run {day.name} now
            </Button>
          ))}
      </div>
    </Card>
  );
}
