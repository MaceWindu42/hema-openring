"use client";

// The people list on the organiser's desk, and the spreadsheet import.
//
// The import is always in two steps: check, then save. Checking shows how
// many people, how many per division, and every problem in plain words.
// Nothing is saved until the organiser presses the save button.
import { useRef, useState } from "react";
import { ApiError, api } from "@/lib/client/api";
import { StillWorking } from "@/lib/client/still-working";
import type { ImportPlan } from "@/lib/contestants";
import type { DeskData } from "@/lib/server/desk";

type Act = (body: Record<string, unknown>, options?: { confirm?: string }) => Promise<boolean>;

const people = (count: number) => (count === 1 ? "1 person" : `${count} people`);

export function People({
  data,
  act,
  busy,
  onSaved,
}: {
  data: DeskData;
  act: Act;
  busy: boolean;
  // Called with fresh desk data after an import is saved.
  onSaved: (data: DeskData, message: string) => void;
}) {
  const [name, setName] = useState("");
  const [club, setClub] = useState("");
  const [eventId, setEventId] = useState("");

  // The import: the text being checked, the divisions ticked for creating,
  // and the plan the server worked out for them.
  const [pasted, setPasted] = useState("");
  const [text, setText] = useState<string | null>(null);
  const [create, setCreate] = useState<string[]>([]);
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [checking, setChecking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const add = async (event: React.FormEvent) => {
    event.preventDefault();
    if (await act({ action: "addFighter", name, club, eventId: eventId || null })) {
      setName("");
      setClub("");
    }
  };

  const check = async (source: string, createEvents: string[]) => {
    setChecking(true);
    setProblem(null);
    try {
      const result = await api<{ plan: ImportPlan | null }>("/api/desk", {
        body: { action: "checkImport", text: source, createEvents },
        heavy: true,
      });
      setText(source);
      setCreate(createEvents);
      setPlan(result.plan);
    } catch (failure) {
      setProblem(failure instanceof ApiError ? failure.message : "That did not work. Try again.");
    } finally {
      setChecking(false);
    }
  };

  const cancel = () => {
    setText(null);
    setPlan(null);
    setCreate([]);
    setProblem(null);
    if (fileInput.current) fileInput.current.value = "";
  };

  const save = async () => {
    if (text === null) return;
    setChecking(true);
    setProblem(null);
    try {
      const result = await api<{ message: string | null; data: DeskData }>("/api/desk", {
        body: { action: "saveImport", text, createEvents: create },
        heavy: true,
      });
      onSaved(result.data, result.message ?? "Saved.");
      setPasted("");
      cancel();
    } catch (failure) {
      setProblem(failure instanceof ApiError ? failure.message : "That did not work. Try again.");
    } finally {
      setChecking(false);
    }
  };

  const working = busy || checking;

  return (
    <section className="card">
      <h2 className="text-2xl font-bold">Fighters</h2>

      <h3 className="mt-4 text-xl font-bold">Add many at once from a spreadsheet</h3>
      <p className="mt-1 text-base text-soft">
        One row per person: <span className="font-semibold text-white">name</span>, <span className="font-semibold text-white">club</span>,
        then one column for each division, marked with an x when the person is entered in it. The template already has this
        event&apos;s divisions as columns. Importing the same people again never adds them twice: it updates them.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <a className="btn" href="/api/desk/people?file=template">
          Download the template
        </a>
        <a className="btn" href="/api/desk/people?file=list">
          Download the current list
        </a>
      </div>

      <StillWorking busy={checking} className="notice mt-3" />

      {plan === null && (
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-line p-4">
            <p className="label">From a file</p>
            <p className="hint mb-3">A .csv file saved from any spreadsheet program.</p>
            <label className="btn btn-primary cursor-pointer">
              Choose a CSV file
              <input
                ref={fileInput}
                type="file"
                accept=".csv,.tsv,.txt,text/csv,text/plain"
                className="sr-only"
                disabled={working}
                onChange={async (event) => {
                  const file = event.target.files?.[0];
                  if (file) await check(await file.text(), []);
                }}
              />
            </label>
          </div>
          <div className="rounded-xl border border-line p-4">
            <label className="label" htmlFor="pasteRows">
              Or paste from a spreadsheet
            </label>
            <p className="hint mb-2">Select the rows in the spreadsheet, including the first row with the column names, copy, and paste here.</p>
            <textarea
              id="pasteRows"
              className="field min-h-28 font-mono text-sm"
              value={pasted}
              onChange={(event) => setPasted(event.target.value)}
              spellCheck={false}
              wrap="off"
            />
            <button type="button" className="btn btn-primary mt-3" disabled={working || pasted.trim() === ""} onClick={() => check(pasted, [])}>
              Check what was pasted
            </button>
          </div>
        </div>
      )}

      {problem && (
        <p className="notice notice-warn mt-4" role="alert">
          {problem}
        </p>
      )}

      {plan !== null && (
        <div className="mt-4 rounded-xl border-2 border-accent p-4" aria-live="polite">
          <h4 className="text-xl font-bold">Check before saving</h4>
          <p className="mt-1 text-base text-soft">Nothing has been saved yet.</p>

          <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Count label="People read" value={plan.summary.people} />
            <Count label="Will be added" value={plan.summary.add} />
            <Count label="Will be changed" value={plan.summary.change} />
            <Count label="Left as they are" value={plan.summary.same} />
          </dl>

          {plan.summary.perEvent.length > 0 && (
            <>
              <p className="mt-4 font-semibold">Entered in each division, in this file</p>
              <ul className="mt-1 flex flex-wrap gap-2">
                {plan.summary.perEvent.map((item) => (
                  <li key={item.name} className="rounded-full border border-line px-3 py-1">
                    {item.name}: {people(item.count)}
                    {plan.eventsToCreate.includes(item.name) ? " (new division)" : ""}
                  </li>
                ))}
              </ul>
            </>
          )}

          {(plan.unmatchedColumns.length > 0 || plan.eventsToCreate.length > 0) && (
            <div className="mt-4">
              <p className="font-semibold">Columns that match no division</p>
              <p className="hint">Tick a column to create it as a new division and enter the people marked in it. Leave it unticked to ignore it.</p>
              <div className="mt-2 flex flex-col gap-1">
                {[...plan.eventsToCreate, ...plan.unmatchedColumns].map((column) => {
                  const ticked = create.some((item) => item.toLowerCase() === column.toLowerCase());
                  return (
                    <label key={column} className="flex min-h-12 cursor-pointer items-center gap-3">
                      <input
                        type="checkbox"
                        className="h-6 w-6"
                        checked={ticked}
                        disabled={working}
                        onChange={() =>
                          text !== null &&
                          check(text, ticked ? create.filter((item) => item.toLowerCase() !== column.toLowerCase()) : [...create, column])
                        }
                      />
                      Create the division &quot;{column}&quot;
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {plan.problems.length > 0 && (
            <div className="notice notice-warn mt-4" role="alert">
              <p className="font-semibold">{plan.problems.length === 1 ? "One thing to know" : `${plan.problems.length} things to know`}</p>
              <ul className="mt-1 list-disc pl-5">
                {plan.problems.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          )}

          {plan.likelyDuplicates.length > 0 && (
            <div className="notice notice-warn mt-4" role="alert">
              <p className="font-semibold">These may be the same person entered twice. You decide.</p>
              <ul className="mt-1 list-disc pl-5">
                {plan.likelyDuplicates.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          )}

          <PlanList title="Will be added" rows={plan.people.filter((person) => person.action === "add")} />
          <PlanList title="Will be changed" rows={plan.people.filter((person) => person.action === "change")} />

          <div className="mt-4 flex flex-wrap gap-3">
            <button type="button" className="btn btn-primary min-h-14 px-8 text-lg" disabled={working || !plan.canApply} onClick={save}>
              {plan.canApply ? "Save these changes" : "Nothing to save"}
            </button>
            <button type="button" className="btn min-h-14" disabled={working} onClick={cancel}>
              Cancel
            </button>
          </div>
        </div>
      )}

      <h3 className="mt-6 text-xl font-bold">Add one by hand</h3>
      <form className="mt-3 grid gap-4 sm:grid-cols-3" onSubmit={add}>
        <div>
          <label className="label" htmlFor="fighterName">
            Name
          </label>
          <input id="fighterName" className="field" value={name} onChange={(event) => setName(event.target.value)} maxLength={120} required />
        </div>
        <div>
          <label className="label" htmlFor="fighterClub">
            Club
          </label>
          <input id="fighterClub" className="field" value={club} onChange={(event) => setClub(event.target.value)} maxLength={120} />
        </div>
        <div>
          <label className="label" htmlFor="fighterDivision">
            Division
          </label>
          <select id="fighterDivision" className="field" value={eventId} onChange={(event) => setEventId(event.target.value)}>
            <option value="">None yet</option>
            {data.divisions.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </div>
        <div className="sm:col-span-3">
          <button type="submit" className="btn btn-primary" disabled={working || !name.trim()}>
            Add the fighter
          </button>
        </div>
      </form>

      <h3 className="mt-6 text-xl font-bold">On the list: {people(data.fighters.length)}</h3>
      {data.fighters.length > 0 && (
        <ul className="mt-2 flex flex-col gap-2">
          {data.fighters.map((fighter) => (
            <li key={fighter.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border border-line p-3">
              <p className="min-w-44 flex-1 font-semibold">
                {fighter.name}
                {fighter.isDemo && <span className="ml-2 rounded-full border border-accent px-2 text-sm font-normal text-accent">made up</span>}
                <span className="block text-sm font-normal text-soft">{fighter.club || "No club given"}</span>
              </p>
              <p className="min-w-44 flex-1 text-sm">
                {fighter.divisions.length > 0 ? fighter.divisions.join(", ") : <span className="text-soft">Not entered in a division</span>}
                {fighter.tier ? ` (tier ${fighter.tier})` : ""}
                {fighter.withdrawn.length > 0 && <span className="block text-soft">Withdrawn from: {fighter.withdrawn.join(", ")}</span>}
              </p>
              <p className="min-w-32 flex-1 text-sm text-soft">
                {[
                  fighter.hemaRatingsId ? `HEMA Ratings id ${fighter.hemaRatingsId}` : "",
                  fighter.ratingsConsent === true ? "Agreed to HEMA Ratings" : fighter.ratingsConsent === false ? "No to HEMA Ratings" : "",
                  fighter.noPhotos ? "No photos" : "",
                ]
                  .filter(Boolean)
                  .join(". ")}
              </p>
              {fighter.inMatches ? (
                <span className="w-[5.5rem] text-sm text-soft">In a match</span>
              ) : (
                <button
                  type="button"
                  className="btn btn-small"
                  disabled={working}
                  onClick={() => act({ action: "removeFighter", fighterId: fighter.id }, { confirm: `Remove ${fighter.name} from the list?` })}
                >
                  Remove
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Count({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-line p-3">
      <dt className="text-sm text-soft">{label}</dt>
      <dd className="digits text-3xl font-bold">{value}</dd>
    </div>
  );
}

// The first rows of a list of planned changes, with a count of the rest.
function PlanList({ title, rows }: { title: string; rows: ImportPlan["people"] }) {
  if (rows.length === 0) return null;
  const shown = rows.slice(0, 40);
  return (
    <div className="mt-4">
      <p className="font-semibold">
        {title}: {people(rows.length)}
      </p>
      <ul className="mt-1 flex flex-col gap-1 text-sm">
        {shown.map((person) => (
          <li key={person.line} className="rounded-lg border border-line px-3 py-2">
            <span className="font-semibold">{person.name}</span>
            {person.club ? <span className="text-soft"> ({person.club})</span> : null}
            {": "}
            {person.action === "add"
              ? person.enter.length > 0
                ? `entered in ${person.enter.map((entry) => entry.event).join(", ")}`
                : "not entered in a division"
              : person.changes.join(", ")}
          </li>
        ))}
      </ul>
      {rows.length > shown.length && <p className="hint">And {rows.length - shown.length} more.</p>}
    </div>
  );
}
