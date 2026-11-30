// One pool's table, as it stands. Used on the desk, the overview screen and
// the live page: it sizes itself from the text size around it, so each
// screen only has to set that.
//
// It only draws. What is in a table, and in what order, is worked out by
// src/lib/tournament/standings.ts from the rule set's ranking settings.
import type { ReactNode } from "react";
import type { PublicPool, PublicTableRow } from "@/lib/public-types";

export function PoolTable({
  rows,
  columns,
  highlight,
  withdrawn,
  showClub = true,
  caption,
  rowAction,
  rowActionLabel = "Actions",
}: {
  rows: PublicTableRow[];
  columns: { label: string; hint: string }[];
  // People to pick out: the one being followed, or the ones who advance.
  highlight?: ReadonlySet<string>;
  // People who withdrew from the division: marked so, never with why.
  withdrawn?: ReadonlySet<string>;
  showClub?: boolean;
  caption?: string;
  // A small control at the end of each person's row, such as the desk's
  // "Move" menu while the pools can still change. Left out, no column.
  rowAction?: (row: PublicTableRow) => ReactNode;
  // The column's name, for screen readers.
  rowActionLabel?: string;
}) {
  // Before any match is fought everyone is level, so no place is shown
  // and the people are listed in their drawn order.
  const started = rows.some((row) => row.fought > 0);
  const num = "digits w-[2.3em] py-[0.2em] pl-[0.5em] text-right";
  // The rule set's own columns (wins less losses and so on) give way to the
  // names in a narrow box, such as a pool card on a phone: they are on the
  // division's page on a wider screen.
  const extra = "hidden @xs:table-cell";
  return (
    <div className="@container">
    <table className="w-full border-collapse text-left">
      {caption && <caption className="sr-only">{caption}</caption>}
      <thead>
        <tr className="text-[max(0.875em,14px)] text-soft">
          <th scope="col" className="w-[2.4em] py-[0.15em] pr-[0.3em] font-semibold">
            <span className="sr-only">Place</span>
          </th>
          <th scope="col" className="py-[0.15em] font-semibold">
            Name
          </th>
          <th scope="col" className="w-[2.3em] py-[0.15em] pl-[0.5em] text-right font-semibold" title="Wins">
            W
          </th>
          <th scope="col" className="w-[2.3em] py-[0.15em] pl-[0.5em] text-right font-semibold" title="Losses">
            L
          </th>
          <th scope="col" className="w-[2.3em] py-[0.15em] pl-[0.5em] text-right font-semibold" title="Draws">
            D
          </th>
          {columns.map((column) => (
            <th key={column.label} scope="col" className={`${extra} whitespace-nowrap py-[0.15em] pl-[0.6em] text-right font-semibold`} title={column.hint}>
              {column.label}
            </th>
          ))}
          {rowAction && (
            <th scope="col" className="w-[1%] py-[0.15em] pl-[0.5em]">
              <span className="sr-only">{rowActionLabel}</span>
            </th>
          )}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => {
          const picked = highlight?.has(row.fighter.id) ?? false;
          return (
            <tr key={row.fighter.id} className={`border-t border-line ${picked ? "bg-raised" : ""}`} data-picked={picked || undefined}>
              <td className={`digits py-[0.2em] pr-[0.3em] font-bold ${picked ? "text-accent" : ""}`}>
                {started ? `${row.rank}${row.tied ? "=" : ""}` : ""}
              </td>
              <td className="w-full py-[0.2em] [overflow-wrap:anywhere]">
                <span className="block font-semibold">{row.fighter.name}</span>
                {showClub && row.fighter.club && <span className="block text-[max(0.875em,14px)] text-soft">{row.fighter.club}</span>}
                {row.placedBy && <span className="block text-[max(0.875em,14px)] text-soft">{row.placedBy}</span>}
                {withdrawn?.has(row.fighter.id) && <span className="block text-[max(0.875em,14px)] text-warn">Withdrawn</span>}
              </td>
              <td className={num}>{row.wins}</td>
              <td className={num}>{row.losses}</td>
              <td className={num}>{row.draws}</td>
              {row.values.slice(0, columns.length).map((value, index) => (
                <td key={index} className={`${extra} digits py-[0.2em] pl-[0.6em] text-right`}>
                  {numberText(value)}
                </td>
              ))}
              {rowAction && <td className="py-[0.2em] pl-[0.5em] text-right" data-row-action>{rowAction(row)}</td>}
            </tr>
          );
        })}
      </tbody>
    </table>
    </div>
  );
}

// A number in a table, with a real minus sign rather than a hyphen.
export function numberText(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  return String(value).replace(/^-/, "−");
}

// "3 of 6 matches fought" for a pool.
export function poolProgress(pool: Pick<PublicPool, "done" | "total">): string {
  if (pool.total === 0) return "No matches yet";
  if (pool.done >= pool.total) return "All matches fought";
  return `${pool.done} of ${pool.total} matches fought`;
}
