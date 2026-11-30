"use client";

// The check-in desk at the door, made for one person with a phone or a
// laptop: find a person by name, filter by division and by who still needs
// something, check them in with one tap, and open a person to check their
// gear for each division they are entered in.
//
// On an event of several days it shows one day: the running day unless
// another is picked. Each person checks in once on each day they fight.
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { GEAR_LABELS, GEAR_NOTE_MAX, type GearStatus } from "@/lib/check-in";
import { CHECK_IN_SHOWS, checkInCounts, filterPeople, gearChecksText, isCheckInShow, sortForDoor, splitForDoor, type CheckInShow } from "@/lib/check-in-filter";
import { gearAtRingLabel } from "@/lib/gear-at-ring";
import { ApiError, api } from "@/lib/client/api";
import { clockTime } from "@/lib/queue";
import type { CheckInData } from "@/lib/server/check-in";
import { Tabs } from "../ui/menus";
import { ShowMore, usePaged } from "../ui/paging";
import { Badge, Button, Card, Disclosure, EmptyState, HowThisWorks, PageHeader, type Tone } from "../ui/parts";
import { DeskShell } from "./DeskShell";
import { DayPicker } from "./days";

type Message = { tone: "good" | "warn"; text: string };
type Person = CheckInData["people"][number];
type Entry = Person["entries"][number];

