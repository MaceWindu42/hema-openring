"use client";

// The desk's "Colours and logos" section: what the two corners are called
// and their colours, the event's logo, a division's own corners and logo,
// and saved looks to reuse.
import { useRef, useState } from "react";
import { CORNER_NAME_MAX, CORNER_PRESETS, cornerWarnings, lookStyle, normaliseColour, type Corners, type Look } from "@/lib/look";
import type { DeskData } from "@/lib/server/desk";
import { Logo } from "../Logo";
import { HowThisWorks } from "../ui/parts";

type Act = (body: Record<string, unknown>, options?: { confirm?: string }) => Promise<boolean>;

interface Props {
  data: DeskData;
  act: Act;
  busy: boolean;
}

export function Looks({ data, act, busy }: Props) {
  const { looks } = data;
  return (
    <section className="card" data-looks>
      <h2 className="text-xl font-bold">Colours and logos</h2>
      <p className="mt-1 text-base text-soft">What the two corners are called, their colours, and a logo, for every screen.</p>
      <div className="mt-3">
        <HowThisWorks>
          <p>
            They show on the scorekeeper, the scoreboards, the overview, the live page and the results file. Scores are kept the same way
            whatever the corners are called. A division can have its own corners and logo: anything it does not set comes from the event.
          </p>
        </HowThisWorks>
      </div>

      <h3 className="mt-6 text-xl font-bold">The event</h3>
      <div className="mt-3 flex flex-col gap-4">
        <CornerEditor key={lookKey(looks.event)} corners={looks.event} busy={busy} onSave={(corners) => act({ action: "setCorners", divisionId: null, corners })} />
        <LogoEditor
          label="Event logo"
          logo={looks.event.logo}
          busy={busy}
          act={act}
          divisionId={null}
          emptyText="No logo yet."
          removeLabel="Remove the logo"
        />
        <SaveLook act={act} busy={busy} divisionId={null} what="the event's" />
      </div>

      {looks.divisions.length > 0 && (
        <>
          <h3 className="mt-8 text-xl font-bold">Divisions</h3>
          <ul className="mt-3 flex flex-col gap-3">
            {looks.divisions.map((division) => (
              <li key={division.id}>
                <DivisionLook division={division} eventLook={looks.event} act={act} busy={busy} />
              </li>
            ))}
          </ul>
        </>
      )}

      <SavedLooks data={data} act={act} busy={busy} />
    </section>
  );
}

// Changes whenever the saved look changes, so an editor starts again from
// what was saved.
const lookKey = (look: Look) => `${look.red.name}|${look.red.colour}|${look.blue.name}|${look.blue.colour}`;

// Two coloured blocks that show what a scoreboard will look like.
function Swatches({ look, small = false }: { look: Corners; small?: boolean }) {
  return (
    <div className={`grid grid-cols-2 gap-2 ${small ? "w-40 shrink-0" : ""}`} style={lookStyle(look)} aria-hidden={small}>
      {(["red", "blue"] as const).map((side) => (
        <div key={side} className={`corner-${side} min-w-0 rounded-lg ${small ? "px-2 py-1" : "px-3 py-2"}`}>
          <p className="truncate text-sm font-bold uppercase tracking-wide" title={look[side].name}>
            {look[side].name}
          </p>
          {!small && (
            <>
              <p className="break-words text-lg font-bold leading-tight">{side === "red" ? "Aldous Venn" : "Marit Solberg"}</p>
              <p className="digits text-4xl font-black leading-none">{side === "red" ? 3 : 1}</p>
            </>
          )}
        </div>
      ))}
    </div>
  );
}

