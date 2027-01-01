"use client";

// "Change these rules" and "Make your own from this": a short wizard, one
// topic a screen, each answer already filled from the starting rules, so that
// Next keeps it.
//
// Nothing is saved until Save on the last screen. Until then the answers are
// kept in the browser tab (sessionStorage), so a reload does not lose them,
// and leaving the page asks first. The server decides the new rules' key and
// version (saveRuleSet in src/lib/server/desk.ts).
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { ApiError, api } from "@/lib/client/api";
import { explainRuleSet } from "@/lib/scoring/explain";
import { SCREENS, allProblems, changesBetween, finishDraft, startDraft, type ScreenId } from "@/lib/scoring/ruleset-edit";
import type { RuleSet } from "@/lib/scoring/ruleset-schema";
import type { SavedRuleSet } from "@/lib/server/desk";
import { Button, Disclosure, PageHeader } from "../ui/parts";
import { DeskShell } from "./DeskShell";
import { BothScreen, HitsScreen, NameScreen, type ScreenProps } from "./RuleSetHitScreens";
import { EndScreen, RankingScreen, RingScreen } from "./RuleSetMatchScreens";
import { RuleSetSaved } from "./RuleSetSaved";

const TITLES: Record<ScreenId, { short: string; question: string }> = {
  name: { short: "Name", question: "What are these rules called?" },
  hits: { short: "What a hit scores", question: "What does a hit score?" },
  both: { short: "Both hit", question: "What if both fighters are hit?" },
  ring: { short: "Ring and penalties", question: "Leaving the ring and penalties" },
  end: { short: "End of a match", question: "How does a match end?" },
  ranking: { short: "Pool ranking", question: "How is a pool ranked?" },
  check: { short: "Check and save", question: "Check and save" },
};

// An emptied number box is "not a number", which plain JSON would turn into
// null: that means "switched off" for several settings.
const NOT_A_NUMBER = "@nan";
const pack = (value: unknown) => JSON.stringify(value, (_, item) => (typeof item === "number" && Number.isNaN(item) ? NOT_A_NUMBER : item));
const unpack = (text: string) => JSON.parse(text, (_, item) => (item === NOT_A_NUMBER ? Number.NaN : item));

export interface EditorProps {
  frame: { eventName: string; logo: string | null; organiser: string };
  // The rule set version the editor starts from.
  sourceId: string;
  source: RuleSet;
  mode: "copy" | "change";
  // Names the new rules may not take.
  takenNames: string[];
}

