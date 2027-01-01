"use client";

// The rule set editor's screens about hits: the name, what a hit scores, and
// what happens when both fighters are hit.
import { useState } from "react";
import { RECORDING_WORDS } from "@/lib/scoring/recording-words";
import { comparesHits, countingOrder, newItemId, rankByPoints } from "@/lib/scoring/ruleset-edit";
import type { RuleSet } from "@/lib/scoring/ruleset-schema";
import { weaponOf } from "@/lib/weapon-rules";
import { Button, Disclosure } from "../ui/parts";
import { Choice, NumberBox, OffOr, Tick } from "./ruleset-fields";

export interface ScreenProps {
  rules: RuleSet;
  // Changes a copy of the draft.
  edit: (change: (draft: RuleSet) => void) => void;
  // The rules the editor started from.
  start: RuleSet;
}

export function NameScreen({ rules, edit }: ScreenProps) {
  return (
    <>
      <div>
        <label className="label" htmlFor="rulesName">
          Name
        </label>
        <input id="rulesName" className="field" value={rules.name} maxLength={80} onChange={(event) => edit((draft) => void (draft.name = event.target.value))} aria-describedby="rulesNameHint" data-rules-name />
        <p id="rulesNameHint" className="hint">
          Say the weapon, for example &quot;Our sabre rules&quot;. When you add a division, rules for the weapon in its name are picked for you.
        </p>
        {rules.name.trim() !== "" && weaponOf(rules.name) === null && (
          <p className="notice notice-info mt-2" role="status">
            This name does not say a weapon. You can keep it, but you will have to pick these rules by hand.
          </p>
        )}
      </div>
      <div>
        <label className="label" htmlFor="rulesAbout">
          A sentence about these rules
        </label>
        <textarea id="rulesAbout" className="field min-h-24" rows={3} maxLength={600} value={rules.description} onChange={(event) => edit((draft) => void (draft.description = event.target.value))} />
        <p className="hint">Shown to organisers when they choose rules. You can leave it empty.</p>
      </div>
    </>
  );
}

