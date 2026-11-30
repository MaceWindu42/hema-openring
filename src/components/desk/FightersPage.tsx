"use client";

// Fighters: everyone on the list, found by name or club and filtered by
// division, with adding one by hand and the spreadsheet import each behind
// a button of their own. Each person can be corrected (name, club, HEMA
// Ratings id and the divisions they enter) from their row.
//
// With no search and every division, the people not in a division yet come
// first, and everyone else is folded under each division they enter, a
// page at a time, so a big event stays a couple of screens long.
import { useMemo, useState, type ReactNode } from "react";
import { deskBadges } from "@/lib/desk-today";
import { foldText } from "@/lib/check-in-filter";
import { fighterGroups } from "@/lib/desk-lists";
import type { DeskData } from "@/lib/server/desk";
import { ShowMore, usePaged } from "../ui/paging";
import { Badge, Button, ButtonLink, Card, Disclosure, EmptyState, HowThisWorks, PageHeader } from "../ui/parts";
import { DeskShell } from "./DeskShell";
import { deskDayTitle } from "./days";
import { ImportPeople } from "./People";
import { DeskNotice, useDesk, type DeskSection } from "./use-desk";

type Fighter = DeskData["fighters"][number];

const people = (count: number) => (count === 1 ? "1 person" : `${count} people`);

// The HEMA Ratings id, consent and photo request, in one line, or "".
const extras = (fighter: Fighter) =>
  [
    fighter.hemaRatingsId ? `HEMA Ratings id ${fighter.hemaRatingsId}` : "",
    fighter.ratingsConsent === true ? "Agreed to HEMA Ratings" : fighter.ratingsConsent === false ? "No to HEMA Ratings" : "",
    fighter.noPhotos ? "No photos" : "",
  ]
    .filter(Boolean)
    .join(". ");

export function FightersPage({ initial }: { initial: DeskData }) {
  const { data, setData, message, setMessage, busy, act } = useDesk(initial);
  const [open, setOpen] = useState<"add" | "import" | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const empty = data.fighters.length === 0;
  const [search, setSearch] = useState("");
  const [division, setDivision] = useState("all");
  const divisionName = data.divisions.find((item) => item.id === division)?.name ?? null;

  const shown = useMemo(() => {
    const words = foldText(search).split(/\s+/).filter(Boolean);
    return data.fighters.filter((fighter) => {
      if (divisionName !== null && !fighter.divisions.includes(divisionName) && !fighter.withdrawn.includes(divisionName)) return false;
      const text = foldText(`${fighter.name} ${fighter.club}`);
      return words.every((word) => text.includes(word));
    });
  }, [data.fighters, search, divisionName]);

  const filtered = search.trim() !== "" || division !== "all";
  const groups = fighterGroups(data.fighters, data.divisions.map((item) => item.name));
  // One person can be listed in several groups: the key says which row is open.
  const row = (fighter: Fighter, key: string) => (
    <FighterRow key={key} fighter={fighter} data={data} act={act} busy={busy} editing={editing === key} onEdit={() => setEditing(editing === key ? null : key)} />
  );

  return (
    <DeskShell dayTitle={deskDayTitle(data)} page="fighters" eventName={data.tournament.name} logo={data.tournament.logo} organiser={data.organiser} badges={deskBadges(data)}>
      <PageHeader
        title="Fighters"
        description="Everyone taking part. A person is on the list once, however many divisions they enter."
        actions={
          // While the list is empty, the empty state below offers these.
          empty && open === null ? undefined : (
            <>
              <Button aria-expanded={open === "add"} onClick={() => setOpen(open === "add" ? null : "add")}>
                Add a person
              </Button>
              <Button aria-expanded={open === "import"} onClick={() => setOpen(open === "import" ? null : "import")}>
                Import from a spreadsheet
              </Button>
            </>
          )
        }
      />
      <DeskNotice message={message} onClose={() => setMessage(null)} busy={busy} />

      {open === "add" && <AddFighter data={data} act={act} busy={busy} />}
      {open === "import" && (
        <ImportPeople
          busy={busy}
          onSaved={(fresh, text) => {
            setData(fresh);
            setMessage({ tone: "good", text });
            setOpen(null);
          }}
        />
      )}

      {!empty && (
        // The search stays at the top of a phone's screen, under the desk's own bar.
        <div
          className="sticky top-16 z-10 -mx-4 border-b border-line bg-ink/95 px-4 py-2 backdrop-blur sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0 sm:backdrop-blur-none"
          data-fighter-search
        >
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,18rem)]">
            <div>
              <label className="label" htmlFor="fighterSearch">
                Find a person
              </label>
              <input
                id="fighterSearch"
                className="field"
                type="search"
                value={search}
                placeholder="Part of a name or a club"
                autoComplete="off"
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
            <div className="hidden sm:block">
              <DivisionFilter data={data} value={division} onChange={setDivision} id="fighterDivisionFilter" />
            </div>
          </div>
        </div>
      )}

      <Card
        title={empty ? "On the list" : `On the list: ${people(data.fighters.length)}`}
        description={empty ? undefined : "A person in two divisions is listed under both. Edit corrects a name, a club or the divisions entered."}
        data-fighters
      >
        {!empty && (
          <>
            <div className="mb-3 sm:hidden">
              <DivisionFilter data={data} value={division} onChange={setDivision} id="fighterDivisionFilterPhone" />
            </div>
            <p className="text-base text-soft" aria-live="polite">
              {filtered ? `Showing ${people(shown.length)}` : "People not in a division yet come first. Open a division to see its people."}
            </p>
          </>
        )}
        {empty ? (
          <EmptyState
            title="Nobody on the list yet"
            action={
              <>
                <Button onClick={() => setOpen("add")}>Add a person</Button>
                <Button variant="primary" onClick={() => setOpen("import")}>
                  Import from a spreadsheet
                </Button>
              </>
            }
          >
            Add people one by one, or many at once from a spreadsheet.
          </EmptyState>
        ) : filtered ? (
          shown.length === 0 ? (
            <EmptyState title="Nobody matches">Try fewer letters, or every division.</EmptyState>
          ) : (
            <FighterList fighters={shown} resetKey={`${search}|${division}`} row={row} />
          )
        ) : (
          <div className="mt-3 flex flex-col gap-3" data-fighter-groups>
            {groups.unentered.length > 0 && (
              <section aria-labelledby="unenteredHeading">
                <h3 id="unenteredHeading" className="text-lg font-bold">
                  Not in a division yet <span className="digits text-base font-normal text-soft">({groups.unentered.length})</span>
                </h3>
                <FighterList fighters={groups.unentered} resetKey="none" row={row} />
              </section>
            )}
            {groups.byDivision.map((group) => (
              <Disclosure key={group.name} title={`${group.name} (${group.fighters.length})`} icon="divisions" bodyClassName="px-3 pb-3" data-fighter-group={group.name}>
                <FighterList fighters={group.fighters} resetKey={group.name} row={row} />
              </Disclosure>
            ))}
          </div>
        )}
      </Card>

      <div className="flex flex-wrap gap-2">
        <ButtonLink small variant="quiet" href="/api/desk/people?file=template">
          Download the template
        </ButtonLink>
        <ButtonLink small variant="quiet" href="/api/desk/people?file=list">
          Download the current list
        </ButtonLink>
      </div>
      <HowThisWorks>
        <p>
          A person is matched on name and club, so importing the same people again updates them and never adds them twice. Check-in travels in
          the file. The gear check does not: it is done by looking at the kit.
        </p>
        <p>
          Edit corrects a person&apos;s name, club, HEMA Ratings id and the divisions they enter. A division they are already drawn into can only be
          left by withdrawing, on the division&apos;s page.
        </p>
        <p>A person who has fought, or is listed in a match, cannot be removed. Withdraw them from a division on the division&apos;s page instead.</p>
      </HowThisWorks>
    </DeskShell>
  );
}

