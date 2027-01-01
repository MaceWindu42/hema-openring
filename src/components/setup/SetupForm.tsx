"use client";

// The first-run setup page: name the event, make the organiser sign-in and
// choose the event code. Nothing about any club is built in.
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { APP_NAME } from "@/lib/app";
import { ApiError, api } from "@/lib/client/api";
import { STILL_WORKING, useStillWorking } from "@/lib/client/still-working";
import { MAX_DAYS, addDays, dateText, isDate, ownTimeZone, todayDate } from "@/lib/event-days";
import { BrandLine } from "../OpenRingMark";
import { Icon } from "../ui/icons";

export function SetupForm({ suggestedCode, today }: { suggestedCode: string; today: string }) {
  const [eventName, setEventName] = useState("");
  const [firstDay, setFirstDay] = useState(today);
  const [dayCount, setDayCount] = useState(1);
  const [organiserName, setOrganiserName] = useState("organiser");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [eventCode, setEventCode] = useState(suggestedCode);
  const [loadDemo, setLoadDemo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const slow = useStillWorking(busy);
  const router = useRouter();
  // The server may keep another time than the hall: once in the browser,
  // start from the date here instead, unless one was already chosen.
  useEffect(() => {
    const here = todayDate(ownTimeZone());
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setFirstDay((chosen) => (chosen === today ? here : chosen));
  }, [today]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const answer = await api<{ alreadySetUp?: boolean }>("/api/setup", {
        body: { eventName, organiserName, password, eventCode, loadDemo, firstDay, dayCount, timeZone: ownTimeZone() },
        heavy: true,
      });
      if (answer?.alreadySetUp) {
        // The first try worked after all, while the page had given up on it.
        setDone("Your event was already set up by the first try. Opening the desk.");
        await new Promise((resolve) => setTimeout(resolve, 2000));
      }
      router.replace("/desk");
      router.refresh();
    } catch (problem) {
      if (problem instanceof ApiError && problem.status === 409) {
        // Set up already, with another name or password: sign in instead.
        router.replace("/sign-in?already=1");
        return;
      }
      setError(problem instanceof ApiError ? problem.message : "That did not work. Try again.");
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-6 sm:p-8">
      <BrandLine name={APP_NAME} big />
      <h1 className="mt-6 text-3xl font-bold tracking-tight sm:text-4xl">Set up your event</h1>
      <p className="mt-3 text-lg text-soft">
        This takes a minute and happens once. Everything is saved on this computer, and you can change all of it later.
      </p>

      <form className="card mt-6 flex flex-col gap-5" onSubmit={submit}>
        <div>
          <label className="label" htmlFor="eventName">
            Event name
          </label>
          <input
            id="eventName"
            className="field"
            value={eventName}
            onChange={(event) => setEventName(event.target.value)}
            maxLength={120}
            required
            autoFocus
          />
          <p className="hint">Shown on the scoreboards. For example: Spring Open 2027.</p>
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="firstDay">
              First day
            </label>
            <input id="firstDay" className="field" type="date" value={firstDay} onChange={(event) => setFirstDay(event.target.value)} required />
            <p className="hint">{isDate(firstDay) ? dateText(firstDay) : "Choose the date the event starts."}</p>
          </div>
          <div>
            <label className="label" htmlFor="dayCount">
              How many days
            </label>
            <select id="dayCount" className="field" value={dayCount} onChange={(event) => setDayCount(Number(event.target.value))}>
              {Array.from({ length: MAX_DAYS }, (_, index) => index + 1).map((count) => (
                <option key={count} value={count}>
                  {count === 1 ? "1 day" : `${count} days`}
                </option>
              ))}
            </select>
            <p className="hint">
              {dayCount === 1
                ? "Most club events are one day."
                : `${dateText(firstDay)} to ${dateText(addDays(firstDay, dayCount - 1))}. Each day has its own divisions, check-in and rings.`}
            </p>
          </div>
        </div>

        <div>
          <label className="label" htmlFor="organiserName">
            Your sign-in name
          </label>
          <input
            id="organiserName"
            className="field"
            value={organiserName}
            onChange={(event) => setOrganiserName(event.target.value)}
            maxLength={60}
            autoComplete="username"
            autoCapitalize="none"
            required
          />
        </div>

        <div>
          <label className="label" htmlFor="password">
            Your password
          </label>
          <input
            id="password"
            className="field"
            type={showPassword ? "text" : "password"}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            minLength={8}
            maxLength={200}
            autoComplete="new-password"
            required
          />
          <p className="hint">At least 8 characters. Write it down: you need it to get back in. If it is lost, someone at the server can make a reset code.</p>
          <label className="mt-2 flex min-h-12 cursor-pointer items-center gap-3 text-base">
            <input type="checkbox" className="h-6 w-6" checked={showPassword} onChange={(event) => setShowPassword(event.target.checked)} />
            Show the password
          </label>
        </div>

        <div>
          <label className="label" htmlFor="eventCode">
            Event code
          </label>
          <input
            id="eventCode"
            className="field digits max-w-xs text-2xl font-bold uppercase tracking-widest"
            value={eventCode}
            onChange={(event) => setEventCode(event.target.value)}
            maxLength={12}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            required
          />
          <p className="hint">
            The screens at your rings ask for this code, so a spectator cannot record scores. The one filled in is fine. Keep it at the
            tournament desk.
          </p>
        </div>

        <label className="flex min-h-12 cursor-pointer items-start gap-3 text-base">
          <input type="checkbox" className="mt-1 h-6 w-6 shrink-0" checked={loadDemo} onChange={(event) => setLoadDemo(event.target.checked)} />
          <span>
            <span className="font-semibold">Add a made-up tournament to practise with.</span>
            <span className="block text-soft">
              Twelve invented fighters and matches on three rings. Leave this empty for a real event: you can add it later from Today, and one button clears it.
            </span>
          </span>
        </label>

        {done && (
          <p className="notice notice-good flex items-center gap-3" role="status">
            <Icon name="done" className="h-5 w-5 shrink-0 text-good" />
            {done}
          </p>
        )}

        {error && (
          <p className="notice notice-danger flex items-center gap-3" role="alert">
            <Icon name="error" className="h-5 w-5 shrink-0 text-danger" />
            {error}
          </p>
        )}

        <p className="text-base text-soft" data-what-next>
          Next: the organiser desk opens on a page called Today. It shows one step at a time, from your rules and divisions to the rings.
        </p>

        <div>
          <button type="submit" className="btn btn-primary min-h-14 w-full px-8 text-lg sm:w-auto" disabled={busy}>
            <Icon name={busy ? "loading" : "check"} className="h-5 w-5" />
            {busy ? (slow ? STILL_WORKING : "Setting up") : "Set up the event"}
          </button>
        </div>
      </form>
    </main>
  );
}
