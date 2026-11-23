"use client";

// The check-in desk at the door, made for a phone or a laptop: find a
// person by name, check them in with one tap, then check their gear for
// each division they are entered in against that division's checklist.
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { GEAR_LABELS, GEAR_NOTE_MAX, type GearStatus } from "@/lib/check-in";
import { ApiError, api } from "@/lib/client/api";
import { clockTime } from "@/lib/queue";
import type { CheckInData } from "@/lib/server/check-in";

type Message = { tone: "good" | "warn"; text: string };
type Show = "everyone" | "notCheckedIn" | "gearToCheck";

// Lower case with accents taken off, so "ines" finds "Inês".
const fold = (text: string) =>
  text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

export function CheckIn({ initial }: { initial: CheckInData }) {
  const [data, setData] = useState(initial);
  const [message, setMessage] = useState<Message | null>(null);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");
  const [show, setShow] = useState<Show>("everyone");
  const busyRef = useRef(false);
  const router = useRouter();

  // Another phone at the door may be checking people in too.
  useEffect(() => {
    const timer = setInterval(async () => {
      if (busyRef.current || document.hidden) return;
      try {
        const fresh = await api<CheckInData>("/api/desk/check-in", { timeoutMs: 5000 });
        if (!busyRef.current) setData(fresh);
      } catch (problem) {
        if (problem instanceof ApiError && problem.status === 401) router.replace("/sign-in");
      }
    }, 5000);
    return () => clearInterval(timer);
  }, [router]);

  const act = useCallback(
    async (body: Record<string, unknown>): Promise<boolean> => {
      busyRef.current = true;
      setBusy(true);
      try {
        const result = await api<{ message: string; data: CheckInData }>("/api/desk/check-in", { body, timeoutMs: 20_000 });
        setData(result.data);
        setMessage({ tone: "good", text: result.message });
        return true;
      } catch (problem) {
        if (problem instanceof ApiError && problem.status === 401) {
          router.replace("/sign-in");
          return false;
        }
        setMessage({ tone: "warn", text: problem instanceof ApiError ? problem.message : "That did not work. Try again." });
        return false;
      } finally {
        busyRef.current = false;
        setBusy(false);
      }
    },
    [router],
  );

  const checklists = useMemo(() => new Map(data.divisions.map((division) => [division.id, division.checklist])), [data.divisions]);

  const people = useMemo(() => {
    const words = fold(search).split(/\s+/).filter(Boolean);
    return data.people.filter((person) => {
      const text = fold(`${person.name} ${person.club}`);
      if (!words.every((word) => text.includes(word))) return false;
      if (show === "notCheckedIn") return !person.checkedIn;
      if (show === "gearToCheck") return person.entries.some((entry) => entry.status === "entered" && entry.gear !== "passed");
      return true;
    });
  }, [data.people, search, show]);

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-4 pb-24 sm:p-8">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-lg font-semibold text-soft">{data.tournamentName}</p>
          <h1 className="text-3xl font-bold sm:text-4xl">Check-in and gear</h1>
        </div>
        <a className="btn" href="/desk">
          Back to the desk
        </a>
      </header>

      {message && (
        <div
          className={`notice sticky top-2 z-10 flex items-start justify-between gap-3 bg-panel ${message.tone === "good" ? "notice-good" : "notice-warn"}`}
          role={message.tone === "warn" ? "alert" : "status"}
        >
          <p className="min-w-0 break-words">{message.text}</p>
          <button type="button" className="btn btn-small shrink-0" onClick={() => setMessage(null)}>
            OK
          </button>
        </div>
      )}

      <section className="card" aria-label="How far check-in has got">
        <ul className="flex flex-col gap-2">
          {data.divisions
            .filter((division) => division.entered > 0)
            .map((division) => (
              <li key={division.id} className="flex flex-wrap items-baseline justify-between gap-x-4">
                <span className="font-semibold">{division.name}</span>
                <span className="digits text-soft" data-counts={division.id}>
                  {division.entered} entered, {division.checkedIn} checked in, {division.gearPassed} gear passed
                </span>
              </li>
            ))}
        </ul>
        <p className="hint">
          Only people who are checked in with their gear passed go into a division&apos;s draw, unless the organiser switches that off on
          the division&apos;s page.
        </p>
      </section>

      <div className="flex flex-col gap-3">
        <div>
          <label className="label" htmlFor="checkInSearch">
            Find a person
          </label>
          <input
            id="checkInSearch"
            className="field"
            type="search"
            value={search}
            placeholder="Type part of a name or a club"
            autoComplete="off"
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Who to list">
          {(
            [
              ["everyone", "Everyone"],
              ["notCheckedIn", "Not checked in"],
              ["gearToCheck", "Gear to check"],
            ] as const
          ).map(([value, label]) => (
            <button key={value} type="button" className={`btn btn-small ${show === value ? "btn-primary" : ""}`} aria-pressed={show === value} onClick={() => setShow(value)}>
              {label}
            </button>
          ))}
        </div>
        <p className="text-base text-soft" aria-live="polite">
          {people.length === 1 ? "1 person" : `${people.length} people`}
        </p>
      </div>

      <ul className="flex flex-col gap-3">
        {people.map((person) => (
          <PersonCard key={person.id} person={person} checklists={checklists} busy={busy} act={act} />
        ))}
      </ul>
    </main>
  );
}