function CornerEditor({ corners, busy, onSave, idPrefix = "event" }: { corners: Corners; busy: boolean; onSave: (corners: Corners) => void; idPrefix?: string }) {
  const [draft, setDraft] = useState<Corners>({ red: { ...corners.red }, blue: { ...corners.blue } });
  const warnings = cornerWarnings({
    red: { name: draft.red.name.trim() || "The first corner", colour: normaliseColour(draft.red.colour) ?? "#000000" },
    blue: { name: draft.blue.name.trim() || "The second corner", colour: normaliseColour(draft.blue.colour) ?? "#000000" },
  });
  const changed = lookKey({ ...draft, logo: null }) !== lookKey({ ...corners, logo: null });
  const set = (side: "red" | "blue", field: "name" | "colour", value: string) => setDraft({ ...draft, [side]: { ...draft[side], [field]: value } });

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-line p-3">
      <div>
        <p className="label">Ready-made pairs</p>
        <p className="hint mt-0 mb-2">Each pair reads on a TV across a hall and stays easy to tell apart for people who are colour blind.</p>
        <div className="flex flex-wrap gap-2">
          {CORNER_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              className="btn btn-small gap-2"
              data-preset={preset.id}
              onClick={() => setDraft({ red: { ...preset.corners.red }, blue: { ...preset.corners.blue } })}
            >
              <span className="flex gap-1" style={lookStyle(preset.corners)} aria-hidden="true">
                <span className="dot-red block h-5 w-5 rounded-full" />
                <span className="dot-blue block h-5 w-5 rounded-full" />
              </span>
              {preset.label}
            </button>
          ))}
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {(["red", "blue"] as const).map((side) => (
          <div key={side} className="flex flex-col gap-1">
            <label className="label" htmlFor={`${idPrefix}-${side}-name`}>
              {side === "red" ? "First corner" : "Second corner"}
            </label>
            <div className="flex gap-2">
              <input
                id={`${idPrefix}-${side}-name`}
                className="field min-w-0 flex-1"
                value={draft[side].name}
                maxLength={CORNER_NAME_MAX}
                onChange={(event) => set(side, "name", event.target.value)}
                aria-describedby={`${idPrefix}-corner-hint`}
              />
              <input
                type="color"
                className="h-12 w-16 shrink-0 cursor-pointer rounded-xl border-2 border-line bg-ink p-1"
                value={normaliseColour(draft[side].colour) ?? "#000000"}
                onChange={(event) => set(side, "colour", event.target.value)}
                aria-label={`Colour of the ${side === "red" ? "first" : "second"} corner`}
                data-colour={side}
              />
            </div>
          </div>
        ))}
      </div>
      <p className="hint mt-0" id={`${idPrefix}-corner-hint`}>
        The first corner is the one listed first in every match (red, until you change it). Writing on each colour is made white or
        black, whichever reads better.
      </p>
      <Swatches look={draft} />
      {warnings.length > 0 && (
        <div className="notice notice-warn" role="status">
          {warnings.map((warning) => (
            <p key={warning}>{warning}</p>
          ))}
          <p className="mt-1 text-sm text-soft">You can still save these. Check them on a scoreboard first.</p>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-primary" disabled={busy || !changed} onClick={() => onSave(draft)}>
          Save the corners
        </button>
        {changed && (
          <button type="button" className="btn" disabled={busy} onClick={() => setDraft({ red: { ...corners.red }, blue: { ...corners.blue } })}>
            Put back what is saved
          </button>
        )}
      </div>
    </div>
  );
}

// Reads a chosen file as base64, for sending to the desk.
async function base64Of(file: File): Promise<string> {
  const url = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
  return url.slice(url.indexOf(",") + 1);
}

