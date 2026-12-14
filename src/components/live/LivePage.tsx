"use client";

// The public live page, for spectators' and fighters' phones, in five tabs:
// Now (one card per ring), Next (each ring's list), Results, Brackets (every
// division's pool tables and bracket) and My fighters (people starred on
// this phone, and where and when they fight next).
//
// It only reads. There is nothing on it that changes anything, and it needs
// no sign-in. It asks the server for news at the pace the server sets (see
// use-public-state.ts and poll-hint.ts), and stops asking while the phone's
// screen is off or the page is in the background.
//
// The tab is in the address ("/live#next" or "/live?tab=next"), so a poster
// can link straight to one, and the last tab used is remembered on the
// phone, as are the starred people. No start times are shown anywhere: a
// waiting match says how many matches are ahead of it, because fights
// overrun.
import { useCallback, useEffect, useRef, useState } from "react";
import {
  LIVE_TABS,
  TAB_KEY,
  finalCalls,
  loadStars,
  refreshStars,
  saveStars,
  startTab,
  tabFromUrl,
  tabHash,
  toggleStar,
  type LiveTab,
} from "@/lib/live-view";
import type { PublicFighter } from "@/lib/public-types";
import type { LinkStatus } from "@/lib/client/link-health";
import { Logo } from "../Logo";
import { Skeleton } from "../ui/parts";
import { linkStatusOf, useNow, usePublicState } from "../use-public-state";
import { MineTab } from "./MineTab";
import { NextTab, NowTab } from "./NowNext";
import { LooksContext } from "./parts";
import { BracketsTab, ResultsTab } from "./ResultsBrackets";

const DIVISION_KEY = "openring.live.division";

// The phone's storage, or null where the browser refuses it.
function phoneStore(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function remember(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Private browsing: nothing is remembered, and nothing breaks.
  }
}