export function RuleSetEditor({ frame, sourceId, source, mode, takenNames }: EditorProps) {
  const router = useRouter();
  // The page's own props are read once: a refresh behind the editor must not
  // change what the answers are compared with.
  const [start] = useState(() => startDraft(source, mode, takenNames));
  const [rules, setRules] = useState<RuleSet>(start);
  const [step, setStep] = useState(0);
  const [loaded, setLoaded] = useState(false);
  // The screen a reload came back to, to say so there and only there.
  const [restored, setRestored] = useState<number | null>(null);
  // Bumped by Start again, so the screens drop what was typed in them.
  const [round, setRound] = useState(0);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [saved, setSaved] = useState<SavedRuleSet | null>(null);
  const leaving = useRef(false);

  const storage = `openring.ruleset-draft.${sourceId}`;
  const changed = pack(rules) !== pack(start);
  const screen = SCREENS[step];
  const edit = (change: (draft: RuleSet) => void) => {
    setProblem(null);
    setRules((now) => {
      const next = structuredClone(now);
      change(next);
      return next;
    });
  };

  // Put back what this tab had before a reload.
  useEffect(() => {
    const restore = () => {
      try {
        const kept = window.sessionStorage.getItem(storage);
        if (kept) {
          const draft = unpack(kept) as { rules: RuleSet; step: number };
          if (draft.rules?.categories && draft.rules.end && draft.rules.ranking) {
            setRules(draft.rules);
            const back = Math.min(Math.max(0, draft.step || 0), SCREENS.length - 1);
            setStep(back);
            setRestored(back);
          }
        }
      } catch {
        // No storage, or something unreadable in it: start fresh.
      }
      setLoaded(true);
    };
    queueMicrotask(restore);
  }, [storage]);

  useEffect(() => {
    if (!loaded || saved) return;
    try {
      if (changed) window.sessionStorage.setItem(storage, pack({ rules, step }));
      else window.sessionStorage.removeItem(storage);
    } catch {
      // Without storage a reload loses the draft: the warning still shows.
    }
  }, [loaded, saved, changed, rules, step, storage]);

  useEffect(() => {
    if (!changed || saved) return;
    const warn = (event: BeforeUnloadEvent) => {
      if (leaving.current) return;
      event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [changed, saved]);

  // A new screen starts at the top of the page.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    window.scrollTo({ top: 0 });
  }, [step, saved]);

  const problems = useMemo(() => allProblems(rules, source, takenNames), [rules, source, takenNames]);
  const here = problems.filter((item) => item.screen === screen);
  const last = screen === "check";

  const forget = () => {
    try {
      window.sessionStorage.removeItem(storage);
    } catch {
      // Nothing kept.
    }
  };

  const cancel = () => {
    if (changed && !window.confirm("Throw away your changes?")) return;
    leaving.current = true;
    forget();
    router.push(`/desk/rulesets/${sourceId}`);
  };

  const save = async () => {
    setBusy(true);
    setProblem(null);
    try {
      const answer = await api<{ saved: SavedRuleSet | null; message: string | null }>("/api/desk", {
        body: { action: "saveRuleSet", sourceId, rules: finishDraft(rules, source) },
        heavy: true,
      });
      if (answer.saved) {
        forget();
        setSaved(answer.saved);
      } else setProblem(answer.message ?? "Nothing was changed, so nothing was saved.");
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 401) {
        router.replace("/sign-in");
        return;
      }
      setProblem(failure instanceof ApiError ? failure.message : "That did not work. Try again.");
    }
    setBusy(false);
  };

  const title = mode === "copy" ? "Make your own rules" : "Change these rules";
  const screenProps: ScreenProps = { rules, edit, start: source };
  return (
    <DeskShell page="settings" eventName={frame.eventName} logo={frame.logo} organiser={frame.organiser} crumb={title}>
      {saved ? (
        <RuleSetSaved saved={saved} preticked={mode === "change"} />
      ) : (
        <>
          <PageHeader
            title={title}
            description={
              mode === "copy"
                ? `Starting from ${source.name}, which stays as it is. Every answer is already filled in, so Next keeps it.`
                : `${source.name}, version ${source.version}. Saving makes a new version. Every answer is already filled in, so Next keeps it.`
            }
          />
          <div className="flex flex-col gap-2" data-wizard-progress>
            <p className="text-base font-semibold">
              Step {step + 1} of {SCREENS.length}: {TITLES[screen].short}
            </p>
            <ol className="grid grid-cols-7 gap-1.5" aria-label="Steps">
              {SCREENS.map((id, index) => (
                <li key={id} className={`h-2 rounded-full ${index <= step ? "bg-info" : "bg-raised"}`} aria-current={index === step ? "step" : undefined}>
                  <span className="sr-only">
                    {TITLES[id].short}
                    {index < step ? ", done" : index === step ? ", this step" : ""}
                  </span>
                </li>
              ))}
            </ol>
          </div>
          {restored === step && changed && (
            <div className="notice notice-info flex flex-wrap items-center justify-between gap-2" role="status">
              <p>Your unsaved changes are still here.</p>
              <Button
                small
                onClick={() => {
                  if (!window.confirm("Throw away your changes and start again?")) return;
                  setRules(start);
                  setStep(0);
                  setRestored(null);
                  setRound((now) => now + 1);
                }}
              >
                Start again
              </Button>
            </div>
          )}

          <form
            className="flex min-w-0 flex-col gap-5 rounded-2xl border border-line bg-panel p-4 shadow-card sm:p-5"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              if (last) {
                if (problems.length === 0 && changed) void save();
              } else if (here.length === 0) setStep(step + 1);
            }}
            data-wizard-step={step + 1}
          >
            <h2 aria-live="polite" className="text-2xl font-bold">
              {TITLES[screen].question}
            </h2>

            <div key={`${screen}-${round}-${loaded}`} className="flex min-w-0 flex-col gap-5">
              {screen === "name" && <NameScreen {...screenProps} />}
              {screen === "hits" && <HitsScreen {...screenProps} />}
              {screen === "both" && <BothScreen {...screenProps} />}
              {screen === "ring" && <RingScreen {...screenProps} />}
              {screen === "end" && <EndScreen {...screenProps} />}
              {screen === "ranking" && <RankingScreen {...screenProps} />}
              {screen === "check" && (
                <Check source={source} rules={rules} changed={changed} problems={problems} goTo={(id) => setStep(SCREENS.indexOf(id))} />
              )}
            </div>

            {!last && here.length > 0 && (
              <div className="notice notice-warn" role="alert" data-problems>
                {here.map((item) => (
                  <p key={item.text}>{item.text}</p>
                ))}
              </div>
            )}
            {problem && (
              <p className="notice notice-warn" role="alert">
                {problem}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
              {step > 0 ? (
                <Button onClick={() => setStep(step - 1)} disabled={busy}>
                  Back
                </Button>
              ) : (
                <Button variant="quiet" onClick={cancel}>
                  Cancel
                </Button>
              )}
              <Button type="submit" variant="primary" disabled={busy || !loaded || (last ? problems.length > 0 || !changed : here.length > 0)} data-wizard-next>
                {last ? "Save the rules" : "Next"}
              </Button>
            </div>
          </form>
        </>
      )}
    </DeskShell>
  );
}