function LogoEditor({
  label,
  logo,
  busy,
  act,
  divisionId,
  emptyText,
  removeLabel,
  canRemove = logo !== null,
}: {
  label: string;
  logo: string | null;
  busy: boolean;
  act: Act;
  divisionId: string | null;
  emptyText: string;
  removeLabel: string;
  canRemove?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const upload = async (file: File | undefined) => {
    if (!file) return;
    await act({ action: "uploadLogo", divisionId, fileName: file.name, data: await base64Of(file) });
    if (input.current) input.current.value = "";
  };
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line p-3">
      <div className="flex h-20 w-28 shrink-0 items-center justify-center rounded-lg bg-ink">
        {logo ? <Logo src={logo} className="max-h-16 max-w-24" /> : <span className="px-2 text-center text-sm text-soft">{emptyText}</span>}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <p className="font-semibold">{label}</p>
        <p className="hint mt-0">A PNG, JPEG, WebP or SVG file up to 1 MB. A square or wide picture works best. It is kept in the data file, so it shows with no internet.</p>
        <div className="flex flex-wrap gap-2">
          <label className={`btn btn-small cursor-pointer ${busy ? "opacity-40" : ""}`}>
            {logo ? "Choose another picture" : "Choose a picture"}
            <input
              ref={input}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/svg+xml,.png,.jpg,.jpeg,.webp,.svg"
              className="sr-only"
              disabled={busy}
              data-logo-input={divisionId ?? "event"}
              onChange={(event) => upload(event.target.files?.[0])}
            />
          </label>
          {canRemove && (
            <button type="button" className="btn btn-small" disabled={busy} onClick={() => act({ action: "removeLogo", divisionId })}>
              {removeLabel}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function SaveLook({ act, busy, divisionId, what }: { act: Act; busy: boolean; divisionId: string | null; what: string }) {
  const [name, setName] = useState("");
  const id = `save-look-${divisionId ?? "event"}`;
  return (
    <form
      className="flex flex-col gap-2 sm:flex-row sm:items-end"
      onSubmit={async (event) => {
        event.preventDefault();
        if (await act({ action: "saveLook", divisionId, name })) setName("");
      }}
    >
      <div className="min-w-0 flex-1">
        <label className="label" htmlFor={id}>
          Save {what} look to use again
        </label>
        <input id={id} className="field" value={name} placeholder="Club open look" maxLength={60} onChange={(event) => setName(event.target.value)} />
      </div>
      <button type="submit" className="btn" disabled={busy || !name.trim()}>
        Save the look
      </button>
    </form>
  );
}

function DivisionLook({ division, eventLook, act, busy }: { division: DeskData["looks"]["divisions"][number]; eventLook: Look; act: Act; busy: boolean }) {
  const [editing, setEditing] = useState(false);
  const own = division.ownCorners;
  return (
    <details className="group rounded-xl border border-line p-3" data-division-look={division.id}>
      <summary className="flex min-h-12 cursor-pointer list-none flex-wrap items-center gap-3 py-1 [&::-webkit-details-marker]:hidden">
        {division.look.logo && <Logo src={division.look.logo} className="h-10 max-w-16" />}
        <span className="min-w-0 flex-1 basis-48">
          <span className="block font-semibold">{division.name}</span>
          <span className="block text-sm text-soft">
            {own ? `Own corners: ${division.look.red.name} and ${division.look.blue.name}` : "The event's corners"}.{" "}
            {division.ownLogo ? "Own logo." : division.look.logo ? "The event's logo." : "No logo."}
          </span>
        </span>
        <Swatches look={division.look} small />
        <span className="shrink-0 text-2xl leading-none text-soft transition-transform group-open:rotate-45" aria-hidden="true">
          +
        </span>
      </summary>
      <div className="mt-3 flex flex-col gap-3">
        {own || editing ? (
          <>
            <CornerEditor
              key={lookKey(division.look)}
              corners={division.look}
              busy={busy}
              idPrefix={`division-${division.id}`}
              onSave={async (corners) => {
                if (await act({ action: "setCorners", divisionId: division.id, corners })) setEditing(false);
              }}
            />
            {own ? (
              <button type="button" className="btn self-start" disabled={busy} onClick={() => act({ action: "setCorners", divisionId: division.id, corners: null })}>
                Use the event&apos;s corners again
              </button>
            ) : (
              <button type="button" className="btn self-start" onClick={() => setEditing(false)}>
                Keep the event&apos;s corners
              </button>
            )}
          </>
        ) : (
          <button type="button" className="btn self-start" onClick={() => setEditing(true)}>
            Give {division.name} its own corners
          </button>
        )}
        <LogoEditor
          label={`Logo for ${division.name}`}
          logo={division.ownLogo ? division.look.logo : null}
          busy={busy}
          act={act}
          divisionId={division.id}
          emptyText={eventLook.logo ? "Uses the event's logo" : "No logo"}
          removeLabel="Use the event's logo"
        />
        <SaveLook act={act} busy={busy} divisionId={division.id} what={`${division.name}'s`} />
      </div>
    </details>
  );
}

function SavedLooks({ data, act, busy }: Props) {
  const saved = data.looks.saved;
  const fileInput = useRef<HTMLInputElement>(null);
  const importFile = async (file: File | undefined) => {
    if (!file) return;
    await act({ action: "importLook", file: await file.text() });
    if (fileInput.current) fileInput.current.value = "";
  };
  return (
    <>
      <h3 className="mt-8 text-xl font-bold">Saved looks</h3>
      <p className="mt-1 text-base text-soft">
        A look is a pair of corners and a logo, saved under a name. Putting one on the event or a division replaces its corners and
        logo. Changing or deleting a saved look later changes nothing that already uses it.
      </p>
      {saved.length === 0 && <p className="mt-2 text-base text-soft">No saved looks yet. Save one from the event or a division above, or import a look file.</p>}
      <ul className="mt-3 flex flex-col gap-3">
        {saved.map((look) => (
          <li key={look.id}>
            <SavedLook look={look} data={data} act={act} busy={busy} />
          </li>
        ))}
      </ul>
      <label className={`btn mt-4 cursor-pointer ${busy ? "opacity-40" : ""}`}>
        Import a look file
        <input ref={fileInput} type="file" accept=".json,application/json" className="sr-only" disabled={busy} onChange={(event) => importFile(event.target.files?.[0])} />
      </label>
    </>
  );
}

function SavedLook({ look, data, act, busy }: { look: DeskData["looks"]["saved"][number] } & Props) {
  const [target, setTarget] = useState("event");
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(look.name);
  const where = target === "event" ? "the event" : (data.looks.divisions.find((division) => division.id === target)?.name ?? "the division");
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-line p-3" data-saved-look={look.name}>
      <div className="flex flex-wrap items-center gap-3">
        {look.look.logo && <Logo src={look.look.logo} className="h-10 max-w-16" />}
        <p className="min-w-0 flex-1 basis-48 font-semibold">
          {look.name}
          <span className="block text-sm font-normal text-soft">
            {look.look.red.name} and {look.look.blue.name}. {look.look.logo ? "With a logo." : "No logo."}
          </span>
        </p>
        <Swatches look={look.look} small />
      </div>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
        <div className="min-w-0 flex-1">
          <label className="label" htmlFor={`apply-${look.id}`}>
            Use this look for
          </label>
          <select id={`apply-${look.id}`} className="field" value={target} onChange={(event) => setTarget(event.target.value)}>
            <option value="event">The event</option>
            {data.looks.divisions.map((division) => (
              <option key={division.id} value={division.id}>
                {division.name}
              </option>
            ))}
          </select>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          disabled={busy}
          onClick={() =>
            act(
              { action: "applyLook", lookId: look.id, divisionId: target === "event" ? null : target },
              { confirm: `Put ${look.name} on ${where}? Its corners and logo are replaced.` },
            )
          }
        >
          Use it
        </button>
      </div>
      {renaming ? (
        <form
          className="flex flex-col gap-2 sm:flex-row sm:items-end"
          onSubmit={async (event) => {
            event.preventDefault();
            if (await act({ action: "renameLook", lookId: look.id, name })) setRenaming(false);
          }}
        >
          <div className="min-w-0 flex-1">
            <label className="label" htmlFor={`rename-${look.id}`}>
              New name
            </label>
            <input id={`rename-${look.id}`} className="field" value={name} maxLength={60} onChange={(event) => setName(event.target.value)} />
          </div>
          <button type="submit" className="btn" disabled={busy || !name.trim()}>
            Save the name
          </button>
          <button type="button" className="btn" onClick={() => setRenaming(false)}>
            Cancel
          </button>
        </form>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-small" onClick={() => setRenaming(true)}>
            Rename
          </button>
          <a className="btn btn-small" href={`/api/desk/looks/${look.id}`}>
            Export
          </a>
          <button
            type="button"
            className="btn btn-small btn-danger"
            disabled={busy}
            onClick={() => act({ action: "deleteLook", lookId: look.id }, { confirm: `Delete the saved look ${look.name}? Nothing that already uses it changes.` })}
          >
            Delete
          </button>
        </div>
      )}
    </div>
  );
}
