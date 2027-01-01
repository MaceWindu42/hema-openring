"use client";

// After saving: what was saved, which divisions still use the old rules, and
// what to do next.
import { useState } from "react";
import { ApiError, api } from "@/lib/client/api";
import type { SavedRuleSet } from "@/lib/server/desk";
import { Button, ButtonLink, Card, PageHeader } from "../ui/parts";
import { Tick } from "./ruleset-fields";

// "preticked" is for a change to your own rules, where the divisions using
// them almost always want the change. A copy is often for another weapon.
export function RuleSetSaved({ saved, preticked }: { saved: SavedRuleSet; preticked: boolean }) {
  const [divisions, setDivisions] = useState(saved.divisions);
  const free = divisions.filter((division) => division.started === 0);
  const [ticked, setTicked] = useState<string[]>(preticked ? free.map((division) => division.id) : []);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ tone: "good" | "warn"; text: string } | null>(null);

  const use = async () => {
    setBusy(true);
    setNote(null);
    const done: string[] = [];
    try {
      for (const id of ticked) {
        await api("/api/desk", { body: { action: "setDivisionRuleSet", eventId: id, ruleSetId: saved.id }, heavy: true });
        done.push(id);
      }
    } catch (failure) {
      setNote({ tone: "warn", text: failure instanceof ApiError ? failure.message : "That did not work. Try again." });
    }
    if (done.length > 0) {
      const names = divisions.filter((division) => done.includes(division.id)).map((division) => division.name);
      if (done.length === ticked.length) setNote({ tone: "good", text: `Done. ${names.join(", ")} now ${done.length === 1 ? "uses" : "use"} the new rules.` });
      setDivisions((now) => now.filter((division) => !done.includes(division.id)));
      setTicked((now) => now.filter((id) => !done.includes(id)));
    }
    setBusy(false);
  };

  return (
    <div className="flex flex-col gap-5" data-rules-saved={saved.id}>
      <PageHeader title="Saved" description={`${saved.name}, version ${saved.version}. Matches already started keep the rules they used.`} />
      {note && (
        <p className={`notice ${note.tone === "good" ? "notice-good" : "notice-warn"}`} role={note.tone === "good" ? "status" : "alert"}>
          {note.text}
        </p>
      )}
      {divisions.length > 0 && (
        <Card title="These divisions still use the old rules" description="Tick the ones that should use the new rules from now on.">
          <div className="flex flex-col gap-2">
            {divisions.map((division) =>
              division.started === 0 ? (
                <Tick
                  key={division.id}
                  checked={ticked.includes(division.id)}
                  onChange={(on) => setTicked((now) => (on ? [...now, division.id] : now.filter((id) => id !== division.id)))}
                  label={division.name}
                />
              ) : (
                <p key={division.id} className="rounded-xl border border-line p-3 text-base">
                  <span className="font-semibold">{division.name}</span>: matches have started, so it keeps the old rules. To change its
                  matches still waiting, open the division.{" "}
                  <a className="inline-flex min-h-12 items-center underline" href={`/desk/division/${division.id}`}>
                    Open {division.name}
                  </a>
                </p>
              ),
            )}
            {free.length > 0 && (
              <Button variant="primary" className="self-start" disabled={busy || ticked.length === 0} onClick={use} data-use-rules>
                Use the new rules in these divisions
              </Button>
            )}
          </div>
        </Card>
      )}
      <div className="flex flex-wrap gap-2">
        <ButtonLink variant={divisions.length === 0 ? "primary" : "secondary"} href="/desk/divisions/new">
          Add a division
        </ButtonLink>
        <ButtonLink href={`/desk/rulesets/${saved.id}`} data-read-saved>
          Read or print the rules
        </ButtonLink>
        <ButtonLink variant="quiet" href="/desk/settings?tab=rules">
          All rule sets
        </ButtonLink>
      </div>
    </div>
  );
}
