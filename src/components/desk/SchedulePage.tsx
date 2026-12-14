"use client";

// The schedule: a rough timetable for each division, made weeks ahead so
// people can plan. Warnings first (two divisions on one ring at the same
// time, people in two divisions at once, a day past the hall's closing),
// then each day's divisions with their rough times, each with an Edit
// button for its day, start, rings, the number of people expected and the
// minutes a match. Then the ways to share it: plain text to copy, the
// printable page (which also saves a picture) and the fighter schedule.
import { useRouter } from "next/navigation";
import { useCallback, useRef, useState } from "react";
import { ApiError, api } from "@/lib/client/api";
import { StillWorking } from "@/lib/client/still-working";
import { MINUTE_MS } from "@/lib/planner";
import { clockText } from "@/lib/event-days";
import { clockTime } from "@/lib/queue";
import { itemParts, itemTitle, ringsText, type ScheduleItem } from "@/lib/schedule";
import type { ScheduleData, ScheduleDivisionRow } from "@/lib/server/schedule";
import { Badge, Button, ButtonLink, Card, EmptyState, GuideLink, HowThisWorks, PageHeader } from "../ui/parts";
import { TimeField } from "../ui/TimeField";
import { DeskShell } from "./DeskShell";

type Message = { tone: "good" | "warn"; text: string };

const minutes = (ms: number) => {
  const value = Math.max(1, Math.round(ms / MINUTE_MS));
  return value === 1 ? "1 minute" : `${value} minutes`;
};