// The rules in plain words, what differs from the start, and anything that
// still needs putting right.
function Check({
  source,
  rules,
  changed,
  problems,
  goTo,
}: {
  source: RuleSet;
  rules: RuleSet;
  changed: boolean;
  problems: { screen: ScreenId; text: string }[];
  goTo: (screen: ScreenId) => void;
}) {
  if (problems.length > 0) {
    return (
      <div className="flex flex-col gap-3" data-check-problems>
        <p className="text-base">Put these right first, then you can save.</p>
        {problems.map((item) => (
          <div key={`${item.screen}${item.text}`} className="notice notice-warn flex flex-wrap items-center justify-between gap-2">
            <p className="min-w-0 flex-1 basis-56">{item.text}</p>
            {item.screen !== "check" && (
              <Button small onClick={() => goTo(item.screen)}>
                Go to {TITLES[item.screen].short.toLowerCase()}
              </Button>
            )}
          </div>
        ))}
      </div>
    );
  }
  const finished = finishDraft(rules, source);
  const changes = changed ? changesBetween(source, finished) : [];
  const sections = explainRuleSet(finished).filter((section) => section.id !== "source");
  return (
    <>
      {!changed && (
        <p className="notice notice-info" role="status">
          You have not changed anything, so there is nothing to save.
        </p>
      )}
      {changes.length > 0 && (
        <div data-changes>
          <h3 className="label">What you changed</h3>
          <ul className="flex flex-col gap-2">
            {changes.map((change) => (
              <li key={change.key} className="rounded-xl border border-warn p-3">
                <p className="text-soft">
                  <span className="font-semibold">Before: </span>
                  {change.before ?? "Nothing on this"}
                </p>
                <p>
                  <span className="font-semibold">Now: </span>
                  {change.after ?? "Nothing on this"}
                </p>
              </li>
            ))}
          </ul>
        </div>
      )}
      <Disclosure title="All the rules in plain words" open={changes.length === 0}>
        {sections.map((section) => (
          <div key={section.id}>
            <h3 className="font-semibold text-white">{section.title}</h3>
            <ul className="flex flex-col gap-1">
              {section.lines.map((line) => (
                <li key={line.key}>{line.text}</li>
              ))}
            </ul>
          </div>
        ))}
      </Disclosure>
    </>
  );
}