function PersonCard({
  person,
  checklists,
  busy,
  act,
}: {
  person: CheckInData["people"][number];
  checklists: Map<string, string[]>;
  busy: boolean;
  act: (body: Record<string, unknown>) => Promise<boolean>;
}) {
  return (
    <li className="card flex flex-col gap-3" data-person={person.id}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="break-words text-xl font-bold">{person.name}</p>
          {person.club && <p className="break-words text-base text-soft">{person.club}</p>}
        </div>
        {person.checkedIn ? (
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-semibold text-good">Checked in{person.checkedInAt ? ` at ${clockTime(person.checkedInAt)}` : ""}</p>
            <button
              type="button"
              className="btn btn-small"
              disabled={busy || person.undoBlocked !== null}
              title={person.undoBlocked ?? undefined}
              onClick={() => {
                if (window.confirm(`Take back ${person.name}'s check-in?`)) void act({ action: "checkIn", personId: person.id, checkedIn: false });
              }}
            >
              Undo check-in
            </button>
          </div>
        ) : (
          <button type="button" className="btn btn-primary" disabled={busy} onClick={() => act({ action: "checkIn", personId: person.id, checkedIn: true })}>
            Check in
          </button>
        )}
      </div>
      {person.undoBlocked && person.checkedIn && <p className="hint">{person.undoBlocked}</p>}
      <ul className="flex flex-col gap-3">
        {person.entries.map((entry) => (
          <GearCheck key={entry.divisionId} person={person} entry={entry} checklist={checklists.get(entry.divisionId) ?? []} busy={busy} act={act} />
        ))}
      </ul>
    </li>
  );
}

const GEAR_TONE: Record<GearStatus, string> = { notYet: "text-soft", passed: "text-good", needsFixing: "text-warn" };

function GearCheck({
  person,
  entry,
  checklist,
  busy,
  act,
}: {
  person: CheckInData["people"][number];
  entry: CheckInData["people"][number]["entries"][number];
  checklist: string[];
  busy: boolean;
  act: (body: Record<string, unknown>) => Promise<boolean>;
}) {
  const [fixing, setFixing] = useState(false);
  const [note, setNote] = useState(entry.gearNote);
  const [showList, setShowList] = useState(false);

  if (entry.status === "withdrawn") {
    return (
      <li className="rounded-xl border border-line p-3">
        <p className="font-semibold">{entry.division}</p>
        <p className="text-soft">Withdrawn from this division.</p>
      </li>
    );
  }

  const set = async (status: GearStatus, text = "") => {
    if (await act({ action: "gear", personId: person.id, divisionId: entry.divisionId, status, note: text })) setFixing(false);
  };
  const addItem = (item: string) => setNote((current) => (current ? `${current}; ${item}` : item).slice(0, GEAR_NOTE_MAX));

  return (
    <li className="rounded-xl border border-line p-3" data-gear={`${person.id}:${entry.divisionId}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <p className="font-semibold">Gear for {entry.division}</p>
        <p className={`font-semibold ${GEAR_TONE[entry.gear]}`}>
          {GEAR_LABELS[entry.gear]}
          {entry.gear === "needsFixing" && entry.gearNote ? `: ${entry.gearNote}` : ""}
        </p>
      </div>
      <button type="button" className="btn btn-small mt-2" aria-expanded={showList} onClick={() => setShowList((open) => !open)}>
        {showList ? "Hide the checklist" : "Show the checklist"}
      </button>
      {showList && (
        <ul className="mt-2 list-disc pl-6 text-base">
          {checklist.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      )}
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" className={`btn btn-small ${entry.gear === "passed" ? "btn-primary" : ""}`} disabled={busy} onClick={() => set("passed")}>
          Passed
        </button>
        <button
          type="button"
          className={`btn btn-small ${entry.gear === "needsFixing" ? "btn-primary" : ""}`}
          disabled={busy}
          aria-expanded={fixing}
          onClick={() => {
            setNote(entry.gearNote);
            setFixing(true);
          }}
        >
          Needs fixing
        </button>
        <button type="button" className={`btn btn-small ${entry.gear === "notYet" ? "btn-primary" : ""}`} disabled={busy} onClick={() => set("notYet")}>
          Not yet
        </button>
      </div>
      {fixing && (
        <form
          className="mt-3 flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void set("needsFixing", note);
          }}
        >
          <p className="text-sm text-soft">Tap what needs fixing, or write it.</p>
          <div className="flex flex-wrap gap-2">
            {checklist.map((item) => (
              <button key={item} type="button" className="btn btn-small" onClick={() => addItem(item)}>
                {item}
              </button>
            ))}
          </div>
          <label className="label" htmlFor={`note-${person.id}-${entry.divisionId}`}>
            What needs fixing
          </label>
          <input
            id={`note-${person.id}-${entry.divisionId}`}
            className="field"
            value={note}
            maxLength={GEAR_NOTE_MAX}
            onChange={(event) => setNote(event.target.value)}
          />
          <div className="flex flex-wrap gap-2">
            <button type="submit" className="btn btn-primary" disabled={busy}>
              Save: needs fixing
            </button>
            <button type="button" className="btn" onClick={() => setFixing(false)}>
              Cancel
            </button>
          </div>
        </form>
      )}
    </li>
  );
}
