"use client";

// "Add a division": a short wizard, one question a screen, with Back and
// Next, "Step 2 of 6", and plain help on each step saying what the choice
// means, with the usual choice marked "(most events)" and already picked.
// Pressing Next on every step gives a normal division: pools of about 6,
// then the best 8 into a single elimination bracket with a bronze match,
// gear checked at the check-in table.
//
//   1 Name and day   2 Rules   3 Format   4 Gear checks   5 People
//   6 Summary, with Create
//
// Nothing is saved until Create. The server makes the division with every
// choice at once (createDivision in src/lib/server/desk.ts), then this page
// opens it.
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ApiError, api } from "@/lib/client/api";
import { BRACKET_CHOICES, FINAL_POOL_USUAL, FORMAT_CHOICES, GEAR_CHOICES, SETUP_DEFAULTS, WORDS, formatSentence, setupSentences, type DivisionSetup } from "@/lib/division-setup";
import type { RecordingChoice } from "@/lib/scoring/recording-words";
import type { RecordingLevel } from "@/lib/scoring/ruleset-schema";
import type { DeskData } from "@/lib/server/desk";
import { advancesFromPools, hasBracket, hasFinalPool, hasPools, isRoundRobin, type FormatId } from "@/lib/tournament/formats";
import { POOL_SIZE, ROUND_ROBIN, describeSizes, matchesInPool, poolCountForSize, poolSizeWords, poolSizes, roundRobinWords } from "@/lib/tournament/pools";
import { ruleSetForDivision, weaponOf } from "@/lib/weapon-rules";
import { Button, ButtonLink, PageHeader } from "../ui/parts";
import { AddPeople, NO_PEOPLE, choiceCount, type PeopleChoice } from "./AddPeople";
import { DeskShell } from "./DeskShell";
import { deskDayTitle } from "./days";

export interface WizardRuleSet {
  id: string;
  name: string;
  // The rule set in a paragraph: what it is, what a hit scores, how a
  // match ends.
  summary: string;
  // What the scorekeeper records unless a division chooses otherwise.
  level: RecordingLevel;
  choices: RecordingChoice[];
}

const STEPS = ["Name and day", "Rules", "Format", "Gear checks", "People", "Summary"] as const;

const USUAL = <span className="font-normal text-soft"> (most events)</span>;