// The places of one group, as chips that can be taken off, and a box to add.
function Places({ rules, edit, group }: Pick<ScreenProps, "rules" | "edit"> & { group: string }) {
  const [typed, setTyped] = useState("");
  const targets = rules.targets.filter((target) => target.category === group);
  const add = () => {
    const label = typed.trim();
    if (!label) return;
    edit((draft) => void draft.targets.push({ id: newItemId(draft.targets), label, phrase: label, category: group }));
    setTyped("");
  };
  return (
    <div className="flex flex-col gap-2">
      <p className="label">Places on the body in this group</p>
      {targets.length > 0 ? (
        <ul className="flex flex-wrap gap-2">
          {targets.map((target) => (
            <li key={target.id}>
              <button
                type="button"
                className="btn btn-small"
                aria-label={`Remove ${target.label}`}
                onClick={() => edit((draft) => void (draft.targets = draft.targets.filter((item) => item.id !== target.id)))}
                data-target-chip={target.label}
              >
                {target.label}
                <span aria-hidden="true" className="ml-2 text-xl leading-none">
                  ×
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-base text-soft">None. The scorekeeper just taps the group.</p>
      )}
      <div className="flex flex-wrap gap-2">
        <input
          className="field min-w-0 max-w-xs flex-1"
          aria-label="New place on the body"
          placeholder="Such as Hands"
          maxLength={60}
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            event.preventDefault();
            add();
          }}
          data-new-target
        />
        <Button onClick={add} disabled={typed.trim() === "" || rules.targets.length >= 40} data-add-target>
          Add
        </Button>
      </div>
    </div>
  );
}

export function HitsScreen({ rules, edit }: ScreenProps) {
  const removeGroup = (id: string, label: string) => {
    if (!window.confirm(`Remove ${label || "this group"} and its places on the body?`)) return;
    edit((draft) => {
      draft.categories = draft.categories.filter((item) => item.id !== id);
      draft.targets = draft.targets.filter((item) => item.category !== id);
    });
  };
  return (
    <>
      <p className="text-base text-soft">Hits come in groups worth the same. The scorekeeper taps a button for each hit.</p>
      {rules.categories.map((group, index) => (
        <fieldset key={group.id} className="flex min-w-0 flex-col gap-3 rounded-xl border border-line p-3 sm:p-4" data-group={index + 1}>
          <legend className="px-1 font-semibold">Group {index + 1}</legend>
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-0 flex-1 basis-48">
              <label className="label" htmlFor={`group${index}`}>
                Words on the button
              </label>
              <input id={`group${index}`} className="field" maxLength={60} value={group.label} onChange={(event) => edit((draft) => void (draft.categories[index].label = event.target.value))} />
            </div>
            <NumberBox key={group.id} id={`points${index}`} label="Points" max={99} value={group.points} onChange={(value) => edit((draft) => void (draft.categories[index].points = value))} />
          </div>
          <Places rules={rules} edit={edit} group={group.id} />
          {rules.categories.length > 1 && (
            <Button small variant="quiet" className="self-start" onClick={() => removeGroup(group.id, group.label)}>
              Remove this group
            </Button>
          )}
        </fieldset>
      ))}
      <Button
        className="self-start"
        disabled={rules.categories.length >= 12}
        onClick={() =>
          edit((draft) => void draft.categories.push({ id: newItemId(draft.categories), label: "", phrase: "", points: 1, priority: 1, afterblow: true }))
        }
        data-add-group
      >
        Add a group
      </Button>
      <Disclosure title="Less common rules">
        <p className="label text-white">Extras on a hit</p>
        <p>Points added to or taken off a hit, such as a bonus for good control. Most rules have none.</p>
        {rules.modifiers.map((extra, index) => (
          <div key={extra.id} className="flex flex-wrap items-end gap-3">
            <div className="min-w-0 flex-1 basis-48">
              <label className="label" htmlFor={`extra${index}`}>
                Words on the button
              </label>
              <input id={`extra${index}`} className="field" maxLength={60} value={extra.label} onChange={(event) => edit((draft) => void (draft.modifiers[index].label = event.target.value))} />
            </div>
            <NumberBox id={`extraPoints${index}`} label="Points" min={-99} max={99} value={extra.points} onChange={(value) => edit((draft) => void (draft.modifiers[index].points = value))} />
            <Button variant="quiet" onClick={() => edit((draft) => void draft.modifiers.splice(index, 1))}>
              Remove
            </Button>
          </div>
        ))}
        <Button
          small
          className="self-start"
          disabled={rules.modifiers.length >= 8}
          onClick={() => edit((draft) => void draft.modifiers.push({ id: newItemId(draft.modifiers), label: "", phrase: "", points: 1 }))}
        >
          Add an extra
        </Button>
        <fieldset className="mt-3 flex flex-col gap-2">
          <legend className="label text-white">What the scorekeeper records for a hit</legend>
          <p>The points are the same whichever you choose. A division can choose its own.</p>
          {RECORDING_WORDS.map((words) => (
            <Choice key={words.level} name="recording" checked={rules.recording.level === words.level} onChange={() => edit((draft) => void (draft.recording.level = words.level))} title={words.label}>
              {words.explain}
            </Choice>
          ))}
        </fieldset>
      </Disclosure>
    </>
  );
}

// The two numbers a comparison needs.
function ComparedNumbers({ rules, edit, part }: Pick<ScreenProps, "rules" | "edit"> & { part: "afterblow" | "doubles" }) {
  return (
    <div className="flex flex-wrap gap-3 pt-1">
      <NumberBox
        id={`${part}Higher`}
        label="Better hit scores"
        max={99}
        value={rules[part].higherPriorityPoints}
        onChange={(value) => edit((draft) => void (draft[part].higherPriorityPoints = value))}
      />
      <NumberBox
        id={`${part}Equal`}
        label="If level, each scores"
        max={99}
        value={rules[part].equalPriorityPoints}
        onChange={(value) => edit((draft) => void (draft[part].equalPriorityPoints = value))}
      />
    </div>
  );
}

export function BothScreen({ rules, edit }: ScreenProps) {
  const { afterblow, doubles } = rules;
  const afterblowIs = (mode: RuleSet["afterblow"]["mode"]) =>
    edit((draft) => {
      draft.afterblow.mode = mode;
      if (mode === "priority") draft.categories = rankByPoints(draft.categories);
    });
  const doublesIs = (mode: RuleSet["doubles"]["mode"]) =>
    edit((draft) => {
      draft.doubles.mode = mode;
      if (mode === "priority") draft.categories = rankByPoints(draft.categories);
    });
  return (
    <>
      <fieldset className="flex flex-col gap-3" data-afterblow>
        <legend className="label">Afterblow: the fighter who was hit strikes back straight away</legend>
        <Choice name="afterblow" checked={afterblow.mode === "none"} onChange={() => afterblowIs("none")} title="Only the first hit counts" />
        <Choice name="afterblow" checked={afterblow.mode === "deduct"} onChange={() => afterblowIs("deduct")} title="The first hit scores, less some points">
          {afterblow.mode === "deduct" && (
            <NumberBox id="deductPoints" label="Points taken off" max={99} value={afterblow.deductPoints} onChange={(value) => edit((draft) => void (draft.afterblow.deductPoints = value))} />
          )}
        </Choice>
        <Choice name="afterblow" checked={afterblow.mode === "full"} onChange={() => afterblowIs("full")} title="Both fighters score their own hit" />
        <Choice name="afterblow" checked={afterblow.mode === "priority"} onChange={() => afterblowIs("priority")} title="Only the better hit scores">
          {afterblow.mode === "priority" && <ComparedNumbers rules={rules} edit={edit} part="afterblow" />}
        </Choice>
      </fieldset>
      {afterblow.mode !== "none" && (
        <fieldset data-answered>
          <legend className="label">Which hits can be answered by an afterblow</legend>
          <p className="hint -mt-1 mb-1">Leave a box empty when the hit ends things, such as a disarm.</p>
          {rules.categories.map((group, index) => (
            <Tick key={group.id} checked={group.afterblow} onChange={(on) => edit((draft) => void (draft.categories[index].afterblow = on))} label={group.label || `Group ${index + 1}`} />
          ))}
        </fieldset>
      )}
      <fieldset className="flex flex-col gap-3" data-doubles>
        <legend className="label">Double: both fighters hit at the same moment</legend>
        <Choice name="doubles" checked={doubles.mode === "none"} onChange={() => doublesIs("none")} title="Nobody scores" />
        <Choice name="doubles" checked={doubles.mode === "priority"} onChange={() => doublesIs("priority")} title="Only the better hit scores">
          {doubles.mode === "priority" && <ComparedNumbers rules={rules} edit={edit} part="doubles" />}
        </Choice>
      </fieldset>
      {comparesHits(rules) && (
        <fieldset className="flex flex-col gap-3 rounded-xl border border-line p-3" data-counting>
          <legend className="px-1 font-semibold">Which hits count for more?</legend>
          <p className="text-base text-soft">Give each group a number. The higher number is the better hit. The same number means they are level.</p>
          {rules.categories.map((group, index) => (
            <div key={group.id} className="flex flex-wrap items-center justify-between gap-2">
              <label className="font-semibold" htmlFor={`counts${index}`}>
                {group.label || `Group ${index + 1}`}
              </label>
              <select id={`counts${index}`} className="field w-24" value={group.priority} onChange={(event) => edit((draft) => void (draft.categories[index].priority = Number(event.target.value)))}>
                {[...new Set([group.priority, 1, 2, 3, 4, 5, 6, 7, 8, 9])]
                  .sort((a, b) => a - b)
                  .map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
              </select>
            </div>
          ))}
          <p className="text-base" role="status">
            {countingOrder(rules.categories)}
          </p>
        </fieldset>
      )}
      <Disclosure title="Less common rules">
        <OffOr
          value={doubles.limit}
          usual={3}
          onChange={(value) => edit((draft) => void (draft.doubles.limit = value))}
          label="Doubles limit"
          hint="After this many doubles in one match, both fighters lose it."
        >
          {(value) => <NumberBox id="doublesLimit" label="Doubles" min={1} max={99} value={value} onChange={(next) => edit((draft) => void (draft.doubles.limit = next))} />}
        </OffOr>
      </Disclosure>
    </>
  );
}