function DivisionFilter({ data, value, onChange, id }: { data: DeskData; value: string; onChange: (value: string) => void; id: string }) {
  return (
    <>
      <label className="label" htmlFor={id}>
        Division
      </label>
      <select id={id} className="field" value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="all">Every division</option>
        {data.divisions.map((item) => (
          <option key={item.id} value={item.id}>
            {item.name}
          </option>
        ))}
      </select>
    </>
  );
}

// People, a page at a time.
function FighterList({ fighters, resetKey, row }: { fighters: Fighter[]; resetKey: string; row: (fighter: Fighter, key: string) => ReactNode }) {
  const page = usePaged(fighters, 25, resetKey);
  return (
    <div className="flex flex-col gap-2">
      <ul className="mt-2 flex flex-col divide-y divide-line">{page.shown.map((fighter) => row(fighter, `${resetKey}:${fighter.id}`))}</ul>
      <ShowMore {...page.more} />
    </div>
  );
}

function FighterRow({ fighter, data, act, busy, editing, onEdit }: DeskSection & { fighter: Fighter; editing: boolean; onEdit: () => void }) {
  return (
    <li className="scroll-mt-40 py-3 sm:scroll-mt-24" data-fighter={fighter.id}>
      <div className="grid items-start gap-x-4 gap-y-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_15rem]">
        <p className="min-w-0 font-semibold">
          <span className="break-words">{fighter.name}</span>
          {fighter.isDemo && (
            <Badge tone="neutral" className="ml-2 align-middle">
              Made up
            </Badge>
          )}
          <span className="block break-words text-sm font-normal text-soft">{fighter.club || "No club given"}</span>
        </p>
        <p className="min-w-0 text-sm">
          {fighter.divisions.length > 0 ? fighter.divisions.join(", ") : <span className="text-soft">Not entered in a division</span>}
          {fighter.tier ? ` (tier ${fighter.tier})` : ""}
          {fighter.withdrawn.length > 0 && <span className="block text-soft">Withdrawn from: {fighter.withdrawn.join(", ")}</span>}
          {extras(fighter) && <span className="block text-soft">{extras(fighter)}</span>}
        </p>
        <div className="flex flex-wrap items-center gap-2 sm:justify-end">
          <Button small aria-expanded={editing} onClick={onEdit}>
            Edit
          </Button>
          {fighter.inMatches ? (
            <span className="text-sm text-soft">Has matches, so stays on the list</span>
          ) : (
            <Button small variant="danger" disabled={busy} onClick={() => act({ action: "removeFighter", fighterId: fighter.id }, { confirm: `Remove ${fighter.name} from the list?` })}>
              Remove
            </Button>
          )}
        </div>
      </div>
      {editing && <EditFighter key={fighter.id} fighter={fighter} data={data} act={act} busy={busy} onDone={onEdit} />}
    </li>
  );
}

