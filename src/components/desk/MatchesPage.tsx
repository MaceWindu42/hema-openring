"use client";

// Matches: one ring at a time, picked from tabs, or every ring as a short
// table. Each match has one "More" menu for moving it, putting it on now,
// removing it or reopening it. Adding a match by hand is here too.
import { useState } from "react";
import { deskBadges } from "@/lib/desk-today";
import { ringWaitLine } from "@/lib/desk-lists";
import { clockTime } from "@/lib/queue";
import type { DeskData } from "@/lib/server/desk";
import { MATCH_STATE_TONE, MATCH_STATE_WORDS } from "@/lib/match-state-tone";
import { MenuItem, MoreMenu, Tabs } from "../ui/menus";
import { PAGE_ROWS, ShowMore, usePaged } from "../ui/paging";
import { Badge, Button, Card, EmptyState, HowThisWorks, PageHeader, type Tone } from "../ui/parts";
import { DeskShell } from "./DeskShell";
import { DayPicker, useShownDay } from "./days";
import { deskDayTitle } from "./days";
import { DeskNotice, useDesk, type DeskSection } from "./use-desk";

type Match = DeskData["rings"][number]["matches"][number];

export function MatchesPage({ initial, ring: wanted, day }: { initial: DeskData; ring?: string; day?: string }) {
  const { data: all, message, setMessage, busy, act } = useDesk(initial);
  const [dayId, setDay] = useShownDay(all.days.list, all.days.currentId, day);
  const multi = all.days.list.length > 1;
  const shownDay = all.days.list.find((item) => item.id === dayId);
  const running = dayId === all.days.currentId;
  // On an event of several days, the matches of the day shown, on the
  // rings in use that day (and any other ring that has some of them).
  const data: DeskData = multi
    ? {
        ...all,
        rings: all.rings
          .map((item) => {
            const matches = item.matches.filter((match) => match.dayId === dayId || (running && match.status === "on now"));
            const waiting = matches.filter((match) => match.status === "waiting" || match.status === "next").length;
            return { ...item, matches, status: running ? item.status : { ...item.status, onNow: null, next: null, waiting } };
          })
          .filter((item) => (shownDay?.rings ?? []).includes(item.number) || item.matches.length > 0),
      }
    : all;
  const first = Number(wanted);
  const [view, setView] = useState<string>(Number.isInteger(first) && first >= 1 && first <= initial.tournament.ringCount ? String(first) : wanted === "all" || initial.tournament.ringCount > 1 ? "all" : "1");
  const [adding, setAdding] = useState(false);
  const choose = (id: string) => {
    setView(id);
    try {
      window.history.replaceState(null, "", id === "all" ? "/desk/matches" : `/desk/matches?ring=${id}`);
    } catch {
      // The address not changing only matters for the back button.
    }
  };
  const ring = data.rings.find((item) => String(item.number) === view) ?? (data.rings.length === 1 ? data.rings[0] : null);
  const totalWaiting = data.rings.reduce((sum, item) => sum + item.status.waiting, 0);

  return (
    <DeskShell dayTitle={deskDayTitle(data)} page="matches" eventName={data.tournament.name} logo={data.tournament.logo} organiser={data.organiser} badges={deskBadges(data)}>
      <PageHeader
        title="Matches"
        description="Each ring fights its matches in the order listed. Pool and bracket matches arrive here from each division's page."
        actions={
          <Button variant={adding ? "secondary" : "primary"} aria-expanded={adding} onClick={() => setAdding((now) => !now)}>
            {adding ? "Close" : "Add a match"}
          </Button>
        }
      />
      <DeskNotice message={message} onClose={() => setMessage(null)} busy={busy} />
      <DayPicker days={all.days.list} value={dayId} currentId={all.days.currentId} onChange={setDay} />
      {multi && !running && (
        <p className="notice border-line text-soft" role="status" data-other-day>
          These are {shownDay?.name ?? "this day"}&apos;s matches. The rings do not offer them until {shownDay?.name ?? "it"} is the running day: change that at the top of Today.
          A match already on carries on whatever the day.
        </p>
      )}
      {data.liveClashes.map((clash) => (
        <p key={clash} className="notice notice-warn" role="alert">
          {clash}
        </p>
      ))}

      {adding && <AddMatch data={data} act={act} busy={busy} ringNumber={ring?.number ?? 1} onDone={() => setAdding(false)} />}

      <Tabs
        label="Which ring"
        value={view}
        onChange={choose}
        items={[
          ...(data.rings.length > 1 ? [{ id: "all", label: "All rings", badge: totalWaiting }] : []),
          ...data.rings.map((item) => ({ id: String(item.number), label: `Ring ${item.number}`, badge: item.status.waiting })),
        ]}
      />

      {ring ? (
        <RingMatches ring={ring} data={data} act={act} busy={busy} running={running} />
      ) : (
        <Card title="All rings" description="What each ring is doing. Tap a ring for its list." data-all-rings>
          <ul className="flex flex-col divide-y divide-line">
            {data.rings.map((item) => {
              const finished = item.matches.filter((match) => match.status === "finished").length;
              return (
                <li key={item.number}>
                  <button type="button" className="flex min-h-12 w-full flex-wrap items-center gap-x-4 gap-y-1 py-3 text-left hover:bg-raised/40" onClick={() => choose(String(item.number))}>
                    <span className="w-20 text-lg font-bold">Ring {item.number}</span>
                    <span className="min-w-0 flex-1 basis-56 break-words">
                      {item.status.onNow && item.status.state && (
                        <Badge className="mr-2" tone={MATCH_STATE_TONE[item.status.state]} icon={item.status.state === "medicalHold" ? "medical" : undefined}>
                          {MATCH_STATE_WORDS[item.status.state]}
                        </Badge>
                      )}
                      {item.status.onNow ? (
                        <>
                          <span className="font-semibold text-soft">On now: </span>
                          {item.status.onNow}
                        </>
                      ) : item.status.next ? (
                        <>
                          <span className="text-soft">Next: </span>
                          {item.status.next}
                        </>
                      ) : item.status.waiting > 0 ? (
                        running ? <span className="text-warn">{ringWaitLine(item.matches, clockTime)}</span> : <span className="text-soft">Waits until {shownDay?.name ?? "its day"} is running</span>
                      ) : (
                        <span className="text-soft">Nothing waiting</span>
                      )}
                    </span>
                    <span className="digits text-soft">
                      {item.status.waiting} waiting, {finished} finished
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      <HowThisWorks>
        <p>
          A new match goes to the end of its ring&apos;s list. A waiting match can go up or down the list, or to another ring, from its More
          menu. A match that is on now stays where it is, and so does one with a final call out.
        </p>
        <p>
          If a match needs a fighter who is in a match on another ring, is resting after a fight, or was sent to the gear table, the ring passes
          over it for now and it keeps its place. Put on now makes a match the next one on its ring, rested or not.
        </p>
      </HowThisWorks>
    </DeskShell>
  );
}

const STATUS: Record<Match["status"], { tone: Tone; text: string }> = {
  "on now": { tone: "info", text: "On now" },
  next: { tone: "good", text: "Next" },
  waiting: { tone: "neutral", text: "Waiting" },
  finished: { tone: "neutral", text: "Finished" },
};

function RingMatches({ ring, data, act, busy, running = true }: DeskSection & { ring: DeskData["rings"][number]; running?: boolean }) {
  const [showFinished, setShowFinished] = useState(false);
  const open = ring.matches.filter((match) => match.status !== "finished");
  const finished = ring.matches.filter((match) => match.status === "finished");
  // The match on now and the next one always show. The rest of the list is
  // a page at a time, so a ring with hundreds of pool matches stays short.
  const head = open.filter((match) => match.status === "on now" || match.status === "next");
  const rest = open.filter((match) => match.status !== "on now" && match.status !== "next");
  const waitingPage = usePaged(rest, 15, String(ring.number));
  const finishedPage = usePaged([...finished].reverse(), PAGE_ROWS, String(ring.number));
  const placeOf = new Map(open.map((match, index) => [match.id, index + 1]));
  return (
    <Card
      title={`Ring ${ring.number}`}
      description={`${ring.status.waiting} waiting, ${finished.length} finished.`}
      data-ring-matches={ring.number}
    >
      {open.length === 0 ? (
        <EmptyState title="Nothing waiting on this ring">Add a match above, or put a division&apos;s pools or bracket on this ring from its page.</EmptyState>
      ) : (
        <div className="flex flex-col gap-4">
          {head.length > 0 && (
            <ol className="flex flex-col gap-2" aria-label="On now and next">
              {head.map((match) => (
                <MatchRow key={match.id} match={match} place={placeOf.get(match.id) ?? null} ringNumber={ring.number} data={data} act={act} busy={busy} running={running} />
              ))}
            </ol>
          )}
          {rest.length > 0 && (
            <section aria-label="Waiting" className="flex flex-col gap-2">
              <h3 className="text-lg font-bold">
                Waiting <span className="digits text-base font-normal text-soft">({rest.length})</span>
              </h3>
              <ol className="flex flex-col gap-2">
                {waitingPage.shown.map((match) => (
                  <MatchRow key={match.id} match={match} place={placeOf.get(match.id) ?? null} ringNumber={ring.number} data={data} act={act} busy={busy} running={running} />
                ))}
              </ol>
              <ShowMore {...waitingPage.more} />
            </section>
          )}
        </div>
      )}
      {finished.length > 0 && (
        <div className="mt-4 flex flex-col gap-2">
          <Button small variant="quiet" className="self-start" aria-expanded={showFinished} onClick={() => setShowFinished((now) => !now)}>
            {showFinished ? "Hide finished matches" : `Show finished matches (${finished.length})`}
          </Button>
          {showFinished && (
            <>
              <p className="text-sm text-soft">Newest first.</p>
              <ol className="flex flex-col gap-2">
                {finishedPage.shown.map((match) => (
                  <MatchRow key={match.id} match={match} place={null} ringNumber={ring.number} data={data} act={act} busy={busy} />
                ))}
              </ol>
              <ShowMore {...finishedPage.more} />
            </>
          )}
        </div>
      )}
    </Card>
  );
}

function MatchRow({ match, place, ringNumber, data, act, busy, running = true }: DeskSection & { match: Match; place: number | null; ringNumber: number; running?: boolean }) {
  const [moving, setMoving] = useState(false);
  // A match of a day that is not running waits for its day.
  const status = !running && match.status !== "finished" && match.status !== "on now" ? { tone: "neutral" as const, text: "Its day" } : STATUS[match.status];
  const what = `${match.red} against ${match.blue}`;
  const hasMenu = match.canMove || match.canRemove || match.canReopen;
  // The corners are named only where a division has its own names for them.
  const event = data.looks.event;
  const ownCorners = match.corners.red !== event.red.name || match.corners.blue !== event.blue.name;
  const state = match.status === "on now" ? match.state : null;
  return (
    <li className="flex flex-col gap-1 rounded-xl border border-line p-3" data-match={match.id}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {place !== null && <span className="digits w-7 text-soft">{place}.</span>}
        <p className="min-w-0 flex-1 basis-52">
          <span className="font-semibold">{match.red}</span> <span className="text-soft">against</span> <span className="font-semibold">{match.blue}</span>
          {match.rehearsal && (
            <Badge tone="info" className="ml-2">
              Rehearsal, not public
            </Badge>
          )}
          <span className="block text-sm text-soft">
            {match.division}
            {match.stage ? `, ${match.stage}` : ""}.{ownCorners ? ` ${match.corners.red} and ${match.corners.blue}.` : ""}
          </span>
        </p>
        {match.score && (
          <span className="digits font-semibold">
            {match.score.red} to {match.score.blue}
          </span>
        )}
        {state && (
          <Badge tone={MATCH_STATE_TONE[state]} icon={state === "medicalHold" ? "medical" : undefined}>
            {MATCH_STATE_WORDS[state]}
          </Badge>
        )}
        <Badge tone={status.tone}>{status.text}</Badge>
        {hasMenu && (
          <MoreMenu label={`More for ${what}`} disabled={busy}>
            {(close) =>
              moving ? (
                <>
                  <p className="px-3 pt-1 text-sm font-semibold text-soft">Move to the end of ring</p>
                  <div className="grid grid-cols-4 gap-1">
                    {data.rings
                      .filter((other) => other.number !== ringNumber)
                      .map((other) => (
                        <button
                          key={other.number}
                          type="button"
                          role="menuitem"
                          className="btn btn-small px-2"
                          onClick={() => {
                            close();
                            setMoving(false);
                            void act({ action: "moveMatch", matchId: match.id, ringNumber: other.number });
                          }}
                        >
                          {other.number}
                        </button>
                      ))}
                  </div>
                  <MenuItem onSelect={() => setMoving(false)}>Back</MenuItem>
                </>
              ) : (
                <>
                  {match.canMove && (
                    <>
                      <MenuItem
                        disabled={!match.canPutOnNow || !running}
                        onSelect={() => {
                          close();
                          void act({ action: "putMatchOnNow", matchId: match.id });
                        }}
                      >
                        Put on now
                      </MenuItem>
                      <MenuItem
                        disabled={!match.canMoveUp}
                        onSelect={() => {
                          close();
                          void act({ action: "shiftMatch", matchId: match.id, direction: "up" });
                        }}
                      >
                        Move up
                      </MenuItem>
                      <MenuItem
                        disabled={!match.canMoveDown}
                        onSelect={() => {
                          close();
                          void act({ action: "shiftMatch", matchId: match.id, direction: "down" });
                        }}
                      >
                        Move down
                      </MenuItem>
                      {data.rings.length > 1 && <MenuItem onSelect={() => setMoving(true)}>Move to ring</MenuItem>}
                    </>
                  )}
                  {match.canRemove && (
                    <MenuItem
                      danger
                      onSelect={() => {
                        close();
                        void act({ action: "removeMatch", matchId: match.id }, { confirm: `Remove ${what} from the list?` });
                      }}
                    >
                      Remove
                    </MenuItem>
                  )}
                  {match.canReopen && (
                    <MenuItem
                      onSelect={() => {
                        close();
                        void act(
                          { action: "reopenMatch", matchId: match.id },
                          {
                            confirm:
                              "Reopen this match? Its result is set aside and it goes back on the ring's scorekeeper screen as the match on now, so it can be carried on and confirmed again. The earlier result stays in the match record.",
                          },
                        );
                      }}
                    >
                      Reopen
                    </MenuItem>
                  )}
                </>
              )
            }
          </MoreMenu>
        )}
      </div>
      {match.ending && (
        <p className="text-sm text-soft">
          {match.ending}.{match.note ? ` Private note: ${match.note}` : ""}
        </p>
      )}
      {match.call && <p className="text-sm font-semibold text-accent">{match.call}. The call is showing on the overview and the live page.</p>}
      {match.waitingFor && (
        <p className="text-sm text-warn">
          {match.restingUntil !== null ? `${match.waitingFor}, until ${clockTime(match.restingUntil)}` : match.waitingFor}. This match keeps its place.
        </p>
      )}
    </li>
  );
}

function AddMatch({ data, act, busy, ringNumber: startRing, onDone }: DeskSection & { ringNumber: number; onDone: () => void }) {
  const [ringNumber, setRingNumber] = useState(startRing);
  const [eventId, setEventId] = useState("");
  const [redFighterId, setRed] = useState("");
  const [blueFighterId, setBlue] = useState("");
  const division = eventId || data.divisions[0]?.id || "";
  const corners = data.looks.divisions.find((item) => item.id === division)?.look ?? data.looks.event;

  if (data.fighters.length < 2) {
    return (
      <Card title="Add a match">
        <EmptyState title="Add at least two fighters first" action={<a className="btn" href="/desk/fighters">Fighters</a>} />
      </Card>
    );
  }
  return (
    <Card title="Add a match" description="It goes to the end of the ring's list. It counts towards no pool and no bracket.">
      <form
        className="grid gap-4 sm:grid-cols-2"
        onSubmit={async (event) => {
          event.preventDefault();
          const done = await act({ action: "addMatch", ringNumber: Math.min(ringNumber, data.tournament.ringCount), eventId: division, redFighterId, blueFighterId });
          if (done) {
            setRed("");
            setBlue("");
            onDone();
          }
        }}
      >
        <div>
          <label className="label" htmlFor="matchRing">
            Ring
          </label>
          <select id="matchRing" className="field" value={ringNumber} onChange={(event) => setRingNumber(Number(event.target.value))}>
            {data.rings.map((ring) => (
              <option key={ring.number} value={ring.number}>
                Ring {ring.number}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="matchDivision">
            Division
          </label>
          <select id="matchDivision" className="field" value={division} onChange={(event) => setEventId(event.target.value)}>
            {data.divisions.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="matchRed">
            {corners.red.name} fighter
          </label>
          <FighterSelect id="matchRed" fighters={data.fighters} value={redFighterId} onChange={setRed} />
        </div>
        <div>
          <label className="label" htmlFor="matchBlue">
            {corners.blue.name} fighter
          </label>
          <FighterSelect id="matchBlue" fighters={data.fighters} value={blueFighterId} onChange={setBlue} />
        </div>
        <div className="sm:col-span-2">
          <Button type="submit" variant="primary" disabled={busy}>
            Add the match
          </Button>
        </div>
      </form>
    </Card>
  );
}

function FighterSelect({ id, fighters, value, onChange }: { id: string; fighters: DeskData["fighters"]; value: string; onChange: (value: string) => void }) {
  return (
    <select id={id} className="field" value={value} onChange={(event) => onChange(event.target.value)} required>
      <option value="">Choose a fighter</option>
      {fighters.map((fighter) => (
        <option key={fighter.id} value={fighter.id}>
          {fighter.name}
          {fighter.club ? ` (${fighter.club})` : ""}
        </option>
      ))}
    </select>
  );
}
