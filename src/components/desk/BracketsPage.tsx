"use client";

// Pools and brackets: every division's pool tables and bracket on one page,
// one division at a time from the picker, for the organiser to look at
// during the event or show someone who asks. It only shows: the draw and
// the bracket are run on each division's own page.
//
// The tables and brackets are the same public picture the live page and
// the overview show, read from the live address every few seconds.
//
// On an event of several days the divisions are picked by day: those
// whose pools or bracket are fought on the day shown.
import { useEffect, useState } from "react";
import { deskBadges } from "@/lib/desk-today";
import type { PublicDivision, PublicState } from "@/lib/public-types";
import type { DeskData } from "@/lib/server/desk";
import { Tabs } from "../ui/menus";
import { Badge, ButtonLink, Card, EmptyState, PageHeader } from "../ui/parts";
import { PrintButton } from "../ui/PrintButton";
import { BracketParts } from "../division/Bracket";
import { Placings } from "../division/Placings";
import { PoolTable, poolProgress } from "../division/PoolTable";
import { DeskShell } from "./DeskShell";
import { DayPicker, deskDayTitle, useShownDay } from "./days";
import { divisionTone } from "./TodayPage";
import { DeskNotice, useDesk } from "./use-desk";

export function BracketsPage({ initial, shown: firstShown, division: firstDivision, day }: { initial: DeskData; shown: PublicDivision[]; division?: string; day?: string }) {
  const { data, message, setMessage, busy } = useDesk(initial);
  const [shown, setShown] = useState(firstShown);
  const multi = data.days.list.length > 1;
  const asked = data.divisions.find((item) => item.id === firstDivision);
  // Opened on a division: its own day (its bracket's day once the bracket is made).
  const [dayId, setDay] = useShownDay(data.days.list, data.days.currentId, day ?? (asked ? (asked.run.advanced ? asked.bracketDayId : asked.dayId) : undefined));
  const onDay = multi ? data.divisions.filter((item) => item.dayId === dayId || item.bracketDayId === dayId) : data.divisions;
  const pick = asked?.id ?? onDay.find((item) => firstShown.some((one) => one.id === item.id))?.id ?? onDay[0]?.id ?? "";
  const [picked, setChosen] = useState(pick);
  const chosen = onDay.some((item) => item.id === picked) ? picked : (onDay.find((item) => shown.some((one) => one.id === item.id))?.id ?? onDay[0]?.id ?? "");

  // The same picture the live page reads, kept fresh while matches are fought.
  useEffect(() => {
    const timer = setInterval(async () => {
      if (document.hidden) return;
      try {
        const response = await fetch("/api/live", { cache: "no-store" });
        if (!response.ok) return;
        const state = (await response.json()) as PublicState;
        if (Array.isArray(state.divisions)) setShown(state.divisions);
      } catch {
        // The next try may work. The page keeps what it has.
      }
    }, 5000);
    return () => clearInterval(timer);
  }, []);

  const choose = (id: string) => {
    setChosen(id);
    try {
      window.history.replaceState(null, "", `/desk/brackets?division=${id}${multi ? `&day=${dayId}` : ""}`);
    } catch {
      // The address not changing only matters for the back button.
    }
  };
  const division = data.divisions.find((item) => item.id === chosen) ?? null;
  const picture = shown.find((item) => item.id === chosen) ?? null;

  return (
    <DeskShell dayTitle={deskDayTitle(data)} page="brackets" eventName={data.tournament.name} logo={data.tournament.logo} organiser={data.organiser} badges={deskBadges(data)}>
      <PageHeader
        title="Pools and brackets"
        description="Each division's pool tables and bracket as they stand. They follow the results as they are confirmed."
        actions={
          <span className="flex flex-wrap gap-2 print:hidden">
            <PrintButton />
            <ButtonLink href="/live" target="_blank" rel="noreferrer">
              Live page for phones
            </ButtonLink>
          </span>
        }
      />
      <DeskNotice message={message} onClose={() => setMessage(null)} busy={busy} />
      {data.divisions.length === 0 ? (
        <EmptyState title="No divisions yet" action={<ButtonLink href="/desk/divisions">Add a division</ButtonLink>} />
      ) : (
        <>
          <div className="flex flex-col gap-3 print:hidden">
            <DayPicker days={data.days.list} value={dayId} currentId={data.days.currentId} onChange={setDay} />
            {onDay.length === 0 && <EmptyState title="No divisions on this day">Put a division on this day from Divisions.</EmptyState>}
            <Tabs
              label="Division"
              value={chosen}
              onChange={choose}
              items={onDay.map((item) => ({ id: item.id, label: item.name, badge: shown.some((one) => one.id === item.id) ? undefined : "not drawn" }))}
            />
          </div>
          {division && (
            <div className="print-sheet flex flex-col gap-5" data-brackets-division={division.id}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="break-words text-2xl font-bold">{division.name}</h2>
                  <p className="text-base text-soft">{picture?.format ?? division.format}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={divisionTone(division.progress)}>{division.progress}</Badge>
                  <ButtonLink small href={`/desk/division/${division.id}`} className="print:hidden">
                    Run this division
                  </ButtonLink>
                </div>
              </div>
              {picture ? <DivisionPicture division={picture} /> : <NotDrawn id={division.id} />}
            </div>
          )}
        </>
      )}
    </DeskShell>
  );
}

function NotDrawn({ id }: { id: string }) {
  return (
    <EmptyState title="Nothing drawn yet" action={<ButtonLink href={`/desk/division/${id}`}>Open the division to draw it</ButtonLink>}>
      The pools appear here once they are drawn, and the bracket once it is made.
    </EmptyState>
  );
}

// One division's bracket, placings and pool tables.
export function DivisionPicture({ division }: { division: PublicDivision }) {
  const withdrawn = new Set((division.withdrawn ?? []).map((fighter) => fighter.id));
  return (
    <>
      {division.placings && (
        <Card title="Placings">
          <div className="text-base">
            <Placings placings={division.placings} final={division.final} />
          </div>
        </Card>
      )}
      {division.bracket && (
        <Card title={division.bracket.kind === "double" ? "Bracket: winners, losers and grand final" : "Bracket"} data-brackets-bracket>
          <div className="hidden text-sm md:block print:block">
            <BracketParts bracket={division.bracket} diagram />
          </div>
          <div className="text-base md:hidden print:hidden">
            <BracketParts bracket={division.bracket} diagram={false} />
          </div>
        </Card>
      )}
      {division.pools.length > 0 && (
        <Card title={division.pools.length === 1 ? "Pool" : "Pools"} data-brackets-pools>
          <div className="grid gap-4 lg:grid-cols-2">
            {division.pools.map((pool) => (
              <div key={pool.number} className="rule-section min-w-0 rounded-xl border border-line px-2 py-3 sm:p-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-xl font-bold">{pool.name}</h3>
                  <p className="text-sm text-soft">
                    Ring {pool.ringNumber}. {poolProgress(pool)}
                  </p>
                </div>
                <div className="mt-2">
                  <PoolTable rows={pool.rows} columns={division.columns} withdrawn={withdrawn} caption={`${division.name}, ${pool.name}`} />
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}
    </>
  );
}