export function DivisionWizard({ initial, ruleSets, usualRuleSetId }: { initial: DeskData; ruleSets: WizardRuleSet[]; usualRuleSetId: string }) {
  const data = initial;
  const router = useRouter();
  const multi = data.days.list.length > 1;
  const [step, setStep] = useState(0);
  const [setup, setSetup] = useState<DivisionSetup>({
    ...SETUP_DEFAULTS,
    name: "",
    dayId: multi ? data.days.currentId : null,
    ruleSetId: ruleSets.some((item) => item.id === usualRuleSetId) ? usualRuleSetId : (ruleSets[0]?.id ?? ""),
    recordingLevel: null,
  });
  const [people, setPeople] = useState<PeopleChoice>(NO_PEOPLE);
  // Until the organiser picks a rule set, the one for the weapon in the
  // division's name (when there is one) is picked on leaving the name.
  const [rulesPicked, setRulesPicked] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const change = (part: Partial<DivisionSetup>) => setSetup((now) => ({ ...now, ...part }));

  const rules = ruleSets.find((item) => item.id === setup.ruleSetId) ?? ruleSets[0];
  const forName = ruleSetForDivision(setup.name, ruleSets, usualRuleSetId);
  const level = setup.recordingLevel ?? rules?.level ?? "priority";
  const recording = rules?.choices.find((choice) => choice.level === level);
  const tidyName = setup.name.replace(/\s+/g, " ").trim();
  const taken = data.divisions.some((division) => division.name.toLowerCase() === tidyName.toLowerCase());
  const others = data.fighters.map((fighter) => ({ id: fighter.id, name: fighter.name, club: fighter.club })).sort((a, b) => a.name.localeCompare(b.name));
  const dayName = (id: string | null) => data.days.list.find((day) => day.id === id)?.name ?? null;

  // What stops Next on this step, in plain words, or null.
  const stopper = (at: number): string | null => {
    if (at === 0 && tidyName === "") return "Give the division a name first.";
    if (at === 0 && taken) return "There is already a division with that name. Choose another.";
    if (at === 1 && !rules) return "Add a rule set under Settings first.";
    if (at === 2 && hasPools(setup.format) && !isRoundRobin(setup.format) && (!Number.isInteger(setup.poolSize) || setup.poolSize < POOL_SIZE.min || setup.poolSize > POOL_SIZE.max))
      return `Choose from ${POOL_SIZE.min} to ${POOL_SIZE.max} people in each pool.`;
    if (at === 2 && hasFinalPool(setup.format) && (!Number.isInteger(setup.advanceCount) || setup.advanceCount < 2 || setup.advanceCount > ROUND_ROBIN.max))
      return `Choose from 2 to ${ROUND_ROBIN.max} people to go through to the final pool.`;
    if (at === 2 && hasPools(setup.format) && hasBracket(setup.format) && (!Number.isInteger(setup.advanceCount) || setup.advanceCount < 1 || setup.advanceCount > 128))
      return "Choose from 1 to 128 people to go through.";
    return null;
  };
  const blocked = stopper(step);

  // A new step starts at the top of the page, and a screen reader hears
  // its question (the heading is a live region).
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    window.scrollTo({ top: 0 });
  }, [step]);

  const create = async () => {
    setBusy(true);
    setProblem(null);
    try {
      const answer = await api<{ created: string | null; message: string | null }>("/api/desk", {
        body: { action: "createDivision", ...setup, name: tidyName, people: choiceCount(people) > 0 ? people : undefined },
        heavy: true,
      });
      router.push(answer.created ? `/desk/division/${answer.created}` : "/desk/divisions");
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 401) {
        router.replace("/sign-in");
        return;
      }
      setProblem(failure instanceof ApiError ? failure.message : "That did not work. Try again.");
      setBusy(false);
    }
  };

  const last = step === STEPS.length - 1;
  return (
    <DeskShell page="divisions" crumb="Add a division" dayTitle={deskDayTitle(data)} eventName={data.tournament.name} logo={data.tournament.logo} organiser={data.organiser}>
      <PageHeader
        title="Add a division"
        description="A division is one competition in the event, such as open longsword. A few questions, one at a time: the usual answer is already picked, so Next keeps it."
      />
      <div className="flex flex-col gap-2" data-wizard-progress>
        <p className="text-base font-semibold">
          Step {step + 1} of {STEPS.length}: {STEPS[step]}
        </p>
        <ol className="grid grid-cols-6 gap-1.5" aria-label="Steps">
          {STEPS.map((name, index) => (
            <li key={name} className={`h-2 rounded-full ${index <= step ? "bg-info" : "bg-raised"}`} aria-current={index === step ? "step" : undefined}>
              <span className="sr-only">
                {name}
                {index < step ? ", done" : index === step ? ", this step" : ""}
              </span>
            </li>
          ))}
        </ol>
      </div>

      <form
        className="flex min-w-0 flex-col gap-5 rounded-2xl border border-line bg-panel p-4 shadow-card sm:p-5"
        onSubmit={(event) => {
          event.preventDefault();
          if (blocked) return;
          if (last) void create();
          else {
            if (step === 0 && !rulesPicked) change({ ruleSetId: forName.id, recordingLevel: null });
            setStep(step + 1);
          }
        }}
        data-wizard-step={step + 1}
      >
        <h2 ref={heading} aria-live="polite" className="text-2xl font-bold">
          {QUESTIONS[step]}
        </h2>

        {step === 0 && (
          <>
            <div>
              <label className="label" htmlFor="wizardName">
                Name
              </label>
              <input
                id="wizardName"
                className="field"
                value={setup.name}
                maxLength={80}
                autoFocus
                onChange={(event) => change({ name: event.target.value })}
                aria-describedby="wizardNameHint"
                data-wizard-name
              />
              <p id="wizardNameHint" className="hint">
                What everyone will see on the screens, for example &quot;Open longsword&quot;, &quot;Women&apos;s longsword&quot; or &quot;Sabre, beginners&quot;. You can rename it later.
              </p>
            </div>
            {multi && (
              <div>
                <label className="label" htmlFor="wizardDay">
                  Day
                </label>
                <select id="wizardDay" className="field" value={setup.dayId ?? ""} onChange={(event) => change({ dayId: event.target.value })}>
                  {data.days.list.map((day) => (
                    <option key={day.id} value={day.id}>
                      {day.name}, {day.dateText}
                    </option>
                  ))}
                </select>
                <p className="hint">The day its pools are fought. A later day for its bracket, and a planned start, can be set on Divisions.</p>
              </div>
            )}
          </>
        )}

        {step === 1 && rules && (
          <>
            <fieldset className="flex flex-col gap-3">
              <legend className="label">Rule set: what each hit scores and how a match ends</legend>
              {forName.weapon && !forName.matched && ruleSets.every((item) => weaponOf(item.name) !== forName.weapon) && (
                <p className="hint -mt-1 mb-1" data-wizard-no-weapon-rules>
                  No rule set here is for {forName.weapon}, so the usual one is picked. A rule set for {forName.weapon} can be added under Settings, Rule sets.
                </p>
              )}
              {ruleSets.map((item) => (
                <Choice
                  key={item.id}
                  name="wizardRules"
                  checked={item.id === rules.id}
                  onChange={() => {
                    setRulesPicked(true);
                    change({ ruleSetId: item.id, recordingLevel: null });
                  }}
                  title={
                    <>
                      {item.name}
                      {item.id === usualRuleSetId && USUAL}
                      {forName.matched && item.id === forName.id && <span className="font-normal text-soft"> (for {forName.weapon}, as the name says)</span>}
                    </>
                  }
                >
                  <span className="block text-base text-soft">{item.summary}</span>
                  <a className="mt-1 inline-flex min-h-12 items-center underline" href={`/desk/rulesets/${item.id}`} target="_blank" rel="noreferrer">
                    Read the full rule set
                  </a>
                </Choice>
              ))}
            </fieldset>
            <fieldset className="flex flex-col gap-3" data-wizard-recording>
              <legend className="label">What the scorekeeper taps for a hit</legend>
              <p className="hint -mt-1 mb-1">The points are the same whichever you choose: only how much is written down changes. Choose what suits how your referees call.</p>
              <div className="grid gap-3 lg:grid-cols-3">
                {rules.choices.map((choice) => (
                  <Choice
                    key={choice.level}
                    name="wizardRecording"
                    checked={choice.level === level}
                    disabled={!choice.available}
                    onChange={() => change({ recordingLevel: choice.level })}
                    title={
                      <>
                        {choice.label}
                        {choice.level === rules.level && USUAL}
                      </>
                    }
                  >
                    <span className="block text-sm text-soft">{choice.explain}</span>
                    {choice.available ? (
                      <span className="mt-2 block" aria-label={`The scorekeeper's buttons: ${choice.buttons.join(", ")}`}>
                        <span className="block text-sm font-semibold text-soft">The scorekeeper sees</span>
                        <span className="mt-1 flex flex-wrap gap-1.5" aria-hidden="true">
                          {choice.buttons.map((button) => (
                            <span key={button} className="rounded-lg border border-line bg-ink px-2 py-1 text-sm font-semibold">
                              {button}
                            </span>
                          ))}
                          {choice.more > 0 && <span className="px-1 py-1 text-sm text-soft">and {choice.more} more</span>}
                        </span>
                      </span>
                    ) : (
                      <span className="mt-2 block text-sm text-soft">This rule set lists no targets, so this cannot be chosen.</span>
                    )}
                  </Choice>
                ))}
              </div>
            </fieldset>
          </>
        )}

        {step === 2 && <FormatStep setup={setup} change={change} people={choiceCount(people)} />}

        {step === 3 && (
          <fieldset className="flex flex-col gap-3" data-wizard-gear>
            <legend className="label">How gear is checked</legend>
            <p className="hint -mt-1 mb-1">Gear is the protective kit: mask, jacket, gloves and so on, checked against this division&apos;s checklist.</p>
            {GEAR_CHOICES.map((choice) => (
              <Choice
                key={choice.id}
                name="wizardGear"
                checked={setup.gear === choice.id}
                onChange={() => change({ gear: choice.id })}
                title={
                  <>
                    {choice.label}
                    {choice.usual && USUAL}
                  </>
                }
              >
                <span className="block text-base text-soft">{choice.explain}</span>
                <span className="mt-1 block text-base">
                  <span className="font-semibold">What volunteers do: </span>
                  {choice.volunteers}
                </span>
              </Choice>
            ))}
          </fieldset>
        )}

        {step === 4 && (
          <>
            <p className="text-base text-soft">
              Optional. Tick people already in the event, or type new ones. You can skip this and add people later, from the division&apos;s page or from a spreadsheet.
            </p>
            <AddPeople others={others} value={people} onChange={setPeople} idPrefix="wizardPeople" inWizard />
          </>
        )}

        {step === 5 && rules && (
          <div className="flex flex-col gap-3" data-wizard-summary>
            <ul className="flex flex-col gap-2 text-lg">
              {setupSentences(setup, {
                ruleSet: rules.name,
                recording: recording?.label ?? "",
                day: multi ? dayName(setup.dayId) : null,
                people: choiceCount(people),
              }).map((line, index) => (
                <li key={line} className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1 rounded-xl border border-line px-3 py-2">
                  <span className="min-w-0 flex-1 basis-64">{line}</span>
                  <Button small variant="quiet" onClick={() => setStep(SUMMARY_STEP[index] ?? 0)}>
                    Change
                  </Button>
                </li>
              ))}
            </ul>
            {isRoundRobin(setup.format) && choiceCount(people) >= 2 && <RoundRobinCount people={choiceCount(people)} />}
            <p className="text-base text-soft">
              Everything here can be changed later on the division&apos;s page, until{" "}
              {!hasPools(setup.format) ? "its bracket is made" : isRoundRobin(setup.format) ? "its round robin is drawn" : "its pools are drawn"}.
            </p>
          </div>
        )}

        {problem && (
          <p className="notice notice-warn" role="alert">
            {problem}
          </p>
        )}
        {blocked && step === 0 && tidyName !== "" && (
          <p className="notice notice-warn" role="status">
            {blocked}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
          <div className="flex flex-wrap gap-2">
            {step > 0 ? (
              <Button onClick={() => setStep(step - 1)} disabled={busy}>
                Back
              </Button>
            ) : (
              <ButtonLink variant="quiet" href="/desk/divisions">
                Cancel
              </ButtonLink>
            )}
          </div>
          <div className="flex flex-col items-end gap-1">
            <Button type="submit" variant="primary" disabled={busy || blocked !== null} data-wizard-next>
              {last ? "Create the division" : step === 4 && choiceCount(people) === 0 ? "Skip for now" : "Next"}
            </Button>
            {blocked && !(step === 0 && tidyName !== "") && <p className="text-sm text-soft">{blocked}</p>}
          </div>
        </div>
      </form>
    </DeskShell>
  );
}

// The question each step asks, as its heading.
const QUESTIONS = [
  "What is the division called?",
  "Which rules, and what does the scorekeeper record?",
  "How does the division run?",
  "Where is gear checked?",
  "Who is fighting in it?",
  "Check and create",
];

// Which step each summary line comes from, for its Change button.
const SUMMARY_STEP = [0, 1, 2, 3, 4];

function Choice({
  name,
  checked,
  onChange,
  title,
  children,
  disabled,
}: {
  name: string;
  checked: boolean;
  onChange: () => void;
  title: ReactNode;
  children?: ReactNode;
  disabled?: boolean;
}) {
  return (
    <label className={`flex min-h-12 min-w-0 items-start gap-3 rounded-xl border p-3 ${disabled ? "border-dashed border-line" : "cursor-pointer"} ${checked ? "border-accent bg-raised" : "border-line"}`}>
      <input type="radio" name={name} className="mt-1 h-6 w-6 shrink-0" checked={checked} disabled={disabled} onChange={onChange} />
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{title}</span>
        {children}
      </span>
    </label>
  );
}

// What a round robin of this many people means, with a warning when it is
// long or too big.
function RoundRobinCount({ people }: { people: number }) {
  const words = roundRobinWords(people);
  return (
    <p className={`text-base ${words.warn ? "notice notice-warn" : "rounded-xl border border-line p-3"}`} role="status" data-round-robin-count>
      {words.text}
    </p>
  );
}

// Picking a format: a final pool usually takes 4 to 6, a bracket 8, so the
// number that go through follows the format while it is still the usual one.
function formatChange(setup: DivisionSetup, format: FormatId): Partial<DivisionSetup> {
  if (format === "poolsThenFinalPool" && setup.advanceCount === SETUP_DEFAULTS.advanceCount) return { format, advanceCount: FINAL_POOL_USUAL };
  if (format !== "poolsThenFinalPool" && setup.format === "poolsThenFinalPool" && setup.advanceCount === FINAL_POOL_USUAL) return { format, advanceCount: SETUP_DEFAULTS.advanceCount };
  return { format };
}

function FormatStep({ setup, change, people }: { setup: DivisionSetup; change: (part: Partial<DivisionSetup>) => void; people: number }) {
  const oneBig = isRoundRobin(setup.format);
  const pooled = hasPools(setup.format) && !oneBig;
  const bracketed = hasBracket(setup.format);
  const finalPool = hasFinalPool(setup.format);
  const size = poolSizeWords(setup.poolSize);
  // An example to make the pool size concrete.
  const example = Math.max(people, 30);
  const exampleCount = poolCountForSize(example, setup.poolSize);
  return (
    <>
      <fieldset className="flex flex-col gap-3" data-wizard-format>
        <legend className="label">Format</legend>
        {FORMAT_CHOICES.map((choice) => (
          <Choice
            key={choice.id}
            name="wizardFormat"
            checked={setup.format === choice.id}
            onChange={() => change(formatChange(setup, choice.id))}
            title={
              <>
                {choice.label}
                {choice.usual && USUAL}
              </>
            }
          >
            <span className="mt-1 flex flex-wrap items-center gap-3">
              <FormatPicture format={choice.id} />
              <span className="min-w-0 flex-1 basis-56 text-base text-soft">{choice.explain}</span>
            </span>
          </Choice>
        ))}
      </fieldset>

      {pooled && (
        <div data-wizard-pool-size>
          <label className="label" htmlFor="wizardPoolSize">
            About how many people in each pool
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <Button aria-label="One fewer in each pool" disabled={setup.poolSize <= POOL_SIZE.min} onClick={() => change({ poolSize: setup.poolSize - 1 })}>
              Fewer
            </Button>
            <input
              id="wizardPoolSize"
              className="field digits w-24 text-center"
              type="number"
              inputMode="numeric"
              min={POOL_SIZE.min}
              max={POOL_SIZE.max}
              value={Number.isFinite(setup.poolSize) ? setup.poolSize : ""}
              onChange={(event) => change({ poolSize: Number(event.target.value) })}
            />
            <Button aria-label="One more in each pool" disabled={setup.poolSize >= POOL_SIZE.max} onClick={() => change({ poolSize: setup.poolSize + 1 })}>
              More
            </Button>
          </div>
          <p className={`mt-2 text-base ${size.warn ? "notice notice-warn" : ""}`} role="status">
            {size.text} {setup.poolSize === POOL_SIZE.usual ? "Most events use 5 to 7, and 6 is the usual choice." : ""}
          </p>
          <p className="hint">
            {WORDS.pool} With {example} people that makes {exampleCount > 0 ? describeSizes(poolSizes(example, exampleCount)) : "no pools"}. You see the draw, and can change the number, before anything is saved.
          </p>
        </div>
      )}

      {oneBig && (
        <div className="flex flex-col gap-2" data-wizard-round-robin>
          <p className="label">How many matches a round robin means</p>
          <ul className="grid gap-1 text-base sm:grid-cols-2">
            {[4, 6, 8, 10, 12, ROUND_ROBIN.max].map((size) => (
              <li key={size} className={size > ROUND_ROBIN.long ? "text-warn" : ""}>
                {size} people: {matchesInPool(size)} matches{size > ROUND_ROBIN.long ? ", a long day" : ""}
                {size === ROUND_ROBIN.max ? " (the most)" : ""}
              </li>
            ))}
          </ul>
          {people >= 2 ? (
            <RoundRobinCount people={people} />
          ) : (
            <p className="hint">
              Everyone against everyone means people x (people - 1) / 2 matches, all on one ring. Above {ROUND_ROBIN.long} people the day gets long; above {ROUND_ROBIN.max}, choose pools, then a final pool.
            </p>
          )}
        </div>
      )}

      {bracketed && (
        <fieldset className="flex flex-col gap-3">
          <legend className="label">Kind of bracket</legend>
          <p className="hint -mt-1 mb-1">{WORDS.bracket}</p>
          {BRACKET_CHOICES.map((choice) => (
            <Choice
              key={choice.id}
              name="wizardBracket"
              checked={setup.bracketType === choice.id}
              onChange={() => change({ bracketType: choice.id })}
              title={
                <>
                  {choice.label}
                  {choice.usual && USUAL}
                </>
              }
            >
              <span className="block text-base text-soft">{choice.explain}</span>
            </Choice>
          ))}
          {setup.bracketType === "single" ? (
            <label className="flex min-h-12 cursor-pointer items-start gap-3">
              <input type="checkbox" className="mt-1 h-6 w-6 shrink-0 accent-[var(--color-accent)]" checked={setup.bronzeMatch} onChange={(event) => change({ bronzeMatch: event.target.checked })} />
              <span>
                <span className="block font-semibold">
                  Bronze match{USUAL}
                </span>
                <span className="block text-base text-soft">{WORDS.bronze} Without it, both are third.</span>
              </span>
            </label>
          ) : (
            <label className="flex min-h-12 cursor-pointer items-start gap-3">
              <input type="checkbox" className="mt-1 h-6 w-6 shrink-0 accent-[var(--color-accent)]" checked={setup.bracketReset} onChange={(event) => change({ bracketReset: event.target.checked })} />
              <span>
                <span className="block font-semibold">
                  Bracket reset{USUAL}
                </span>
                <span className="block text-base text-soft">
                  If the losers bracket winner wins the grand final, both have lost once, so a second grand final decides it. There is no bronze match: third is the loser of the losers final.
                </span>
              </span>
            </label>
          )}
        </fieldset>
      )}

      {pooled && advancesFromPools(setup.format) && (
        <fieldset data-wizard-advance>
          <legend className="label">How many go from the pools to the {finalPool ? "final pool" : "bracket"}</legend>
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label className="sr-only" htmlFor="wizardAdvanceCount">
                How many go through
              </label>
              <input
                id="wizardAdvanceCount"
                className="field digits w-24"
                type="number"
                inputMode="numeric"
                min={finalPool ? 2 : 1}
                max={finalPool ? ROUND_ROBIN.max : 128}
                value={Number.isFinite(setup.advanceCount) ? setup.advanceCount : ""}
                onChange={(event) => change({ advanceCount: Number(event.target.value) })}
              />
            </div>
            <div className="min-w-0 flex-1 basis-56">
              <label className="sr-only" htmlFor="wizardAdvanceMode">
                Overall, or from each pool
              </label>
              <select id="wizardAdvanceMode" className="field" value={setup.advanceMode} onChange={(event) => change({ advanceMode: event.target.value === "perPool" ? "perPool" : "overall" })}>
                <option value="overall">overall, from every pool (most events)</option>
                <option value="perPool">from each pool</option>
              </select>
            </div>
          </div>
          {finalPool ? (
            <p className="hint">
              4 to 6 overall is the usual choice. Everyone in the final pool fights everyone else, all on one ring: 4 people make {matchesInPool(4)} matches, 5 make {matchesInPool(5)}, 6 make {matchesInPool(6)}. At most {ROUND_ROBIN.max}.
            </p>
          ) : (
            <p className="hint">
              8 overall is the usual choice: a bracket of 8 has quarter-finals, semi-finals and a final. With a number that is not 4, 8, 16 and so on, the top seeds get a bye: a free pass to the next round.
            </p>
          )}
        </fieldset>
      )}

      <p className="rounded-xl border border-line p-3 text-base" data-wizard-format-sentence>
        {formatSentence(setup)}
      </p>
    </>
  );
}

// A tiny picture of each format: boxes for pools, a small tree for a
// bracket. Drawn in the text colour, so it follows the theme.
export function FormatPicture({ format }: { format: FormatId }) {
  const pools = (x: number) => (
    <g>
      {[0, 1, 2].map((index) => (
        <rect key={index} x={x} y={6 + index * 18} width="26" height="14" rx="3" fill="none" stroke="currentColor" strokeWidth="2" />
      ))}
    </g>
  );
  const tree = (x: number) => (
    <g fill="none" stroke="currentColor" strokeWidth="2">
      <path d={`M${x} 10 h10 v10 h10 M${x} 30 h10 v-10 M${x} 40 h10 v10 h10 M${x} 60 h10 v-10 M${x + 20} 20 h8 v15 h10 M${x + 20} 50 h8 v-15`} />
    </g>
  );
  const arrow = <path d="M36 35 h14 m-5 -5 l5 5 l-5 5" fill="none" stroke="currentColor" strokeWidth="2" />;
  return (
    <svg viewBox="0 0 110 70" className="h-14 w-24 shrink-0 text-soft" aria-hidden="true">
      {(format === "poolsOnly" || format === "poolsThenElimination" || format === "poolsThenFinalPool") && pools(format === "poolsOnly" ? 40 : 4)}
      {format === "poolsThenElimination" && arrow}
      {format === "poolsThenElimination" && tree(56)}
      {format === "eliminationOnly" && tree(34)}
      {format === "roundRobin" && <rect x="30" y="8" width="50" height="54" rx="4" fill="none" stroke="currentColor" strokeWidth="2" />}
      {format === "poolsThenFinalPool" && arrow}
      {format === "poolsThenFinalPool" && <rect x="58" y="20" width="34" height="30" rx="4" fill="none" stroke="currentColor" strokeWidth="3" />}
    </svg>
  );
}
