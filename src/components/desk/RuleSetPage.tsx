// "Read this rule set": a rule set explained in plain words from its
// settings, for organisers, referees and the ring table, with a clean
// printed copy. And two rule sets side by side, showing what differs.
//
// Both are drawn on the server: they only show. Changing rules is done in
// RuleSetEditor.tsx.
import type { CompareRow, ExplainSection } from "@/lib/scoring/explain";
import { PrintButton } from "../ui/PrintButton";
import { Badge, ButtonLink, Card, Disclosure, PageHeader } from "../ui/parts";
import { DeskShell } from "./DeskShell";

export interface RuleSetSummary {
  id: string;
  name: string;
  version: number;
  builtIn: boolean;
  sourceUrl: string;
}

interface Frame {
  eventName: string;
  logo: string | null;
  organiser: string;
}

export function RuleSetPage({
  frame,
  rules,
  sections,
  divisions,
  others,
}: {
  frame: Frame;
  rules: RuleSetSummary;
  sections: ExplainSection[];
  // Divisions using this version of the rule set.
  divisions: { id: string; name: string }[];
  // Every other rule set, for comparing.
  others: RuleSetSummary[];
}) {
  const title = `${rules.name}, version ${rules.version}`;
  return (
    <DeskShell page="settings" eventName={frame.eventName} logo={frame.logo} organiser={frame.organiser} crumb={rules.name}>
      <div className="rule-sheet flex flex-col gap-5" data-rule-sheet>
        <PageHeader
          title={title}
          description="This rule set in plain words, worked out from its settings. Print it for the ring table."
          actions={
            <span className="flex flex-wrap gap-2 print:hidden">
              <ButtonLink variant="primary" href={`/desk/rulesets/${rules.id}/change`} data-change-rules={rules.id}>
                {rules.builtIn ? "Make your own from this" : "Change these rules"}
              </ButtonLink>
              <PrintButton />
            </span>
          }
        />
        <p className="hidden text-base print:block">Printed from the {frame.eventName} organiser desk.</p>
        <div className="flex flex-wrap items-center gap-2">
          {rules.builtIn && <Badge>Comes with the app</Badge>}
          {divisions.length > 0 ? (
            <Badge tone="good">Used by {divisions.map((division) => division.name).join(", ")}</Badge>
          ) : (
            <Badge>Not used by any division</Badge>
          )}
        </div>

        {sections.map((section) => (
          <Card key={section.id} title={section.title} className="rule-section" data-rule-section={section.id}>
            <ul className="flex flex-col gap-2 text-base leading-relaxed">
              {section.lines.map((line) => (
                <li key={line.key} data-rule-line={line.key}>
                  {line.text}
                </li>
              ))}
              {section.id === "source" && rules.sourceUrl && (
                <li>
                  The original rules:{" "}
                  <a className="inline-flex min-h-12 items-center break-all underline" href={rules.sourceUrl} target="_blank" rel="noreferrer">
                    {rules.sourceUrl}
                  </a>
                </li>
              )}
            </ul>
          </Card>
        ))}

        {others.length > 0 && (
          <Card title="Compare with another rule set" description="See the two side by side, with the differences marked." className="print:hidden">
            <ul className="flex flex-wrap gap-2">
              {others.map((other) => (
                <li key={other.id}>
                  <ButtonLink small href={`/desk/rulesets/compare?a=${rules.id}&b=${other.id}`}>
                    {other.name}, version {other.version}
                  </ButtonLink>
                </li>
              ))}
            </ul>
          </Card>
        )}
        <Disclosure title="Move rules between servers (files)" className="print:hidden">
          <p>Download these rules as a file, then import it on the other server, under Settings, Rule sets.</p>
          <ButtonLink className="self-start" href={`/api/desk/rulesets/${rules.id}`}>
            Download the file
          </ButtonLink>
        </Disclosure>
        <div className="flex flex-wrap gap-2 print:hidden">
          <ButtonLink variant="quiet" href="/desk/settings?tab=rules">
            All rule sets
          </ButtonLink>
          {divisions.map((division) => (
            <ButtonLink key={division.id} variant="quiet" href={`/desk/division/${division.id}`}>
              Back to {division.name}
            </ButtonLink>
          ))}
        </div>
      </div>
    </DeskShell>
  );
}

export function RuleSetComparePage({
  frame,
  left,
  right,
  sections,
}: {
  frame: Frame;
  left: RuleSetSummary;
  right: RuleSetSummary;
  sections: { id: string; title: string; rows: CompareRow[] }[];
}) {
  const differences = sections.reduce((sum, section) => sum + section.rows.filter((row) => !row.same).length, 0);
  return (
    <DeskShell page="settings" eventName={frame.eventName} logo={frame.logo} organiser={frame.organiser} crumb="Compare rule sets">
      <div className="rule-sheet flex flex-col gap-5" data-rule-compare>
        <PageHeader
          title="Two rule sets side by side"
          description={differences === 0 ? "They say the same thing everywhere." : `${differences === 1 ? "1 line differs" : `${differences} lines differ`}, marked "Differs".`}
          actions={
            <span className="flex flex-wrap gap-2 print:hidden">
              <ButtonLink small href={`/desk/rulesets/${left.id}`}>
                Read {left.name}
              </ButtonLink>
              <ButtonLink small href={`/desk/rulesets/${right.id}`}>
                Read {right.name}
              </ButtonLink>
              <PrintButton />
            </span>
          }
        />
        {sections.map((section) => (
          <Card key={section.id} title={section.title} className="rule-section">
            <div className="hidden grid-cols-2 gap-3 pb-2 text-sm font-semibold text-faint md:grid print:grid">
              <p>
                {left.name}, version {left.version}
              </p>
              <p>
                {right.name}, version {right.version}
              </p>
            </div>
            <ul className="flex flex-col gap-2">
              {section.rows.map((row) => (
                <li
                  key={row.key}
                  className={`grid gap-2 rounded-xl border p-3 md:grid-cols-2 md:gap-3 print:grid-cols-2 ${row.same ? "border-line" : "border-warn"}`}
                  data-compare-row={row.key}
                  data-same={row.same}
                >
                  {row.same ? (
                    <p className="text-soft md:col-span-2 print:col-span-2">
                      <span className="mr-2 text-sm font-semibold text-good">Same</span>
                      {row.left}
                    </p>
                  ) : (
                    <>
                      <p>
                        <span className="block text-sm font-semibold text-faint md:hidden print:hidden">{left.name}</span>
                        {row.left ?? <span className="italic text-soft">Nothing on this</span>}
                      </p>
                      <p>
                        <span className="block text-sm font-semibold text-faint md:hidden print:hidden">{right.name}</span>
                        <span className="mr-2 text-sm font-semibold text-warn">Differs</span>
                        {row.right ?? <span className="italic text-soft">Nothing on this</span>}
                      </p>
                    </>
                  )}
                </li>
              ))}
            </ul>
          </Card>
        ))}
        <div className="print:hidden">
          <ButtonLink variant="quiet" href="/desk/settings?tab=rules">
            All rule sets
          </ButtonLink>
        </div>
      </div>
    </DeskShell>
  );
}