export function LivePage() {
  const live = usePublicState("live", { pauseWhenHidden: true });
  const now = useNow(1000);
  const [tab, setTab] = useState<LiveTab>("now");
  const [stars, setStars] = useState<PublicFighter[]>([]);
  const [full, setFull] = useState(false);
  const [division, setDivision] = useState<string | null>(null);
  // Where the tabs sit before the page is scrolled.
  const tabsHome = useRef<HTMLDivElement>(null);

  // What the address asks for, else what this phone used last. Read once
  // the page is in the browser, where the address and storage exist.
  useEffect(() => {
    const store = phoneStore();
    let saved: string | null = null;
    let savedDivision: string | null = null;
    try {
      saved = store?.getItem(TAB_KEY) ?? null;
      savedDivision = store?.getItem(DIVISION_KEY) ?? null;
    } catch {
      // See remember().
    }
    // These read the browser's address and the phone's own storage, which
    // only exist after the page arrives.
    /* eslint-disable react-hooks/set-state-in-effect */
    setTab(startTab(window.location, saved));
    setStars(loadStars(store));
    setDivision(savedDivision);
    /* eslint-enable react-hooks/set-state-in-effect */
    const follow = () => {
      const asked = tabFromUrl(window.location);
      if (asked) setTab(asked);
    };
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
  }, []);

  const choose = useCallback((next: LiveTab) => {
    setTab(next);
    remember(TAB_KEY, next);
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete("tab");
      url.hash = tabHash(next);
      window.history.replaceState(window.history.state, "", url);
    } catch {
      // An address that cannot be changed: the tab still changes.
    }
    // Keep the new tab's top in sight: go back up to the tabs if the page
    // was scrolled past them.
    const home = tabsHome.current;
    if (home) {
      const top = home.getBoundingClientRect().top + window.scrollY;
      if (window.scrollY > top) window.scrollTo({ top });
    }
  }, []);

  const toggle = (fighter: PublicFighter) => {
    const result = toggleStar(stars, fighter);
    setFull(result.full);
    setStars(result.stars);
    saveStars(phoneStore(), result.stars);
  };

  const pick = (id: string) => {
    setDivision(id);
    remember(DIVISION_KEY, id);
  };

  const { state } = live;
  const link = linkStatusOf(live, now);
  if (!state) {
    return (
      <Shell title="Live scores" logo={null} status={live.notSetUp ? null : link} heardAt={live.heardAt} now={now}>
        {live.notSetUp ? (
          <p className="card text-lg">This event has not been set up yet. Check back soon.</p>
        ) : (
          // The shape of the page while the first answer comes: the tabs and
          // three ring cards.
          <div className="flex flex-col gap-4" role="status" aria-live="polite" data-live-loading>
            <span className="sr-only">Loading the live scores</span>
            <div className="grid grid-cols-5 gap-0.5 rounded-2xl border border-line bg-panel p-0.5 min-[400px]:gap-1 min-[400px]:p-1">
              {LIVE_TABS.map((item) => (
                <Skeleton key={item.id} className="h-12 rounded-xl" />
              ))}
            </div>
            {[0, 1, 2].map((index) => (
              <div key={index} className="flex flex-col gap-3 rounded-xl border border-line bg-panel p-3 sm:p-4">
                <Skeleton className="h-6 w-1/3" />
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            ))}
          </div>
        )}
      </Shell>
    );
  }

  const serverNow = now + live.offsetMs;
  const lost = link === "offline";
  const calls = finalCalls(state);
  const shownStars = refreshStars(state, stars);

  return (
    <LooksContext.Provider value={state}>
      <Shell title={state.tournamentName} logo={state.look?.logo ?? null} status={link} heardAt={live.heardAt} now={now}>
        <div ref={tabsHome} aria-hidden="true" />
        <div className="sticky top-0 z-20 -mx-4 -mt-3 bg-ink/95 px-4 py-2 backdrop-blur">
          {/* On the narrowest phones each tab is as wide as its word plus a share of what is left, so the words keep a gap
              between them; from 400 pixels the five are the same width. */}
          <div className="flex gap-0.5 rounded-2xl border border-line bg-panel p-0.5 min-[400px]:grid min-[400px]:grid-cols-5 min-[400px]:gap-1 min-[400px]:p-1" role="tablist" aria-label="Live page">
            {LIVE_TABS.map((item) => {
              const selected = item.id === tab;
              const count = item.id === "mine" && stars.length > 0 ? stars.length : null;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  id={`tab-${item.id}`}
                  aria-selected={selected}
                  aria-controls="live-panel"
                  className={`flex min-h-12 min-w-0 flex-auto items-center justify-center rounded-xl px-1 text-center text-sm font-semibold leading-tight tracking-tight min-[400px]:tracking-normal sm:text-base ${
                    selected ? "bg-raised text-white shadow-[inset_0_-3px_0_var(--color-accent)]" : "text-soft hover:bg-raised/60 hover:text-white"
                  }`}
                  onClick={() => choose(item.id)}
                >
                  <span>
                    {item.label}
                    {count !== null && <span className="digits ml-1 hidden rounded-full bg-accent px-1.5 text-[0.8em] text-black min-[400px]:inline">{count}</span>}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {calls.map((call) => (
          <p key={call.ringNumber} className="rounded-xl bg-accent px-4 py-3 text-lg font-black text-black" role="status">
            {call.text}
          </p>
        ))}

        <div id="live-panel" role="tabpanel" aria-labelledby={`tab-${tab}`} className="flex flex-col gap-4">
          {tab === "now" && <NowTab state={state} serverNow={serverNow} lost={lost} />}
          {tab === "next" && <NextTab state={state} />}
          {tab === "results" && <ResultsTab state={state} />}
          {tab === "brackets" && <BracketsTab state={state} picked={division} pick={pick} />}
          {tab === "mine" && <MineTab state={state} stars={shownStars} toggle={toggle} full={full} serverNow={serverNow} lost={lost} />}
        </div>

        <p className="text-sm text-soft">This page updates by itself.</p>
      </Shell>
    </LooksContext.Provider>
  );
}

// "Updated a few seconds ago", or how the connection stands.
export function statusText(status: LinkStatus, heardAt: number | null, now: number): { text: string; tone: string } {
  if (status === "offline") return { text: "Not connected. This page keeps trying by itself. Check you are on the hall's Wi-Fi.", tone: "bg-warn" };
  if (status === "connecting" || heardAt === null) return { text: "Connecting", tone: "bg-soft" };
  if (status === "slow") return { text: "The server is slow to answer, so scores may be a few seconds behind", tone: "bg-warn" };
  const seconds = Math.max(0, Math.round((now - heardAt) / 1000));
  const ago = seconds < 20 ? "a few seconds ago" : seconds < 60 ? "under a minute ago" : `${Math.round(seconds / 60)} min ago`;
  return { text: `Updated ${ago}`, tone: "bg-good" };
}

function Shell({
  title,
  logo,
  status,
  heardAt,
  now,
  children,
}: {
  title: string;
  logo: string | null;
  status: LinkStatus | null;
  heardAt: number | null;
  now: number;
  children: React.ReactNode;
}) {
  const shown = status ? statusText(status, heardAt, now) : null;
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-3 px-4 pb-16 pt-4">
      <header className="flex items-center gap-3">
        {logo && <Logo src={logo} className="h-14 max-w-20 sm:h-16 sm:max-w-24" />}
        <div className="min-w-0 flex-1">
          <h1 className="break-words text-2xl font-bold leading-tight sm:text-3xl">{title}</h1>
          {shown && (
            <p className="mt-0.5 flex items-center gap-2 text-sm text-soft" role="status" data-link={status}>
              <span aria-hidden="true" className={`inline-block h-2 w-2 shrink-0 rounded-full ${shown.tone}`} />
              <span>{shown.text}</span>
            </p>
          )}
        </div>
      </header>
      {children}
    </main>
  );
}
