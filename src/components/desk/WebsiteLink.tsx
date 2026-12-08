"use client";

// The website link on the organiser's desk: settings, how it stands, Send
// now, and fetching entrants from the club website with a preview before
// anything is saved. The link is optional: with it off, nothing here
// changes anything else on the desk.
//
// The access code is typed in and saved, and never shown again: the server
// only says whether one is saved.
//
// From version 1.1 of the link the website may also give the club's class
// times (who teaches or helps at a class around the event), listed here,
// and take each division's schedule. A website on version 1.0 does neither:
// that is said once, quietly, never as a problem.
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, api } from "@/lib/client/api";
import { CLASS_CHANGEOVER_MS, roleLead } from "@/lib/commitments";
import { clockTime } from "@/lib/queue";
import { StillWorking } from "@/lib/client/still-working";
import type { EntrantsPreview } from "@/lib/server/website-link/entrants";
import type { LinkStatus } from "@/lib/server/website-link/settings";
import { SEND_SECONDS } from "@/lib/website-link/contract";
import type { PlannedLinkPerson } from "@/lib/website-link/entrants";
import { whenText } from "@/lib/updates-view";
import { Disclosure } from "../ui/parts";

type Message = { tone: "good" | "warn"; text: string };
interface Answer {
  message: string | null;
  tone: "good" | "warn";
  preview: EntrantsPreview | null;
  status: LinkStatus;
}

const ADDRESS = "/api/desk/website-link";

// "today at 2:05 pm" (or 14:05), in the event's zone and on its clock,
// like every other time on the desk.
function when(at: number | null): string {
  if (at === null) return "never";
  return whenText(new Date(at).toISOString());
}

const people = (count: number) => (count === 1 ? "1 person" : `${count} people`);