export function CheckIn({ initial, show: firstShow, division: firstDivision }: { initial: CheckInData; show?: string; division?: string }) {
  const [data, setData] = useState(initial);
  const [message, setMessage] = useState<Message | null>(null);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");
  const [show, setShow] = useState<CheckInShow>(isCheckInShow(firstShow) ? firstShow : "everyone");
  const [division, setDivision] = useState(firstDivision && initial.divisions.some((item) => item.id === firstDivision) ? firstDivision : "all");
  const [openId, setOpenId] = useState<string | null>(null);
  const busyRef = useRef(false);
  const router = useRouter();
  // The day shown, for the questions asked while another is being picked.
  const dayRef = useRef(initial.dayId);
  const multi = data.days.length > 1;
  const shownDay = data.days.find((day) => day.id === data.dayId);
  const running = data.days.find((day) => day.id === data.currentDayId);

  const pickDay = useCallback(
    async (dayId: string) => {
      dayRef.current = dayId;
      setDivision("all");
      try {
        const url = new URL(window.location.href);
        url.searchParams.set("day", dayId);
        window.history.replaceState(window.history.state, "", url);
      } catch {
        // The address not changing only matters for a reload.
      }
      try {
        setData(await api<CheckInData>(`/api/desk/check-in?day=${encodeURIComponent(dayId)}`, { timeoutMs: 10_000 }));
      } catch (problem) {
        if (problem instanceof ApiError && problem.status === 401) router.replace("/sign-in");
        else setMessage({ tone: "warn", text: problem instanceof ApiError ? problem.message : "That did not work. Try again." });
      }
    },
    [router],
  );

  // Another phone at the door may be checking people in too.
  useEffect(() => {
    const timer = setInterval(async () => {
      if (busyRef.current || document.hidden) return;
      try {
        const fresh = await api<CheckInData>(`/api/desk/check-in?day=${encodeURIComponent(dayRef.current)}`, { timeoutMs: 5000 });
        if (!busyRef.current && fresh.dayId === dayRef.current) setData(fresh);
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
        const result = await api<{ message: string; data: CheckInData }>("/api/desk/check-in", { body: { ...body, dayId: dayRef.current }, timeoutMs: 20_000 });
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

  const divisions = useMemo(() => new Map(data.divisions.map((item) => [item.id, item])), [data.divisions]);
  const people = useMemo(() => sortForDoor(filterPeople(data.people, { search, show, division }), division), [data.people, search, show, division]);
  const counts = checkInCounts(people, division);
  const held = data.people.reduce((sum, person) => sum + person.entries.filter((entry) => entry.gearHeld && entry.status === "entered").length, 0);
  const chosen = division === "all" ? null : (divisions.get(division) ?? null);
  const row = (person: Person) => (
    <PersonRow
      key={person.id}
      person={person}
      division={division}
      divisions={divisions}
      open={openId === person.id}
      onToggle={() => setOpenId(openId === person.id ? null : person.id)}
      busy={busy}
      act={act}
    />
  );

  return (
    <DeskShell page="checkIn" eventName={data.tournamentName} badges={{ checkIn: held }} dayTitle={multi ? running?.title : undefined}>
      <PageHeader
        title={multi ? `Check-in, ${shownDay?.name ?? ""}` : "Check-in"}
        description={
          multi
            ? `Everyone fighting on ${shownDay?.name ?? "this day"} checks in that day. Only that day's divisions are listed.`
            : "Find a person, check them in with one tap, then tap them to check their gear."
        }
      />
      <DayPicker days={data.days} value={data.dayId} currentId={data.currentDayId} onChange={(id) => void pickDay(id)} />
      {multi && data.gearEachDay && <p className="text-base text-soft">Gear is checked again each day: a check from another day does not count here.</p>}
      {message && (
        <div
          className={`notice sticky top-40 z-10 flex sm:top-20 items-start justify-between gap-3 bg-panel ${message.tone === "good" ? "notice-good" : "notice-warn"}`}
          role={message.tone === "warn" ? "alert" : "status"}
        >
          <p className="min-w-0 break-words">{message.text}</p>
          <Button small className="shrink-0" onClick={() => setMessage(null)}>
            OK
          </Button>
        </div>
      )}

      {/* The search stays at the top of a phone's screen, under the desk's own bar, as the list scrolls. */}
      <div className="sticky top-16 z-10 -mx-4 border-b border-line bg-ink/95 px-4 py-2 backdrop-blur sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0 sm:backdrop-blur-none" data-check-in-search>
        <label className="label" htmlFor="checkInSearch">
          Find a person
        </label>
        <input
          id="checkInSearch"
          className="field"
          type="search"
          value={search}
          placeholder="Part of a name or a club"
          autoComplete="off"
          onChange={(event) => setSearch(event.target.value)}
        />
      </div>
      <Card className="flex flex-col gap-3">
        <div className="grid gap-3 sm:grid-cols-[minmax(0,18rem)_minmax(0,1fr)] sm:items-end">
          <div>
            <label className="label" htmlFor="checkInDivision">
              Division
            </label>
            <select id="checkInDivision" className="field" value={division} onChange={(event) => setDivision(event.target.value)}>
              <option value="all">Every division</option>
              {data.divisions.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </div>
          <Tabs label="Who to list" value={show} onChange={(id) => setShow(id as CheckInShow)} items={CHECK_IN_SHOWS.map((item) => ({ id: item.id, label: item.label }))} />
        </div>
        <p className="digits text-base" aria-live="polite" data-filtered-counts>
          <span className="font-semibold">{counts.people === 1 ? "1 person" : `${counts.people} people`}</span>
          <span className="text-soft">
            : {counts.checkedIn} checked in. {gearChecksText(counts.gearToCheck)}.
          </span>
        </p>
        {chosen && chosen.gearAtRing !== "none" && (
          <p className="text-base text-soft">
            {chosen.name} checks gear again at the ring ({gearAtRingLabel(chosen.gearAtRing).toLowerCase()}), so its draw does not wait for the gear
            check here.
          </p>
        )}
      </Card>

      {people.length === 0 ? (
        <EmptyState title="Nobody to show">
          {search || show !== "everyone" || division !== "all"
            ? "Try fewer letters, or another filter."
            : multi && data.divisions.length === 0
              ? "No division is fought on this day. Put divisions on their days from Divisions."
              : "Add people on the Fighters page first."}
        </EmptyState>
      ) : !search.trim() && show === "everyone" ? (
        <DoorGroups people={people} division={division} row={row} />
      ) : (
        <PersonList people={people} resetKey={`${search}|${show}|${division}`} row={row} />
      )}

      <HowThisWorks>
        <p>
          Check in is one tap. It can be undone until the person&apos;s first match starts.
          {multi ? " On an event of several days, people check in on each day they fight, and the list shows the day picked above." : ""}
        </p>
        <p>
          Gear is checked for each division, because each weapon has its own kit. Open a person, read the checklist out if you need it, then
          press Passed, Needs fixing or Not yet. A note about what to fix shows here and on the division&apos;s page, never on a public screen.
        </p>
        <p>
          Only people who are checked in with their gear passed go into a division&apos;s draw, unless the organiser switches that off on the
          division&apos;s page. A division that checks gear again at the ring draws everyone checked in.
        </p>
        <p>When a ring finds no sticker or fails someone&apos;s gear, they show here as Sent back from a ring. Passing their gear here lets their matches go ahead.</p>
      </HowThisWorks>
    </DeskShell>
  );
}

// People at the door are taller rows than most lists, so a page is 15 of
// them: the list and its filters fit about two screens.
const DOOR_ROWS = 15;

// A list of people, a page at a time.
function PersonList({ people, resetKey, row }: { people: Person[]; resetKey: string; row: (person: Person) => React.ReactNode }) {
  const page = usePaged(people, DOOR_ROWS, resetKey);
  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-col gap-2">{page.shown.map(row)}</ul>
      <ShowMore {...page.more} />
    </div>
  );
}

// The door's usual view: who still needs something first, and everyone
// who is done folded away under its count.
function DoorGroups({ people, division, row }: { people: Person[]; division: string; row: (person: Person) => React.ReactNode }) {
  const { needs, done } = splitForDoor(people, division);
  return (
    <div className="flex flex-col gap-4" data-door-groups>
      <section className="flex flex-col gap-2" aria-labelledby="stillNeedHeading">
        <h2 id="stillNeedHeading" className="text-xl font-bold">
          Still to check in or check gear <span className="digits text-base font-normal text-soft">({needs.length})</span>
        </h2>
        {needs.length === 0 ? <p className="text-base text-soft">Nobody: everyone listed is checked in with their gear passed.</p> : <PersonList people={needs} resetKey={division} row={row} />}
      </section>
      {done.length > 0 && (
        <Disclosure title={`Checked in and gear passed (${done.length})`} icon="done" bodyClassName="flex flex-col gap-2 px-2 pb-3 sm:px-3" data-door-done>
          <PersonList people={done} resetKey={division} row={row} />
        </Disclosure>
      )}
    </div>
  );
}

function gearChip(entry: Entry): { tone: Tone; text: string } {
  if (entry.status === "withdrawn") return { tone: "neutral", text: "Withdrawn" };
  if (entry.gearHeld) return { tone: "warn", text: "Sent back from a ring" };
  if (entry.gear === "passed") return { tone: "good", text: "Gear passed" };
  if (entry.gear === "needsFixing") return { tone: "warn", text: "Gear needs fixing" };
  return { tone: "neutral", text: "Gear not checked" };
}

function PersonRow({
  person,
  division,
  divisions,
  open,
  onToggle,
  busy,
  act,
}: {
  person: Person;
  division: string;
  divisions: Map<string, CheckInData["divisions"][number]>;
  open: boolean;
  onToggle: () => void;
  busy: boolean;
  act: (body: Record<string, unknown>) => Promise<boolean>;
}) {
  const entries = person.entries.filter((entry) => division === "all" || entry.divisionId === division);
  return (
    <li className={`scroll-mt-40 rounded-2xl border bg-panel sm:scroll-mt-24 ${open ? "border-soft" : "border-line"}`} data-person={person.id}>
      <div className="flex items-stretch gap-2 p-2">
        <button type="button" className="flex min-h-12 min-w-0 flex-1 flex-col items-start gap-1 rounded-xl px-2 py-1 text-left hover:bg-raised/50" aria-expanded={open} onClick={onToggle}>
          <span className="flex w-full flex-wrap items-baseline gap-x-2">
            <span className="break-words text-lg font-bold">{person.name}</span>
            {person.club && <span className="min-w-0 break-words text-base text-soft">{person.club}</span>}
          </span>
          {person.otherDays.length > 0 && <span className="text-sm text-soft">Also fights on {person.otherDays.join(" and ")}</span>}
          <span className="flex w-full min-w-0 flex-wrap gap-1.5">
            <Badge tone={person.checkedIn ? "good" : "neutral"}>{person.checkedIn ? "Checked in" : "Not checked in"}</Badge>
            {entries.map((entry) => {
              const chip = gearChip(entry);
              return (
                <Badge key={entry.divisionId} tone={chip.tone}>
                  {division === "all" ? `${entry.division}: ` : ""}
                  {chip.text}
                </Badge>
              );
            })}
          </span>
        </button>
        {!person.checkedIn && (
          <Button className="shrink-0 self-center" disabled={busy} onClick={() => act({ action: "checkIn", personId: person.id, checkedIn: true })}>
            Check in
          </Button>
        )}
      </div>
      {open && (
        <div className="flex flex-col gap-3 border-t border-line p-3">
          {person.checkedIn && (
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-semibold text-good">Checked in{person.checkedInAt ? ` at ${clockTime(person.checkedInAt)}` : ""}</p>
              <Button
                small
                variant="quiet"
                disabled={busy || person.undoBlocked !== null}
                onClick={() => {
                  if (window.confirm(`Take back ${person.name}'s check-in?`)) void act({ action: "checkIn", personId: person.id, checkedIn: false });
                }}
              >
                Undo check-in
              </Button>
              {person.undoBlocked && <p className="hint w-full">{person.undoBlocked}</p>}
            </div>
          )}
          <ul className="flex flex-col gap-3">
            {entries.map((entry) => (
              <GearCheck key={entry.divisionId} person={person} entry={entry} division={divisions.get(entry.divisionId)} busy={busy} act={act} />
            ))}
          </ul>
        </div>
      )}
    </li>
  );
}

const GEAR_TONE: Record<GearStatus, string> = { notYet: "text-soft", passed: "text-good", needsFixing: "text-warn" };

function GearCheck({
  person,
  entry,
  division,
  busy,
  act,
}: {
  person: Person;
  entry: Entry;
  division: CheckInData["divisions"][number] | undefined;
  busy: boolean;
  act: (body: Record<string, unknown>) => Promise<boolean>;
}) {
  const [fixing, setFixing] = useState(false);
  const [note, setNote] = useState(entry.gearNote);
  const [showList, setShowList] = useState(false);
  const checklist = division?.checklist ?? [];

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
        <p className={`font-semibold ${entry.gearHeld ? "text-warn" : GEAR_TONE[entry.gear]}`}>
          {entry.gearHeld ? "Needs checking" : GEAR_LABELS[entry.gear]}
          {(entry.gear === "needsFixing" || entry.gearHeld) && entry.gearNote ? `: ${entry.gearNote}` : ""}
        </p>
      </div>
      {division && division.gearAtRing !== "none" && <p className="text-sm text-soft">Checked again at the ring: {gearAtRingLabel(division.gearAtRing).toLowerCase()}.</p>}
      {entry.lastCheck && (
        <p className="text-sm text-soft">
          Last check: {entry.lastCheck.text}, {clockTime(entry.lastCheck.at)}.
        </p>
      )}
      <div className="mt-2 flex flex-wrap gap-2">
        <Button small className={entry.gear === "passed" && !entry.gearHeld ? "btn-on" : ""} aria-pressed={entry.gear === "passed" && !entry.gearHeld} disabled={busy} onClick={() => set("passed")}>
          Passed
        </Button>
        <Button
          small
          className={entry.gear === "needsFixing" ? "btn-on" : ""}
          aria-pressed={entry.gear === "needsFixing"}
          disabled={busy}
          aria-expanded={fixing}
          onClick={() => {
            setNote(entry.gear === "needsFixing" ? entry.gearNote : "");
            setFixing(true);
          }}
        >
          Needs fixing
        </Button>
        <Button small className={entry.gear === "notYet" && !entry.gearHeld ? "btn-on" : ""} aria-pressed={entry.gear === "notYet" && !entry.gearHeld} disabled={busy} onClick={() => set("notYet")}>
          Not yet
        </Button>
        <Button small variant="quiet" aria-expanded={showList} onClick={() => setShowList((now) => !now)}>
          {showList ? "Hide the checklist" : "Show the checklist"}
        </Button>
      </div>
      {showList && (
        <ul className="mt-2 list-disc pl-6 text-base">
          {checklist.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      )}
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
              <Button key={item} small onClick={() => addItem(item)}>
                {item}
              </Button>
            ))}
          </div>
          <label className="label" htmlFor={`note-${person.id}-${entry.divisionId}`}>
            What needs fixing
          </label>
          <input id={`note-${person.id}-${entry.divisionId}`} className="field" value={note} maxLength={GEAR_NOTE_MAX} onChange={(event) => setNote(event.target.value)} />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="primary" disabled={busy}>
              Save: needs fixing
            </Button>
            <Button onClick={() => setFixing(false)}>Cancel</Button>
          </div>
        </form>
      )}
      {entry.history.length > 1 && (
        <Disclosure className="mt-2" title={`Earlier checks (${entry.history.length})`} bodyClassName="px-4 pb-3">
          <ul className="flex flex-col gap-1 text-sm text-soft">
            {entry.history.map((check, index) => (
              <li key={`${check.at}-${index}`}>
                {clockTime(check.at)}: {check.text}
              </li>
            ))}
          </ul>
        </Disclosure>
      )}
    </li>
  );
}
