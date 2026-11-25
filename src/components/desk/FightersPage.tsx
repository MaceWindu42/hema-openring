"use client";

// Fighters: everyone on the list, found by name or club and filtered by
// division, with adding one by hand and the spreadsheet import each behind
// a button of their own.
import { useMemo, useState } from "react";
import { deskBadges } from "@/lib/desk-today";
import { foldText } from "@/lib/check-in-filter";
import type { DeskData } from "@/lib/server/desk";
import { Badge, Button, ButtonLink, Card, EmptyState, HowThisWorks, PageHeader } from "../ui/parts";
import { DeskShell } from "./DeskShell";
import { deskDayTitle } from "./days";
import { ImportPeople } from "./People";
import { DeskNotice, useDesk, type DeskSection } from "./use-desk";

const people = (count: number) => (count === 1 ? "1 person" : `${count} people`);

// The HEMA Ratings id, consent and photo request, in one line, or "".
const extras = (fighter: DeskData["fighters"][number]) =>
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

  return (
    <DeskShell dayTitle={deskDayTitle(data)} page="fighters" eventName={data.tournament.name} logo={data.tournament.logo} organiser={data.organiser} badges={deskBadges(data)}>
      <PageHeader
        title="Fighters"
        description="Everyone taking part. A person is listed once, however many divisions they enter."
        actions={
          <>
            <Button variant={open === "add" ? "primary" : "secondary"} aria-expanded={open === "add"} onClick={() => setOpen(open === "add" ? null : "add")}>
              Add one
            </Button>
            <Button variant={open === "import" ? "primary" : "secondary"} aria-expanded={open === "import"} onClick={() => setOpen(open === "import" ? null : "import")}>
              Import from a spreadsheet
            </Button>
          </>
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

      <Card title={`On the list: ${people(data.fighters.length)}`} description="Find a person by name or club, or show one division." data-fighters>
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
          <div>
            <label className="label" htmlFor="fighterDivisionFilter">
              Division
            </label>
            <select id="fighterDivisionFilter" className="field" value={division} onChange={(event) => setDivision(event.target.value)}>
              <option value="all">Every division</option>
              {data.divisions.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </div>
        </div>
        <p className="mt-3 text-base text-soft" aria-live="polite">
          Showing {people(shown.length)}
        </p>
        {data.fighters.length === 0 ? (
          <EmptyState
            title="Nobody on the list yet"
            action={
              <>
                <Button onClick={() => setOpen("add")}>Add one</Button>
                <Button variant="primary" onClick={() => setOpen("import")}>
                  Import from a spreadsheet
                </Button>
              </>
            }
          >
            Add people one by one, or many at once from a spreadsheet.
          </EmptyState>
        ) : (
          <ul className="mt-2 flex flex-col divide-y divide-line">
            {shown.map((fighter) => (
              <li key={fighter.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3" data-fighter={fighter.id}>
                <p className="min-w-0 flex-1 basis-48 font-semibold">
                  {fighter.name}
                  {fighter.isDemo && (
                    <Badge tone="accent" className="ml-2 align-middle">
                      Made up
                    </Badge>
                  )}
                  <span className="block text-sm font-normal text-soft">{fighter.club || "No club given"}</span>
                </p>
                <p className="min-w-0 flex-1 basis-48 text-sm">
                  {fighter.divisions.length > 0 ? fighter.divisions.join(", ") : <span className="text-soft">Not entered in a division</span>}
                  {fighter.tier ? ` (tier ${fighter.tier})` : ""}
                  {fighter.withdrawn.length > 0 && <span className="block text-soft">Withdrawn from: {fighter.withdrawn.join(", ")}</span>}
                  {extras(fighter) && <span className="block text-soft">{extras(fighter)}</span>}
                </p>
                {fighter.inMatches ? (
                  <span className="text-sm text-soft">In a match</span>
                ) : (
                  <Button small variant="quiet" disabled={busy} onClick={() => act({ action: "removeFighter", fighterId: fighter.id }, { confirm: `Remove ${fighter.name} from the list?` })}>
                    Remove
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
        {data.fighters.length > 0 && shown.length === 0 && <EmptyState title="Nobody matches">Try fewer letters, or every division.</EmptyState>}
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
        <p>A person who has fought, or is listed in a match, cannot be removed. Withdraw them from a division on the division&apos;s page instead.</p>
      </HowThisWorks>
    </DeskShell>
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
          <Button type="submit" variant="primary" disabled={busy || !name.trim()}>
            Add the fighter
          </Button>
        </div>
      </form>
    </Card>
  );
}