export function WebsiteLink({ onSaved }: { onSaved?: () => void }) {
  const [status, setStatus] = useState<LinkStatus | null>(null);
  const [message, setMessage] = useState<Message | null>(null);
  const [working, setWorking] = useState(false);
  const workingRef = useRef(false);

  const [address, setAddress] = useState("");
  const [code, setCode] = useState("");
  const [seconds, setSeconds] = useState(String(SEND_SECONDS.standard));
  const [loaded, setLoaded] = useState(false);

  const [preview, setPreview] = useState<EntrantsPreview | null>(null);
  const [divisions, setDivisions] = useState<Record<string, string>>({});
  const [include, setInclude] = useState<string[]>([]);

  const filled = useRef(false);
  const take = useCallback((fresh: LinkStatus) => {
    setStatus(fresh);
    // The form starts from what is saved, once. After that it is the
    // organiser's to type in.
    if (!filled.current) {
      filled.current = true;
      setAddress(fresh.baseUrl);
      setSeconds(String(fresh.sendSeconds));
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    let stop = false;
    const load = async () => {
      if (workingRef.current || document.hidden) return;
      try {
        const answer = await api<{ status: LinkStatus }>(ADDRESS, { timeoutMs: 5000 });
        if (!stop && !workingRef.current) take(answer.status);
      } catch {
        // The desk itself shows when the server cannot be reached.
      }
    };
    void load();
    const timer = setInterval(load, 5000);
    return () => {
      stop = true;
      clearInterval(timer);
    };
  }, [take]);

  const act = async (body: Record<string, unknown>): Promise<Answer | null> => {
    workingRef.current = true;
    setWorking(true);
    try {
      const answer = await api<Answer>(ADDRESS, { body, heavy: true });
      take(answer.status);
      setMessage(answer.message ? { tone: answer.tone, text: answer.message } : null);
      return answer;
    } catch (problem) {
      setMessage({ tone: "warn", text: problem instanceof ApiError ? problem.message : "That did not work. Try again." });
      return null;
    } finally {
      workingRef.current = false;
      setWorking(false);
    }
  };

  const saveSettings = async (event: React.FormEvent) => {
    event.preventDefault();
    const answer = await act({ action: "saveSettings", baseUrl: address, accessCode: code, sendSeconds: Number(seconds) });
    if (answer) setCode("");
  };

  const fetchEntrants = async (again: boolean, nextDivisions = divisions, nextInclude = include) => {
    const answer = await act({ action: "previewEntrants", again, choices: { divisions: nextDivisions, include: nextInclude } });
    if (answer?.preview) {
      setPreview(answer.preview);
      setDivisions(Object.fromEntries(answer.preview.plan.divisions.map((item) => [item.websiteId, item.choice])));
      setInclude(answer.preview.plan.awaiting.filter((item) => item.included).map((item) => item.key));
    }
  };

  const saveEntrants = async () => {
    if (!preview) return;
    const answer = await act({ action: "saveEntrants", fingerprint: preview.fingerprint, choices: { divisions, include } });
    if (answer) {
      setPreview(null);
      onSaved?.();
    }
  };

  if (!status) {
    return (
      <section className="card" aria-busy="true">
        <h2 className="text-2xl font-bold">Website link</h2>
        <p className="mt-2 text-base text-soft">Loading.</p>
      </section>
    );
  }

  const ready = status.baseUrl !== "" && status.hasCode;
  const plan = preview?.plan ?? null;

  return (
    <section className="card" aria-labelledby="websiteLinkHeading">
      <h2 id="websiteLinkHeading" className="text-2xl font-bold">
        Website link
      </h2>
      <p className="mt-2 text-base text-soft">
        Optional. A club website that has the scoring link can send its entrants here, and be sent live scores and results. Everything
        in the hall works the same with the link off or the internet down.
      </p>

      <div className={`notice mt-4 ${status.tone === "warn" ? "notice-warn" : status.tone === "good" ? "notice-good" : "border-line"}`} role="status">
        <p className="font-semibold">{status.headline}</p>
        {ready && (
          <ul className="mt-2 flex flex-col gap-1 text-sm">
            {status.websiteName && <li>Website&apos;s tournament: {status.websiteName}</li>}
            <li>Last successful send: {when(status.lastSendAt)}</li>
            {status.enabled && <li>Changes waiting: {status.waiting}</li>}
            {status.enabled && status.checkInsWaiting > 0 && <li>Check-ins waiting: {status.checkInsWaiting}</li>}
            {status.lastError && (
              <li>
                Last problem ({when(status.lastErrorAt)}): {status.lastError}
              </li>
            )}
            {status.retryAt && <li>Trying again {when(status.retryAt)}.</li>}
            <li>
              Linked divisions:{" "}
              {status.linkedDivisions.length > 0 ? status.linkedDivisions.map((item) => item.name).join(", ") : "none yet"}
            </li>
            <li data-class-times={status.classTimes.state}>{classTimesLine(status.classTimes)}</li>
            {status.scheduleRefused && (
              <li data-schedule-refused>
                Schedule: this website does not take it (it has version 1.0 of the link), so it is not sent. Save the link settings again
                once the website is updated.
              </li>
            )}
          </ul>
        )}
        {status.refused.length > 0 && (
          <div className="mt-2 text-sm">
            <p className="font-semibold">The website refused these. They are sent again when they change.</p>
            <ul className="mt-1 list-disc pl-5">
              {status.refused.map((item) => (
                <li key={`${item.what}-${item.why}`} className="break-words">
                  {item.what}: {item.why}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {ready && status.classTimes.list.length > 0 && (
        <div className="mt-3">
          <Disclosure title={`Class times of people here (${status.classTimes.list.length})`} icon="schedule" bodyClassName="flex flex-col gap-2 px-4 pb-4 text-base" data-class-list>
            <p className="text-soft">
              From the club website. When a division&apos;s pool matches go on the rings, these people&apos;s matches are kept clear of their
              classes, with {Math.round(CLASS_CHANGEOVER_MS / 60_000)} minutes either side to change and get there. On the day, the Day planner warns when a late ring pushes a
              match into a class.
            </p>
            <ul className="flex flex-col gap-1">
              {status.classTimes.list.map((item) => (
                <li key={`${item.personId}-${item.sessionId}-${item.role}`} className="break-words rounded-lg border border-line px-3 py-2">
                  <span className="font-semibold">{item.name}</span>
                  <span className="block text-sm text-soft">
                    {roleLead(item.role)} {item.title}, {when(item.start)} to {clockTime(item.end)}
                    {item.location ? `, ${item.location}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          </Disclosure>
        </div>
      )}

      {status.entrantsChanged && (
        <p className="notice notice-warn mt-3" role="status">
          The website&apos;s entrant list has changed since it was last saved here. Press Fetch entrants to see what changed.
        </p>
      )}

      <StillWorking busy={working} className="notice mt-3" />

      {message && (
        <div className={`notice mt-3 flex items-start justify-between gap-3 ${message.tone === "good" ? "notice-good" : "notice-warn"}`} role={message.tone === "warn" ? "alert" : "status"}>
          <p className="min-w-0 break-words">{message.text}</p>
          <button type="button" className="btn btn-small shrink-0" onClick={() => setMessage(null)}>
            OK
          </button>
        </div>
      )}

      {!ready && <p className="mt-4 text-base text-soft">Fill in the website address and the access code below and save them. Then you can test the link.</p>}
      <div className="mt-4 flex flex-wrap gap-3">
        {ready && (
          <>
            <button type="button" className="btn btn-primary" disabled={working} onClick={() => act({ action: "test" })}>
              Test the link
            </button>
            {status.enabled && (
              <button type="button" className="btn" disabled={working} onClick={() => act({ action: "sendNow" })}>
                Send now
              </button>
            )}
            <button type="button" className="btn" disabled={working} onClick={() => fetchEntrants(true)}>
              Fetch entrants
            </button>
          </>
        )}
        {ready && (
          <button
            type="button"
            className={status.enabled ? "btn btn-danger" : "btn"}
            disabled={working}
            onClick={() => act({ action: "saveSettings", enabled: !status.enabled })}
          >
            {status.enabled ? "Turn the link off" : "Turn the link on"}
          </button>
        )}
      </div>

      {plan && preview && (
        <div className="mt-4 rounded-xl border-2 border-accent p-4" aria-live="polite">
          <h3 className="text-xl font-bold">Check before saving</h3>
          <p className="mt-1 text-base text-soft">
            From {plan.tournamentName}, read {when(preview.readAt)}. Nothing has been saved yet.
          </p>

          <h4 className="mt-4 text-lg font-semibold">Divisions</h4>
          <p className="hint">Choose where each of the website&apos;s divisions goes here. Only linked divisions have their results sent.</p>
          <ul className="mt-2 flex flex-col gap-3">
            {plan.divisions.map((item) => (
              <li key={item.websiteId} className="rounded-xl border border-line p-3">
                <label className="label break-words" htmlFor={`linkDivision-${item.websiteId}`}>
                  {item.name} <span className="font-normal text-soft">({people(item.entrants)} on the website)</span>
                </label>
                <select
                  id={`linkDivision-${item.websiteId}`}
                  className="field"
                  value={divisions[item.websiteId] ?? item.choice}
                  disabled={working}
                  onChange={(event) => {
                    const next = { ...divisions, [item.websiteId]: event.target.value };
                    setDivisions(next);
                    void fetchEntrants(false, next, include);
                  }}
                >
                  <option value="new">Make a new division: {item.newName}</option>
                  <option value="skip">Leave it out</option>
                  {plan.events.map((event) => (
                    <option key={event.id} value={event.id}>
                      Put it in {event.name}
                      {event.id === item.suggestion ? " (same name)" : ""}
                    </option>
                  ))}
                </select>
              </li>
            ))}
          </ul>

          <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Count label="Will be added" value={plan.summary.add} />
            <Count label="Will be changed" value={plan.summary.change} />
            <Count label="New entries" value={plan.summary.newEntries} />
            <Count label="Withdrawals" value={plan.summary.withdrawals} />
          </dl>

          {plan.perDivision.length > 0 && (
            <ul className="mt-3 flex flex-wrap gap-2">
              {plan.perDivision.map((item) => (
                <li key={item.name} className="rounded-full border border-line px-3 py-1 text-sm">
                  {item.name}: {item.enter} new {item.enter === 1 ? "entry" : "entries"}
                  {item.withdraw > 0 ? `, ${item.withdraw} withdrawn` : ""}
                </li>
              ))}
            </ul>
          )}

          {plan.awaiting.length > 0 && (
            <div className="mt-4">
              <p className="font-semibold">Places held while people pay</p>
              <p className="hint">The website is holding these places until payment arrives. Tick someone to enter them anyway.</p>
              <div className="mt-2 flex flex-col gap-1">
                {plan.awaiting.map((item) => {
                  const ticked = include.includes(item.key);
                  return (
                    <label key={item.key} className="flex min-h-12 cursor-pointer items-center gap-3">
                      <input
                        type="checkbox"
                        className="h-6 w-6 shrink-0"
                        checked={ticked}
                        disabled={working}
                        onChange={() => {
                          const next = ticked ? include.filter((key) => key !== item.key) : [...include, item.key];
                          setInclude(next);
                          void fetchEntrants(false, divisions, next);
                        }}
                      />
                      <span className="min-w-0 break-words">
                        {item.name}
                        {item.club ? ` (${item.club})` : ""}, {item.division}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {plan.problems.length > 0 && (
            <div className="notice notice-warn mt-4" role="alert">
              <ul className="list-disc pl-5">
                {plan.problems.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          )}
          {plan.notes.length > 0 && (
            <div className="notice notice-warn mt-4" role="status">
              <p className="font-semibold">{plan.notes.length === 1 ? "One thing to know" : `${plan.notes.length} things to know`}</p>
              <ul className="mt-1 list-disc pl-5">
                {plan.notes.map((item) => (
                  <li key={item} className="break-words">
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {plan.likelyDuplicates.length > 0 && (
            <div className="notice notice-warn mt-4" role="status">
              <p className="font-semibold">These may be the same person twice. You decide.</p>
              <ul className="mt-1 list-disc pl-5">
                {plan.likelyDuplicates.map((item) => (
                  <li key={item} className="break-words">
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <PersonList title="Will be added" rows={plan.people.filter((person) => person.action === "add")} />
          <PersonList title="Will be changed" rows={plan.people.filter((person) => person.action === "change")} />

          <div className="mt-4 flex flex-wrap gap-3">
            <button type="button" className="btn btn-primary min-h-14 px-8 text-lg" disabled={working || !plan.canApply} onClick={saveEntrants}>
              {plan.canApply ? "Save these changes" : "Nothing to save"}
            </button>
            <button type="button" className="btn min-h-14" disabled={working} onClick={() => setPreview(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}

      <h3 className="mt-6 text-xl font-bold">Settings</h3>
      <form className="mt-3 grid gap-4 sm:grid-cols-2" onSubmit={saveSettings}>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="linkAddress">
            Website address
          </label>
          <input
            id="linkAddress"
            className="field"
            type="url"
            inputMode="url"
            autoComplete="off"
            placeholder="https://club.example"
            value={address}
            onChange={(event) => setAddress(event.target.value)}
            maxLength={300}
          />
          <p className="hint">The club website&apos;s address, such as its home page. The rest of the address is added for you.</p>
          {status.unprotected && (
            <p className="hint text-warn">This address starts with http, so the code crosses the internet unprotected. Use https if the website has it.</p>
          )}
        </div>
        <div>
          <label className="label" htmlFor="linkCode">
            Access code
          </label>
          <input
            id="linkCode"
            className="field"
            type="password"
            autoComplete="off"
            spellCheck={false}
            placeholder={status.hasCode ? "A code is saved" : "Paste the code from the website"}
            value={code}
            onChange={(event) => setCode(event.target.value)}
            maxLength={300}
          />
          <p className="hint">
            {status.hasCode
              ? "Saved, and never shown again. Paste a new one here to replace it, or leave this empty to keep it."
              : "The website shows it once, when an administrator makes it for this tournament."}
          </p>
        </div>
        <div>
          <label className="label" htmlFor="linkSeconds">
            Send every, in seconds
          </label>
          <input
            id="linkSeconds"
            className="field"
            type="number"
            inputMode="numeric"
            min={SEND_SECONDS.min}
            max={SEND_SECONDS.max}
            value={seconds}
            onChange={(event) => setSeconds(event.target.value)}
            required
          />
          <p className="hint">
            How often changes go to the website. {SEND_SECONDS.standard} unless you change it. Longer suits a slow connection.
          </p>
        </div>
        <div className="sm:col-span-2">
          <button type="submit" className="btn btn-primary" disabled={working || !loaded}>
            Save the link settings
          </button>
        </div>
      </form>

      <p className="hint mt-4">
        What goes to the website: rings, matches and scores, pool tables, brackets, placings, whether a division is final, check-ins at
        the door, the name and club of people added here, each linked division&apos;s schedule for each day, and the rough time of each
        waiting match. Never: notes, penalty or withdrawal reasons, gear checks, HEMA Ratings ids or anything else kept for the organiser.
        What comes from it: the entrants, and the classes they teach or help at around the event, so their matches can be kept clear.
      </p>
    </section>
  );
}

// One line on the club's class times, in plain words.
function classTimesLine(classTimes: LinkStatus["classTimes"]): string {
  if (classTimes.state === "missing") return "Class times: this website does not share them (it has version 1.0 of the link), so no match is kept clear of a class.";
  if (classTimes.state === "none yet") return "Class times: not read yet. They are read with the entrants.";
  const count = classTimes.list.length;
  const classes = count === 0 ? "nobody entered here teaches or helps at a class around the event" : `${count === 1 ? "1 class" : `${count} classes`} of people entered here`;
  const running = classTimes.classesRunning === true ? " Classes carry on during the event." : classTimes.classesRunning === false ? " The club takes its classes off during the event." : "";
  return `Class times: ${classes}, read ${when(classTimes.readAt)}.${running}`;
}

function Count({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-line p-3">
      <dt className="text-sm text-soft">{label}</dt>
      <dd className="digits text-3xl font-bold">{value}</dd>
    </div>
  );
}

function PersonList({ title, rows }: { title: string; rows: PlannedLinkPerson[] }) {
  if (rows.length === 0) return null;
  const shown = rows.slice(0, 100);
  return (
    <div className="mt-4">
      <p className="font-semibold">
        {title}: {people(rows.length)}
      </p>
      <ul className="mt-1 flex flex-col gap-1 text-sm">
        {shown.map((person) => (
          <li key={person.entrantId} className="break-words rounded-lg border border-line px-3 py-2">
            <span className="font-semibold">{person.name}</span>
            {person.club ? <span className="text-soft"> ({person.club})</span> : null}
            {person.changes.length > 0 && <span className="block text-soft">{person.changes.join("; ")}</span>}
          </li>
        ))}
      </ul>
      {rows.length > shown.length && <p className="hint">And {rows.length - shown.length} more.</p>}
    </div>
  );
}
