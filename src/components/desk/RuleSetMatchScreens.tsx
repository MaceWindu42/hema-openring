"use client";

// The rule set editor's screens about the match and the pool: leaving the
// ring and penalties, how a match ends, and how a pool is ranked.
import { changeStep, newItemId, orderWords, presetFor, rankingPresets, stepKind, type StepKind } from "@/lib/scoring/ruleset-edit";
import { listRuleSetSettings } from "@/lib/scoring/ruleset-schema";
import { LAST_RESORTS, RANKING_CRITERIA, criterionInfo, type CriterionId } from "@/lib/tournament/ranking";
import { Button, Disclosure } from "../ui/parts";
import type { ScreenProps } from "./RuleSetHitScreens";
import { Choice, NumberBox, OffOr, Tick, TimeBoxes } from "./ruleset-fields";

const ORDINALS = ["1st", "2nd", "3rd", "4th", "5th", "6th", "7th", "8th", "9th", "10th"];

export function RingScreen({ rules, edit }: ScreenProps) {
  const ringOut = rules.ringOut;
  const modes = [
    { value: "none", title: "Stepping out costs nothing" },
    { value: "opponentScores", title: "The other fighter gets points" },
    { value: "offenderLoses", title: "The fighter who stepped out loses points" },
  ] as const;
  return (
    <>
      <fieldset className="flex flex-col gap-3" data-ring-out>
        <legend className="label">A fighter steps out of the ring</legend>
        {modes.map((mode) => (
          <Choice key={mode.value} name="ringOut" checked={ringOut.mode === mode.value} onChange={() => edit((draft) => void (draft.ringOut.mode = mode.value))} title={mode.title}>
            {mode.value !== "none" && ringOut.mode === mode.value && (
              <NumberBox id="ringPoints" label="Points" max={99} value={ringOut.points} onChange={(value) => edit((draft) => void (draft.ringOut.points = value))} />
            )}
          </Choice>
        ))}
      </fieldset>

      <div className="flex flex-col gap-3">
        <p className="label">Penalties</p>
        <p className="hint -mt-2">Each call moves one step down the list. After the last step, it repeats.</p>
        {rules.penalties.types.map((type, t) => (
          <fieldset key={type.id} className="flex min-w-0 flex-col gap-3 rounded-xl border border-line p-3" data-penalty={t + 1}>
            <legend className="px-1 font-semibold">Penalty {t + 1}</legend>
            <div>
              <label className="label" htmlFor={`penalty${t}`}>
                Words on the button
              </label>
              <input id={`penalty${t}`} className="field max-w-sm" maxLength={60} value={type.label} onChange={(event) => edit((draft) => void (draft.penalties.types[t].label = event.target.value))} />
            </div>
            <ol className="flex flex-col gap-3">
              {type.steps.map((step, s) => {
                const id = `step${t}-${s}`;
                return (
                  <li key={s} className="flex flex-wrap items-end gap-3 border-t border-line pt-3">
                    <p className="w-full font-semibold">{ORDINALS[s]} call</p>
                    <div className="min-w-0">
                      <label className="label" htmlFor={`${id}kind`}>
                        What happens
                      </label>
                      <select
                        id={`${id}kind`}
                        className="field"
                        value={stepKind(step)}
                        onChange={(event) => {
                          const kind = event.target.value as StepKind;
                          edit((draft) => {
                            draft.penalties.types[t].steps[s] = changeStep(step, {
                              effect: kind === "lose" ? "loseMatch" : "none",
                              points: kind === "points" ? step.points || 1 : 0,
                            });
                          });
                        }}
                      >
                        <option value="warning">Warning only</option>
                        <option value="points">Costs points</option>
                        <option value="lose">Loses the match</option>
                      </select>
                    </div>
                    {stepKind(step) === "points" && (
                      <NumberBox
                        id={`${id}points`}
                        label="Points"
                        min={1}
                        max={99}
                        value={step.points}
                        // A 0 here would turn the step into a warning while it is being typed.
                        onChange={(value) => edit((draft) => void (draft.penalties.types[t].steps[s] = changeStep(step, { points: value === 0 ? Number.NaN : value })))}
                      />
                    )}
                    <div className="min-w-0 flex-1 basis-40">
                      <label className="label" htmlFor={`${id}name`}>
                        Called
                      </label>
                      <input id={`${id}name`} className="field" maxLength={60} value={step.label} onChange={(event) => edit((draft) => void (draft.penalties.types[t].steps[s].label = event.target.value))} />
                    </div>
                    {type.steps.length > 1 && (
                      <Button variant="quiet" aria-label={`Remove the ${ORDINALS[s]} call`} onClick={() => edit((draft) => void draft.penalties.types[t].steps.splice(s, 1))}>
                        Remove
                      </Button>
                    )}
                  </li>
                );
              })}
            </ol>
            <div className="flex flex-wrap gap-2">
              <Button
                small
                disabled={type.steps.length >= 10}
                onClick={() => edit((draft) => void draft.penalties.types[t].steps.push({ label: "1 point", points: 1, effect: "none" }))}
              >
                Add a step
              </Button>
              <Button small variant="quiet" onClick={() => edit((draft) => void draft.penalties.types.splice(t, 1))}>
                Remove this penalty
              </Button>
            </div>
          </fieldset>
        ))}
        <Button
          className="self-start"
          disabled={rules.penalties.types.length >= 10}
          onClick={() =>
            edit((draft) => void draft.penalties.types.push({ id: newItemId(draft.penalties.types), label: "Penalty", steps: [{ label: "Warning", points: 0, effect: "none" }] }))
          }
        >
          Add a penalty
        </Button>
      </div>

      {rules.penalties.types.length > 0 && (
        <fieldset className="flex flex-col gap-3">
          <legend className="label">Points lost to a penalty</legend>
          <Choice name="pointsGoTo" checked={rules.penalties.pointsGoTo === "opponent"} onChange={() => edit((draft) => void (draft.penalties.pointsGoTo = "opponent"))} title="Go to the other fighter" />
          <Choice
            name="pointsGoTo"
            checked={rules.penalties.pointsGoTo === "offenderLoses"}
            onChange={() => edit((draft) => void (draft.penalties.pointsGoTo = "offenderLoses"))}
            title="Come off the fighter penalised"
          />
        </fieldset>
      )}

      <Disclosure title="Less common rules">
        <OffOr
          value={rules.minimumScore}
          usual={0}
          onChange={(value) => edit((draft) => void (draft.minimumScore = value))}
          label="Scores have a lowest number"
          hint="Points taken away never push a score below it. Empty box: a score can go below zero."
        >
          {(value) => <NumberBox id="minimumScore" label="Lowest score" min={-999} max={0} value={value} onChange={(next) => edit((draft) => void (draft.minimumScore = next))} />}
        </OffOr>
      </Disclosure>
    </>
  );
}

