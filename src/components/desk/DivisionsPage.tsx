"use client";

// Divisions: each division with how far it has got, opening its own page
// where everything about it is set and run, and adding a division.
import { useState } from "react";
import { deskBadges } from "@/lib/desk-today";
import { gearAtRingLabel } from "@/lib/gear-at-ring";
import type { DeskData } from "@/lib/server/desk";
import { DEFAULT_FORMAT, FORMATS } from "@/lib/tournament/formats";
import { MenuItem, MoreMenu } from "../ui/menus";
import { Badge, Button, ButtonLink, Card, EmptyState, HowThisWorks, PageHeader, ProgressBar } from "../ui/parts";
import { DeskShell } from "./DeskShell";
import { divisionTone } from "./TodayPage";
import { DeskNotice, useDesk, type DeskSection } from "./use-desk";

export function DivisionsPage({ initial }: { initial: DeskData }) {
  const { data, message, setMessage, busy, act } = useDesk(initial);
  const [adding, setAdding] = useState(false);

  return (
    <DeskShell page="divisions" eventName={data.tournament.name} logo={data.tournament.logo} organiser={data.organiser} badges={deskBadges(data)}>
      <PageHeader
        title="Divisions"
        description="A division is one competition within the event, such as open longsword. Open one to set it up and run it."
        actions={
          <Button variant={adding ? "secondary" : "primary"} aria-expanded={adding} onClick={() => setAdding((now) => !now)}>
            {adding ? "Close" : "Add a division"}
          </Button>
        }
      />
      <DeskNotice message={message} onClose={() => setMessage(null)} busy={busy} />
      {adding && <AddDivision data={data} act={act} busy={busy} onDone={() => setAdding(false)} />}

      {data.divisions.length === 0 ? (
        <EmptyState title="No divisions yet" action={<Button onClick={() => setAdding(true)}>Add a division</Button>} />
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2" data-divisions>
          {data.divisions.map((division) => (
            <li key={division.id}>
              <Card className="h-full" data-division={division.id}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="break-words text-xl font-bold">{division.name}</h2>
                    <p className="text-base text-soft">{division.format}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {division.isDemo && <Badge tone="accent">Made up</Badge>}
                    <Badge tone={divisionTone(division.progress)}>{division.progress}</Badge>
                  </div>
                </div>
                <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
                  <Count label="Entered" value={division.checkIn.entered} />
                  <Count label="Checked in" value={division.checkIn.checkedIn} />
                  <Count label="Gear passed" value={division.checkIn.gearPassed} />
                </dl>
                {division.stageMatches > 0 && (
                  <div className="mt-3">
                    <p className="text-sm text-soft">
                      Matches finished: {division.stageFinished} of {division.stageMatches}
                    </p>
                    <ProgressBar done={division.stageFinished} total={division.stageMatches} label={`${division.name} matches finished`} />
                  </div>
                )}
                <p className="mt-3 text-sm text-soft" data-check-in-counts={division.id}>
                  {division.ruleSetName}. Gear at the ring: {gearAtRingLabel(division.gearAtRing).toLowerCase()}.
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <ButtonLink variant="primary" href={`/desk/division/${division.id}`} data-division-link={division.id}>
                    Open the division
                  </ButtonLink>
                  <ButtonLink small variant="quiet" href={`/desk/check-in?division=${division.id}`}>
                    Its check-in
                  </ButtonLink>
                  {division.matches === 0 && (
                    <MoreMenu label={`More for ${division.name}`} disabled={busy}>
                      {(close) => (
                        <MenuItem
                          danger
                          onSelect={() => {
                            close();
                            void act({ action: "removeDivision", eventId: division.id }, { confirm: `Remove the division ${division.name}?` });
                          }}
                        >
                          Remove the division
                        </MenuItem>
                      )}
                    </MoreMenu>
                  )}
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}

      <HowThisWorks>
        <p>
          Each division has a rule set, a format (pools, elimination, or both), and how much the scorekeeper enters for a hit. Those, the gear
          checklist and whether gear is checked again at the ring are set on the division&apos;s own page, where its pools are drawn and its bracket
          is run.
        </p>
        <p>A division with matches cannot be removed.</p>
      </HowThisWorks>
    </DeskShell>
  );
}

function Count({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl bg-raised p-2">
      <dt className="text-sm text-soft">{label}</dt>
      <dd className="digits text-2xl font-bold">{value}</dd>
    </div>
  );
}

function AddDivision({ data, act, busy, onDone }: DeskSection & { onDone: () => void }) {
  const [name, setName] = useState("");
  const [ruleSetId, setRuleSetId] = useState("");
  const [format, setFormat] = useState<string>(DEFAULT_FORMAT);
  const chosen = ruleSetId || data.ruleSets[0]?.id || "";
  return (
    <Card title="Add a division" description="The rest is set on its own page once it is made.">
      <form
        className="grid gap-4 sm:grid-cols-2 sm:items-start"
        onSubmit={async (event) => {
          event.preventDefault();
          if (await act({ action: "addDivision", name, ruleSetId: chosen, format })) {
            setName("");
            onDone();
          }
        }}
      >
        <div>
          <label className="label" htmlFor="divisionName">
            Name
          </label>
          <input id="divisionName" className="field" value={name} onChange={(event) => setName(event.target.value)} maxLength={80} required />
        </div>
        <div>
          <label className="label" htmlFor="divisionRules">
            Rule set
          </label>
          <select id="divisionRules" className="field" value={chosen} onChange={(event) => setRuleSetId(event.target.value)}>
            {data.ruleSets.map((rules) => (
              <option key={rules.id} value={rules.id}>
                {rules.name} (version {rules.version})
              </option>
            ))}
          </select>
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="divisionFormat">
            Format
          </label>
          <select id="divisionFormat" className="field" value={format} onChange={(event) => setFormat(event.target.value)}>
            {FORMATS.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
          <p className="hint">{FORMATS.find((item) => item.id === format)?.description}</p>
        </div>
        <div className="sm:col-span-2">
          <Button type="submit" variant="primary" disabled={busy || !name.trim()}>
            Add the division
          </Button>
        </div>
      </form>
    </Card>
  );
}
