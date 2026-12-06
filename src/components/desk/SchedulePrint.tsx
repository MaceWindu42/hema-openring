"use client";

// The printable schedule: one clean white sheet with the event's name and
// each day's divisions with their rough times and rings. It prints black on
// white (or saves as a PDF from the print window), reads well as a
// screenshot, and "Save as a picture" draws the same sheet into a PNG in
// the browser itself, with no internet and nothing added to the app.
import { useState } from "react";
import { APP_NAME } from "@/lib/app";
import { shownClockHour24 } from "@/lib/event-days";
import { clockTime } from "@/lib/queue";
import { dayDateText, itemParts, itemTitle, ringsText, type ScheduleItem } from "@/lib/schedule";
import type { ScheduleData } from "@/lib/server/schedule";
import { Button, ButtonLink } from "../ui/parts";

const NOTE = "Times are a guess and may change. Final times are on the day.";

const timeOf = (item: ScheduleItem) => `${clockTime(item.start)} to ${clockTime(item.end)}`;

function partsLine(item: ScheduleItem): string {
  return item.parts.length > 1 || item.laterPart ? itemParts(item) : "";
}

export function SchedulePrint({ data }: { data: ScheduleData }) {
  const [saving, setSaving] = useState<string | null>(null);
  // Divisions with nobody entered or expected yet have no times to show.
  const days = data.schedule.days.map((day) => ({ ...day, items: day.items.filter((item) => item.matches > 0) })).filter((day) => day.items.length > 0);
  const multi = data.days.length > 1;
  const dayHeading = (dayId: string, date: string) => {
    const name = data.days.find((day) => day.id === dayId)?.name ?? "";
    const when = dayDateText(date);
    return multi && name && !/^Day \d+$/.test(name) && !when.startsWith(name) ? `${name}, ${when}` : when;
  };

  const saveImage = async () => {
    setSaving("Drawing the picture.");
    try {
      const blob = await drawSchedule(data, days, dayHeading);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "schedule.png";
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setSaving("Saved as schedule.png in your downloads.");
    } catch {
      setSaving("The picture could not be made in this browser. Take a screenshot of the sheet instead.");
    }
  };

  return (
    <div className="min-h-screen bg-[#e9ecf1] px-4 py-6 text-[#10131a] print:bg-white print:p-0" data-schedule-sheet-page>
      <div className="mx-auto mb-4 flex max-w-[56rem] flex-wrap items-center gap-2 print:hidden">
        <ButtonLink small href="/desk/schedule" className="text-white">
          Back to the schedule
        </ButtonLink>
        <Button small icon="print" variant="primary" onClick={() => window.print()}>
          Print or save as PDF
        </Button>
        <Button small icon="image" onClick={() => void saveImage()} data-save-image>
          Save as a picture
        </Button>
        {saving && (
          <span role="status" className="text-base">
            {saving}
          </span>
        )}
      </div>

      <article className="print-sheet mx-auto max-w-[56rem] rounded-2xl bg-white p-6 shadow-card sm:p-10 print:max-w-none print:rounded-none print:p-0 print:shadow-none" data-schedule-sheet>
        <header className="border-b-4 border-[#ffd60a] pb-4">
          <h1 className="break-words text-3xl font-black tracking-tight sm:text-4xl">{data.tournamentName}</h1>
          <p className="mt-1 text-xl font-semibold">Schedule</p>
          <p className="mt-1 text-base text-[#3b4454]">{NOTE}</p>
        </header>
        {days.length === 0 ? (
          <p className="mt-6 text-lg">No division has a day and time yet.</p>
        ) : (
          days.map((day) => (
            <section key={day.id} className="mt-6 break-inside-avoid" data-sheet-day={day.id}>
              <h2 className="text-2xl font-bold">{dayHeading(day.id, day.date)}</h2>
              <ul className="mt-2 flex flex-col divide-y divide-[#d5dae2] border-y border-[#d5dae2]">
                {day.items.map((item) => (
                  <li key={`${item.divisionId}-${day.id}`} className="flex flex-wrap items-baseline gap-x-6 gap-y-0.5 py-2.5">
                    <span className={`digits shrink-0 whitespace-nowrap text-lg font-bold ${shownClockHour24() ? "w-36" : "w-56"}`}>{timeOf(item)}</span>
                    <span className="min-w-0 flex-1 basis-48">
                      <span className="block break-words text-lg font-semibold">{itemTitle(item)}</span>
                      {partsLine(item) && <span className="block text-base text-[#3b4454]">{partsLine(item)}</span>}
                    </span>
                    <span className="text-base font-semibold text-[#3b4454]">{ringsText(item.rings)}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))
        )}
        <p className="mt-6 text-sm text-[#3b4454]">Made with {APP_NAME}.</p>
      </article>
    </div>
  );
}

// The sheet drawn on a canvas, twice the size for sharp text, as a PNG.
async function drawSchedule(data: ScheduleData, days: ScheduleData["schedule"]["days"], dayHeading: (dayId: string, date: string) => string): Promise<Blob> {
  if (document.fonts?.ready) await document.fonts.ready;
  const family = getComputedStyle(document.body).fontFamily || "sans-serif";
  const width = 1200;
  const pad = 64;
  const rowHeight = 64;
  const rows = days.reduce((sum, day) => sum + day.items.length, 0);
  const height = pad + 164 + days.length * 70 + rows * rowHeight + 40 + 40;
  const scale = 2;
  const canvas = document.createElement("canvas");
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No canvas");
  ctx.scale(scale, scale);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.textBaseline = "alphabetic";

  const text = (value: string, x: number, y: number, size: number, weight: number, colour: string, maxWidth?: number, align: CanvasTextAlign = "left") => {
    ctx.font = `${weight} ${size}px ${family}`;
    ctx.fillStyle = colour;
    ctx.textAlign = align;
    let shown = value;
    if (maxWidth) while (shown.length > 1 && ctx.measureText(shown).width > maxWidth) shown = `${shown.slice(0, -2)}.`;
    ctx.fillText(shown, x, y);
  };

  // The times' column is as wide as the widest time ("10:30 am to 12:00
  // pm" on the 12-hour clock), and never narrower than before.
  ctx.font = `700 24px ${family}`;
  const timesWidth = Math.max(240, ...days.flatMap((day) => day.items.map((item) => Math.ceil(ctx.measureText(timeOf(item)).width) + 28)));

  let y = pad + 40;
  text(data.tournamentName, pad, y, 44, 800, "#10131a", width - pad * 2);
  y += 40;
  text("Schedule", pad, y, 26, 600, "#10131a");
  y += 32;
  text(NOTE, pad, y, 20, 400, "#3b4454", width - pad * 2);
  y += 22;
  ctx.fillStyle = "#ffd60a";
  ctx.fillRect(pad, y, width - pad * 2, 6);
  y += 30;

  for (const day of days) {
    y += 34;
    text(dayHeading(day.id, day.date), pad, y, 30, 700, "#10131a");
    y += 22;
    for (const item of day.items) {
      ctx.fillStyle = "#d5dae2";
      ctx.fillRect(pad, y, width - pad * 2, 1);
      const middle = y + rowHeight / 2 + 9;
      text(timeOf(item), pad, middle, 24, 700, "#10131a");
      const parts = partsLine(item);
      text(itemTitle(item), pad + timesWidth, parts ? middle - 8 : middle, 24, 600, "#10131a", width - pad * 2 - timesWidth - 200);
      if (parts) text(parts, pad + timesWidth, middle + 16, 17, 400, "#3b4454", width - pad * 2 - timesWidth - 200);
      text(ringsText(item.rings), width - pad, middle, 20, 600, "#3b4454", 190, "right");
      y += rowHeight;
    }
    ctx.fillStyle = "#d5dae2";
    ctx.fillRect(pad, y, width - pad * 2, 1);
    y += 14;
  }
  y += 40;
  text(`Made with ${APP_NAME}.`, pad, y, 16, 400, "#3b4454");

  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("No picture"))), "image/png"));
}