export function EndScreen({ rules, edit, start }: ScreenProps) {
  const end = rules.end;
  const sudden = rules.suddenDeath;
  const injury = listRuleSetSettings().find((item) => item.key === "injury.winner");
  return (
    <>
      <div className="flex flex-col gap-3" data-end>
        <p className="label">A match ends when the first of these happens</p>
        <OffOr value={end.timeLimitSeconds} usual={start.end.timeLimitSeconds ?? 90} onChange={(value) => edit((draft) => void (draft.end.timeLimitSeconds = value))} label="Time runs out">
          {(value) => <TimeBoxes id="timeLimit" value={value} onChange={(next) => edit((draft) => void (draft.end.timeLimitSeconds = next))} />}
        </OffOr>
        <OffOr value={end.pointsCap} usual={start.end.pointsCap ?? 7} onChange={(value) => edit((draft) => void (draft.end.pointsCap = value))} label="A fighter reaches a number of points">
          {(value) => <NumberBox id="pointsCap" label="Points to win" min={1} value={value} onChange={(next) => edit((draft) => void (draft.end.pointsCap = next))} />}
        </OffOr>
        <OffOr value={end.leadToWin} usual={start.end.leadToWin ?? 5} onChange={(value) => edit((draft) => void (draft.end.leadToWin = value))} label="A fighter gets far enough ahead">
          {(value) => <NumberBox id="leadToWin" label="Points ahead" min={1} value={value} onChange={(next) => edit((draft) => void (draft.end.leadToWin = next))} />}
        </OffOr>
      </div>

      {end.timeLimitSeconds !== null && (
        <>
          <fieldset className="flex flex-col gap-3" data-level-pool>
            <legend className="label">A pool match is level when time runs out</legend>
            <p className="hint -mt-1 mb-1">A pool is a small group where everyone fights everyone.</p>
            <Choice name="tie" checked={rules.tie === "draw"} onChange={() => edit((draft) => void (draft.tie = "draw"))} title="It is a draw" />
            <Choice name="tie" checked={rules.tie === "suddenDeath"} onChange={() => edit((draft) => void (draft.tie = "suddenDeath"))} title="They fight on: the next point wins" />
          </fieldset>
          <fieldset className="flex flex-col gap-3" data-level-bracket>
            <legend className="label">A bracket match is level when time runs out</legend>
            <p className="hint -mt-1 mb-1">A bracket is the knockout part: the loser is out. Someone has to win.</p>
            <Choice name="suddenDeath" checked={sudden.mode === "suddenDeath"} onChange={() => edit((draft) => void (draft.suddenDeath.mode = "suddenDeath"))} title="Sudden death: the first clean hit wins">
              A clean hit is one with no afterblow.
            </Choice>
            <Choice name="suddenDeath" checked={sudden.mode === "none"} onChange={() => edit((draft) => void (draft.suddenDeath.mode = "none"))} title="The referee puts time back">
              They carry on until one fighter is ahead.
            </Choice>
          </fieldset>
        </>
      )}

      <fieldset className="flex flex-col gap-3">
        <legend className="label">The clock</legend>
        <Choice name="clock" checked={rules.clock.mode === "running"} onChange={() => edit((draft) => void (draft.clock.mode = "running"))} title="Runs until the scorekeeper stops it" />
        <Choice name="clock" checked={rules.clock.mode === "stopped"} onChange={() => edit((draft) => void (draft.clock.mode = "stopped"))} title="Stops by itself at each halt">
          A halt is when the referee stops the fencing to make a call.
        </Choice>
      </fieldset>

      <Disclosure title="Less common rules">
        <OffOr
          value={rules.noShow.callSeconds}
          usual={60}
          onChange={(value) => edit((draft) => void (draft.noShow.callSeconds = value))}
          label="Time to appear after the final call"
          hint="A fighter who is not at the ring has this long before the match can be given to the other."
        >
          {(value) => <TimeBoxes id="noShow" value={value} onChange={(next) => edit((draft) => void (draft.noShow.callSeconds = next))} />}
        </OffOr>
        <fieldset className="flex flex-col gap-2">
          <legend className="label text-white">{injury?.label}</legend>
          {injury?.options?.map((option) => (
            <Choice
              key={option.value}
              name="injury"
              checked={rules.injury.winner === option.value}
              onChange={() => edit((draft) => void (draft.injury.winner = option.value as typeof draft.injury.winner))}
              title={option.label}
            >
              {option.description}
            </Choice>
          ))}
        </fieldset>
        {end.timeLimitSeconds !== null && (
          <>
            <div className="rounded-xl border border-line p-3">
              <Tick
                checked={end.overtime !== null}
                onChange={(on) =>
                  edit((draft) => void (draft.end.overtime = on ? { afterSeconds: Math.max(1, Math.floor(((draft.end.timeLimitSeconds ?? 90) * 2) / 3)), mode: "leaderNextPointWins" } : null))
                }
                label="Overtime"
                hint="Late in the match, the fighter in front wins with their next point."
              />
              {end.overtime && (
                <div className="mt-2 pl-9">
                  <p className="label">Starts when the clock reaches</p>
                  <TimeBoxes id="overtime" value={end.overtime.afterSeconds} onChange={(next) => edit((draft) => void (draft.end.overtime = { afterSeconds: next, mode: "leaderNextPointWins" }))} />
                </div>
              )}
            </div>
            {sudden.mode === "suddenDeath" && (
              <>
                <OffOr value={sudden.doublesLimit} usual={3} onChange={(value) => edit((draft) => void (draft.suddenDeath.doublesLimit = value))} label="Doubles allowed in sudden death" hint="After this many, the referee picks the winner.">
                  {(value) => <NumberBox id="sdDoubles" label="Doubles" min={1} max={99} value={value} onChange={(next) => edit((draft) => void (draft.suddenDeath.doublesLimit = next))} />}
                </OffOr>
                <OffOr value={sudden.timeLimitSeconds} usual={60} onChange={(value) => edit((draft) => void (draft.suddenDeath.timeLimitSeconds = value))} label="Sudden death has a time limit" hint="When it runs out, the referee picks the winner.">
                  {(value) => <TimeBoxes id="sdTime" value={value} onChange={(next) => edit((draft) => void (draft.suddenDeath.timeLimitSeconds = next))} />}
                </OffOr>
              </>
            )}
          </>
        )}
      </Disclosure>
    </>
  );
}

