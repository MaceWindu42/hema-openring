"use client";

// Picking the people for a division: people already in the event (found by
// name or club, ticked), and new people typed in by name and club. Used on
// the "Add a division" wizard's people step and on a division's page. It
// only collects the choice; the page that holds it saves it.
import { useState } from "react";
import { Button, ButtonLink } from "../ui/parts";
import { ShowMore, usePaged } from "../ui/paging";

export interface PeopleChoice {
  personIds: string[];
  added: { name: string; club: string }[];
}

export const NO_PEOPLE: PeopleChoice = { personIds: [], added: [] };

// How many people a choice enters: those ticked and the new names typed.
export function choiceCount(choice: PeopleChoice): number {
  return choice.personIds.length + choice.added.filter((person) => person.name.trim() !== "").length;
}

export function AddPeople({
  others,
  value,
  onChange,
  idPrefix = "addPeople",
  inWizard = false,
}: {
  // People in the event who are not in the division yet.
  others: { id: string; name: string; club: string }[];
  value: PeopleChoice;
  onChange: (next: PeopleChoice) => void;
  idPrefix?: string;
  // In the wizard the division does not exist yet, so the spreadsheet
  // import comes after it is created, and there is no link away.
  inWizard?: boolean;
}) {
  const [search, setSearch] = useState("");
  const words = search.trim().toLowerCase();
  const found = words === "" ? others : others.filter((person) => `${person.name} ${person.club}`.toLowerCase().includes(words));
  const { shown, more } = usePaged(found, 20, words);
  const ticked = new Set(value.personIds);
  const toggle = (id: string) => onChange({ ...value, personIds: ticked.has(id) ? value.personIds.filter((item) => item !== id) : [...value.personIds, id] });
  const tickShown = () => onChange({ ...value, personIds: [...new Set([...value.personIds, ...found.map((person) => person.id)])] });
  const added = value.added.length === 0 ? [{ name: "", club: "" }] : value.added;
  const setAdded = (index: number, change: Partial<{ name: string; club: string }>) =>
    onChange({ ...value, added: added.map((person, at) => (at === index ? { ...person, ...change } : person)) });

  return (
    <div className="flex flex-col gap-5" data-add-people>
      <section className="flex flex-col gap-2" aria-labelledby={`${idPrefix}-pick`}>
        <h3 id={`${idPrefix}-pick`} className="text-lg font-bold">
          People already in the event
        </h3>
        {others.length === 0 ? (
          <p className="text-base text-soft">Nobody else is on the event&apos;s list yet. Type new people below.</p>
        ) : (
          <>
            <div className="flex flex-wrap items-end gap-2">
              <div className="min-w-0 flex-1 basis-56">
                <label className="label" htmlFor={`${idPrefix}-search`}>
                  Find by name or club
                </label>
                <input id={`${idPrefix}-search`} className="field" type="search" value={search} onChange={(event) => setSearch(event.target.value)} />
              </div>
              <Button small onClick={tickShown} disabled={found.length === 0}>
                Tick all {found.length === others.length ? "" : "found "}({found.length})
              </Button>
              {value.personIds.length > 0 && (
                <Button small variant="quiet" onClick={() => onChange({ ...value, personIds: [] })}>
                  Untick all
                </Button>
              )}
            </div>
            <ul className="grid gap-1 sm:grid-cols-2" aria-label="People to tick">
              {shown.map((person) => (
                <li key={person.id}>
                  <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-line px-3 py-1.5">
                    <input type="checkbox" className="h-6 w-6 shrink-0 accent-[var(--color-accent)]" checked={ticked.has(person.id)} onChange={() => toggle(person.id)} />
                    <span className="min-w-0">
                      <span className="block truncate font-semibold">{person.name}</span>
                      {person.club && <span className="block truncate text-sm text-soft">{person.club}</span>}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
            {found.length === 0 && <p className="text-base text-soft">Nobody matches that.</p>}
            <ShowMore {...more} />
            <p className="text-base" role="status">
              {value.personIds.length === 0 ? "Nobody ticked yet." : `${value.personIds.length === 1 ? "1 person" : `${value.personIds.length} people`} ticked.`}
            </p>
          </>
        )}
      </section>

      <section className="flex flex-col gap-2" aria-labelledby={`${idPrefix}-new`}>
        <h3 id={`${idPrefix}-new`} className="text-lg font-bold">
          New people
        </h3>
        <ul className="flex flex-col gap-3">
          {added.map((person, index) => (
            <li key={index} className="grid gap-2 sm:grid-cols-2">
              <div className="min-w-0">
                <label className="label" htmlFor={`${idPrefix}-name-${index}`}>
                  Name
                </label>
                <input id={`${idPrefix}-name-${index}`} className="field" value={person.name} maxLength={120} onChange={(event) => setAdded(index, { name: event.target.value })} />
              </div>
              <div className="min-w-0">
                <label className="label" htmlFor={`${idPrefix}-club-${index}`}>
                  Club (optional)
                </label>
                <input id={`${idPrefix}-club-${index}`} className="field" value={person.club} maxLength={120} onChange={(event) => setAdded(index, { club: event.target.value })} />
              </div>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-2">
          <Button small icon="fighters" onClick={() => onChange({ ...value, added: [...added, { name: "", club: "" }] })}>
            Add another
          </Button>
          {added.length > 1 && (
            <Button small variant="quiet" onClick={() => onChange({ ...value, added: added.slice(0, -1) })}>
              Remove the last one
            </Button>
          )}
        </div>
      </section>

      {inWizard ? (
        <p className="text-base text-soft">Many people at once? Create the division first, then import them from a spreadsheet on Fighters, with a column for this division.</p>
      ) : (
        <p className="text-base text-soft">
          Many people at once? Import them from a spreadsheet on Fighters, with a column for this division.{" "}
          <ButtonLink small variant="quiet" href="/desk/fighters">
            Open Fighters
          </ButtonLink>
        </p>
      )}
    </div>
  );
}