function AddFighter({ data, act, busy }: DeskSection) {
  const [name, setName] = useState("");
  const [club, setClub] = useState("");
  const [eventId, setEventId] = useState("");
  return (
    <Card title="Add one by hand">
      <form
        className="grid gap-4 sm:grid-cols-3"
        onSubmit={async (event) => {
          event.preventDefault();
          if (await act({ action: "addFighter", name, club, eventId: eventId || null })) {
            setName("");
            setClub("");
          }
        }}
      >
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
          <Button type="submit" variant="primary" disabled={busy}>
            Add the fighter
          </Button>
        </div>
      </form>
    </Card>
  );
}

// Corrects one person, under their row: name, club, HEMA Ratings id and the
// divisions they enter. A division they are drawn into stays ticked and
// cannot be unticked here.
function EditFighter({ fighter, data, act, busy, onDone }: DeskSection & { fighter: Fighter; onDone: () => void }) {
  const [name, setName] = useState(fighter.name);
  const [club, setClub] = useState(fighter.club);
  const [ratings, setRatings] = useState(fighter.hemaRatingsId ?? "");
  const entered = fighter.entries.filter((entry) => entry.status === "entered");
  const [chosen, setChosen] = useState<Set<string>>(() => new Set(entered.map((entry) => entry.divisionId)));
  const lockedIds = new Set(entered.filter((entry) => entry.locked).map((entry) => entry.divisionId));
  const withdrawnIds = new Set(fighter.entries.filter((entry) => entry.status === "withdrawn").map((entry) => entry.divisionId));
  const choices = data.divisions.filter((division) => !withdrawnIds.has(division.id));
  const id = (part: string) => `edit-${fighter.id}-${part}`;
  const toggle = (divisionId: string, on: boolean) =>
    setChosen((was) => {
      const next = new Set(was);
      if (on) next.add(divisionId);
      else next.delete(divisionId);
      return next;
    });
  return (
    <form
      className="mt-3 flex flex-col gap-4 rounded-xl border border-line bg-ink/40 p-4"
      aria-label={`Edit ${fighter.name}`}
      onSubmit={async (event) => {
        event.preventDefault();
        if (await act({ action: "updateFighter", fighterId: fighter.id, name, club, hemaRatingsId: ratings, divisionIds: [...chosen] })) onDone();
      }}
    >
      <div className="grid gap-4 sm:grid-cols-3">
        <div>
          <label className="label" htmlFor={id("name")}>
            Name
          </label>
          <input id={id("name")} className="field" value={name} onChange={(event) => setName(event.target.value)} maxLength={120} required />
        </div>
        <div>
          <label className="label" htmlFor={id("club")}>
            Club
          </label>
          <input id={id("club")} className="field" value={club} onChange={(event) => setClub(event.target.value)} maxLength={120} />
        </div>
        <div>
          <label className="label" htmlFor={id("ratings")}>
            HEMA Ratings id
          </label>
          <input id={id("ratings")} className="field" value={ratings} onChange={(event) => setRatings(event.target.value)} maxLength={40} inputMode="numeric" autoComplete="off" />
        </div>
      </div>
      {choices.length > 0 && (
        <fieldset>
          <legend className="label">Divisions entered</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {choices.map((division) => {
              const locked = lockedIds.has(division.id);
              return (
                <label key={division.id} className={`flex min-h-12 items-center gap-3 rounded-xl border border-line px-3 py-2 ${locked ? "" : "cursor-pointer"}`}>
                  <input type="checkbox" className="h-5 w-5 shrink-0" checked={chosen.has(division.id)} disabled={locked} onChange={(event) => toggle(division.id, event.target.checked)} />
                  <span className="min-w-0">
                    <span className="block break-words">{division.name}</span>
                    {locked && <span className="block text-sm text-soft">Drawn in already. To take them out, withdraw them on the division&apos;s page.</span>}
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>
      )}
      {fighter.withdrawn.length > 0 && <p className="text-sm text-soft">Withdrawn from: {fighter.withdrawn.join(", ")}. That is changed on the division&apos;s page.</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="primary" disabled={busy}>
          Save the changes
        </Button>
        <Button onClick={onDone}>Cancel</Button>
      </div>
    </form>
  );
}