export function SchedulePage({ initial, organiser }: { initial: ScheduleData; organiser?: string }) {
  const [data, setData] = useState(initial);
  const [message, setMessage] = useState<Message | null>(null);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const router = useRouter();
  const multi = data.days.length > 1;

  const reload = useCallback(async () => {
    try {
      setData(await api<ScheduleData>("/api/desk/schedule", { timeoutMs: 10_000 }));
    } catch (problem) {
      if (problem instanceof ApiError && problem.status === 401) router.replace("/sign-in");
    }
  }, [router]);

  const save = useCallback(
    async (body: Record<string, unknown>): Promise<boolean> => {
      setBusy(true);
      try {
        const result = await api<{ message: string | null }>("/api/desk", { body: { action: "setDivisionSchedule", ...body } });
        setMessage(result.message ? { tone: "good", text: result.message } : null);
        await reload();
        return true;
      } catch (problem) {
        if (problem instanceof ApiError && problem.status === 401) {
          router.replace("/sign-in");
          return false;
        }
        setMessage({ tone: "warn", text: problem instanceof ApiError ? problem.message : "That did not work. Try again." });
        return false;
      } finally {
        setBusy(false);
      }
    },
    [reload, router],
  );

  const shownDays = data.schedule.days.filter((day) => multi || day.items.length > 0);

  return (
    <DeskShell page="schedule" eventName={data.tournamentName} organiser={organiser}>
      <PageHeader
        title="Schedule"
        description="A rough timetable for each division, to share weeks ahead so people can plan. Change a division's start, rings or expected numbers and the times follow."
        actions={
          <>
            <ButtonLink icon="print" href="/desk/schedule/print" data-schedule-print>
              Printable schedule
            </ButtonLink>
            <ButtonLink icon="fighters" href="/desk/schedule/fighters" data-fighter-schedule>
              Fighter schedule
            </ButtonLink>
          </>
        }
      />
      <StillWorking busy={busy} />

      {message && (
        <div className={`notice sticky top-20 z-10 flex items-start justify-between gap-3 bg-panel ${message.tone === "good" ? "notice-good" : "notice-warn"}`} role={message.tone === "warn" ? "alert" : "status"}>
          <p className="min-w-0 break-words">{message.text}</p>
          <button type="button" className="btn btn-small shrink-0" onClick={() => setMessage(null)}>
            OK
          </button>
        </div>
      )}

      {data.divisions.length === 0 ? (
        <EmptyState title="No divisions yet" action={<ButtonLink href="/desk/divisions/new">Add a division</ButtonLink>}>
          Add the event&apos;s divisions first. Each one gets a line here with its rough times.
        </EmptyState>
      ) : (
        <>
          <Warnings data={data} />
          {shownDays.map((day) => (
            <Card
              key={day.id}
              title={multi ? `${day.name}, ${data.days.find((item) => item.id === day.id)?.dateText ?? day.date}` : (data.days[0]?.dateText ?? "The day")}
              description={dayLine(data, day.id, day.endsAt)}
              data-schedule-day={day.id}
            >
              {day.items.length === 0 ? (
                <p className="text-base text-soft">No division is fought on this day yet. Choose this day for one with its Edit button.</p>
              ) : (
                <ul className="flex flex-col divide-y divide-line">
                  {day.items.map((item) => {
                    const division = data.divisions.find((row) => row.id === item.divisionId);
                    const key = `${item.divisionId}:${day.id}`;
                    return (
                      <li key={key} className="py-3" data-schedule-item={item.divisionId}>
                        <ItemRow item={item} division={division} open={editing === key} onEdit={() => setEditing(editing === key ? null : key)} />
                        {editing === key && division && (
                          <Editor
                            key={`${division.id}-${division.dayId}-${division.startTime}-${division.rings.join()}-${division.expected}-${division.matchMinutes}-${division.bracketDayId}-${division.bracketStartTime}`}
                            division={division}
                            data={data}
                            busy={busy}
                            onCancel={() => setEditing(null)}
                            onSave={async (body) => {
                              if (await save({ eventId: division.id, ...body })) setEditing(null);
                            }}
                          />
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>
          ))}
          <Share data={data} />
        </>
      )}

      <HowThisWorks title="How the times are worked out">
        <p>
          Each division is worked out on its own, as if it had its rings to itself. Before entries close it uses the number of people you expect, then
          the number entered once that is more. Its matches are laid out the way the rings will run them: pools of about the division&apos;s pool size
          shared over its rings, a round robin or final pool on one ring, a bracket round by round with the bronze match and the final on one ring.
          {data.restSeconds > 0 ? ` Fighters rest ${minutes(data.restSeconds * 1000)} between fights.` : ""} The bracket starts 10 minutes after the pools
          end, or at its own start if that is later. A finish is rounded up to the quarter hour, because weeks ahead it is a guess.
        </p>
        <p>
          A match takes the division&apos;s minutes a match until some are finished; then the times learn from how long they really took. Once the
          pools are drawn, the Day planner gives each match its own time, and the fighter schedule uses that.
        </p>
        <div>
          <GuideLink page="USER-GUIDE.md" anchor="the-schedule">
            Read about the schedule
          </GuideLink>
        </div>
      </HowThisWorks>
    </DeskShell>
  );
}

function dayLine(data: ScheduleData, dayId: string, endsAt: number | null): string {
  const day = data.days.find((item) => item.id === dayId);
  if (!day) return "";
  const rings = day.rings.length === data.ringCount ? (data.ringCount === 1 ? "1 ring" : `All ${data.ringCount} rings`) : ringsText(day.rings);
  const closes = day.hallCloses ? ` The hall closes at ${clockText(day.hallCloses)}.` : "";
  const ends = endsAt !== null ? ` The last division is expected to end at about ${clockTime(endsAt)}.` : "";
  return `${rings} in use.${closes}${ends}`;
}

function Warnings({ data }: { data: ScheduleData }) {
  const warnings = data.schedule.warnings;
  if (warnings.length === 0) {
    return (
      <p className="notice border-line text-soft" role="status" data-schedule-warnings="none">
        No two divisions share a ring or people at the same time.
      </p>
    );
  }
  return (
    <section className="notice notice-warn flex flex-col gap-2" aria-labelledby="scheduleWarnings" data-schedule-warnings={warnings.length}>
      <h2 id="scheduleWarnings" className="text-lg font-bold">
        {warnings.length === 1 ? "1 thing to look at" : `${warnings.length} things to look at`}
      </h2>
      <ul className="flex list-disc flex-col gap-1 pl-5">
        {warnings.map((warning) => (
          <li key={warning.text} className="break-words">
            {warning.text}
          </li>
        ))}
      </ul>
    </section>
  );
}

function ItemRow({ item, division, open, onEdit }: { item: ScheduleItem; division: ScheduleDivisionRow | undefined; open: boolean; onEdit: () => void }) {
  const people = item.peopleFrom === "expected" ? `${item.people} expected, ${division?.entered ?? 0} entered so far` : `${item.people} entered`;
  return (
    <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
      <div className="min-w-0 flex-1 basis-64">
        <p className="flex flex-wrap items-baseline gap-x-3">
          <span className="digits text-xl font-bold">{item.matches > 0 ? `${clockTime(item.start)} to ${clockTime(item.end)}` : "No times yet"}</span>
          <span className="break-words text-lg font-semibold">{itemTitle(item)}</span>
          {!item.startSet && <Badge tone="warn">No start set</Badge>}
        </p>
        {item.matches === 0 && <p className="text-base text-warn">Nobody is entered yet. Enter people, or type the number you expect with Edit.</p>}
        <p className="mt-0.5 text-base text-soft">
          {division?.format}. {ringsText(item.rings)}. {people}, about {item.matches === 1 ? "1 match" : `${item.matches} matches`}
          {item.parts.length > 1 ? ` (${itemParts(item)})` : ""}.
        </p>
      </div>
      <Button small onClick={onEdit} aria-expanded={open} data-schedule-edit={item.divisionId}>
        {open ? "Close" : "Edit"}
      </Button>
    </div>
  );
}

function Editor({
  division,
  data,
  busy,
  onSave,
  onCancel,
}: {
  division: ScheduleDivisionRow;
  data: ScheduleData;
  busy: boolean;
  onSave: (body: Record<string, unknown>) => Promise<void>;
  onCancel: () => void;
}) {
  const multi = data.days.length > 1;
  const [dayId, setDayId] = useState(division.dayId);
  const [startTime, setStartTime] = useState(division.startTime);
  const [rings, setRings] = useState<number[]>(division.rings);
  const [expected, setExpected] = useState(division.expected === null ? "" : String(division.expected));
  const [matchMinutes, setMatchMinutes] = useState(String(division.matchMinutes));
  const [bracketDayId, setBracketDayId] = useState(division.bracketDayId);
  const [bracketStartTime, setBracketStartTime] = useState(division.bracketStartTime);
  const dayIndex = data.days.findIndex((day) => day.id === dayId);
  const later = data.days.slice(Math.max(0, dayIndex));
  const bracketDay = later.some((day) => day.id === bracketDayId) ? bracketDayId : dayId;
  const dayRings = data.days.find((day) => day.id === dayId)?.rings ?? [];
  const id = (name: string) => `${name}-${division.id}`;

  return (
    <form
      className="mt-3 flex flex-col gap-4 rounded-xl border border-line p-3 sm:p-4"
      onSubmit={(event) => {
        event.preventDefault();
        const body: Record<string, unknown> = {
          startTime,
          rings,
          expected: expected.trim() === "" ? null : Number(expected),
          matchMinutes: Number(matchMinutes),
        };
        if (multi) body.dayId = dayId;
        if (division.second) body.bracketStartTime = bracketStartTime;
        if (multi && division.splits) body.bracketDayId = bracketDay === dayId ? null : bracketDay;
        void onSave(body);
      }}
      data-schedule-editor={division.id}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {multi && (
          <div className="min-w-0">
            <label className="label" htmlFor={id("day")}>
              {division.splits ? "Pools on" : "Day"}
            </label>
            <select id={id("day")} className="field" value={dayId} onChange={(event) => setDayId(event.target.value)}>
              {data.days.map((day) => (
                <option key={day.id} value={day.id}>
                  {day.name}, {day.dateText}
                </option>
              ))}
            </select>
          </div>
        )}
        <div>
          <label className="label" htmlFor={id("start")}>
            Planned start
          </label>
          <TimeField id={id("start")} value={startTime} onChange={setStartTime} />
          <p className="hint">Such as {clockText("09:30")}.</p>
        </div>
        <div>
          <label className="label" htmlFor={id("expected")}>
            People expected
          </label>
          <input
            id={id("expected")}
            className="field digits"
            type="number"
            inputMode="numeric"
            min={1}
            max={999}
            value={expected}
            onChange={(event) => setExpected(event.target.value)}
            placeholder={String(division.entered)}
          />
          <p className="hint">
            {division.entered === 1 ? "1 entered" : `${division.entered} entered`} so far. Leave it empty to go by who is entered.
          </p>
        </div>
        <div>
          <label className="label" htmlFor={id("minutes")}>
            Minutes a match
          </label>
          <input
            id={id("minutes")}
            className="field digits"
            type="number"
            inputMode="numeric"
            min={1}
            max={30}
            required
            value={matchMinutes}
            onChange={(event) => setMatchMinutes(event.target.value)}
          />
          <p className="hint">
            Including getting the next pair on.{" "}
            {division.finished > 0 ? `From ${division.finished === 1 ? "1 finished match" : `${division.finished} finished matches`} it is about ${minutes(division.lengthMs)}.` : ""}
          </p>
        </div>
      </div>

      <fieldset>
        <legend className="label">Rings</legend>
        {division.drawn ? (
          <p className="text-base text-soft">The pools are drawn, so they stay on the rings they were drawn on. Move a pool to another ring on the division&apos;s page.</p>
        ) : (
          <>
            <div className="flex flex-wrap gap-2">
              {dayRings.map((number) => {
                const on = rings.includes(number);
                return (
                  <label key={number} className={`inline-flex min-h-12 min-w-12 cursor-pointer items-center gap-2 rounded-xl border px-3 ${on ? "border-accent" : "border-line"}`}>
                    <input
                      type="checkbox"
                      className="h-5 w-5"
                      checked={on}
                      onChange={() => setRings(on ? rings.filter((item) => item !== number) : [...rings, number].sort((a, b) => a - b))}
                    />
                    <span className="font-semibold">Ring {number}</span>
                  </label>
                );
              })}
            </div>
            <p className="hint mt-1">None ticked: every ring of its day. The pool draw puts the pools on these rings in turn.</p>
          </>
        )}
      </fieldset>

      {division.second && (
        <div className="grid gap-3 sm:grid-cols-2">
          {multi && division.splits && (
            <div className="min-w-0">
              <label className="label" htmlFor={id("bracketDay")}>
                Bracket on
              </label>
              <select id={id("bracketDay")} className="field" value={bracketDay} onChange={(event) => setBracketDayId(event.target.value)}>
                {later.map((day) => (
                  <option key={day.id} value={day.id}>
                    {day.id === dayId ? "The same day" : `${day.name}, ${day.dateText}`}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div>
            <label className="label" htmlFor={id("bracketStart")}>
              {division.second === "final pool" ? "Final pool from" : "Bracket from"}
            </label>
            <TimeField id={id("bracketStart")} value={bracketStartTime} onChange={setBracketStartTime} />
            <p className="hint">Optional. Empty: straight after the pools{multi && division.splits ? ", or at the start of its day" : ""}.</p>
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="primary" disabled={busy} icon="check">
          Save the schedule
        </Button>
        <Button onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  );
}

// The plain text to paste, with a Copy button, and where the other ways
// to share it are.
function Share({ data }: { data: ScheduleData }) {
  const [copied, setCopied] = useState<"yes" | "no" | null>(null);
  const area = useRef<HTMLTextAreaElement | null>(null);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(data.text);
      setCopied("yes");
      return;
    } catch {
      // A plain http address has no clipboard: select the text and copy it
      // the older way.
    }
    try {
      area.current?.focus();
      area.current?.select();
      setCopied(document.execCommand("copy") ? "yes" : "no");
    } catch {
      setCopied("no");
    }
  };
  return (
    <Card title="Share the schedule" description="Paste the text into a message, a post or the club website, or print the page. Both say the times are a guess." data-schedule-share>
      <label className="label" htmlFor="scheduleText">
        The schedule as text
      </label>
      <textarea id="scheduleText" ref={area} className="field min-h-40 text-base" readOnly value={data.text} rows={Math.min(12, data.text.split("\n").length + 1)} />
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button icon="copy" variant="primary" onClick={() => void copy()} data-copy-schedule>
          Copy the text
        </Button>
        <ButtonLink icon="print" href="/desk/schedule/print">
          Print, save as PDF or as a picture
        </ButtonLink>
        {copied && (
          <span role="status" className={copied === "yes" ? "text-good" : "text-warn"}>
            {copied === "yes" ? "Copied. Paste it where you want it." : "This browser would not copy it. The text is selected: copy it with the keyboard."}
          </span>
        )}
      </div>
      <p className="mt-3 text-base text-soft">
        With the website link set up, a club website on version 1.1 of the link is sent this schedule by itself. A website on version 1.0 does not take it: paste the text there instead.
      </p>
    </Card>
  );
}