export function RankingScreen({ rules, edit, start }: ScreenProps) {
  const ranking = rules.ranking;
  const presets = rankingPresets(start.ranking);
  const chosen = presetFor(ranking.criteria, presets);
  const unused = RANKING_CRITERIA.filter((item) => !ranking.criteria.includes(item.value));
  const move = (index: number, by: number) =>
    edit((draft) => {
      const list = draft.ranking.criteria;
      [list[index], list[index + by]] = [list[index + by], list[index]];
    });
  return (
    <>
      <p className="text-base text-soft">After a pool, fighters are put in order. The first thing that differs decides.</p>
      <fieldset className="flex flex-col gap-3" data-presets>
        <legend className="label">Order to use</legend>
        {presets.map((preset) => (
          <Choice key={preset.id} name="preset" checked={chosen === preset.id} onChange={() => edit((draft) => void (draft.ranking.criteria = [...preset.criteria]))} title={preset.title}>
            By {orderWords(preset.criteria)}.
          </Choice>
        ))}
        {chosen === null && (
          <p className="notice notice-info" role="status">
            Your own order: by {orderWords(ranking.criteria)}.
          </p>
        )}
      </fieldset>
      <Disclosure title="The full list and its order">
        <ol className="flex flex-col gap-2">
          {ranking.criteria.map((id, index) => (
            <li key={id} className="flex flex-wrap items-center gap-2 border-b border-line pb-2">
              <span className="min-w-0 flex-1 basis-48">
                <span className="block font-semibold text-white">
                  {index + 1}. {criterionInfo(id).label}
                </span>
                <span className="block text-sm">{criterionInfo(id).description}</span>
              </span>
              <Button small disabled={index === 0} onClick={() => move(index, -1)} aria-label={`Move ${criterionInfo(id).label} up`}>
                Up
              </Button>
              <Button small disabled={index === ranking.criteria.length - 1} onClick={() => move(index, 1)} aria-label={`Move ${criterionInfo(id).label} down`}>
                Down
              </Button>
              <Button small variant="quiet" onClick={() => edit((draft) => void draft.ranking.criteria.splice(index, 1))} aria-label={`Remove ${criterionInfo(id).label}`}>
                Remove
              </Button>
            </li>
          ))}
        </ol>
        {unused.length > 0 && (
          <div>
            <label className="label" htmlFor="addCriterion">
              Add to the end of the list
            </label>
            <select
              id="addCriterion"
              className="field"
              value=""
              onChange={(event) => {
                const id = event.target.value as CriterionId;
                if (id) edit((draft) => void draft.ranking.criteria.push(id));
              }}
            >
              <option value="">Choose one</option>
              {unused.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>
        )}
        {ranking.criteria.includes("matchPoints") && (
          <div className="flex flex-wrap gap-3">
            {(["win", "draw", "loss"] as const).map((result) => (
              <NumberBox
                key={result}
                id={`match${result}`}
                label={`Match points for a ${result}`}
                max={99}
                value={ranking.matchPoints[result]}
                onChange={(value) => edit((draft) => void (draft.ranking.matchPoints[result] = value))}
              />
            ))}
          </div>
        )}
        <Tick
          checked={ranking.average}
          onChange={(on) => edit((draft) => void (draft.ranking.average = on))}
          label="Average by matches fought"
          hint="Turn this on when pools are not all the same size."
        />
        <fieldset className="flex flex-col gap-2">
          <legend className="label text-white">If fighters are still level</legend>
          {LAST_RESORTS.map((last) => (
            <Choice key={last.value} name="lastResort" checked={ranking.lastResort === last.value} onChange={() => edit((draft) => void (draft.ranking.lastResort = last.value))} title={last.label}>
              {last.description}
            </Choice>
          ))}
        </fieldset>
      </Disclosure>
    </>
  );
}
