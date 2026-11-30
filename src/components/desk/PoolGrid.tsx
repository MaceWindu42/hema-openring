"use client";

// A division's pools as a compact grid: each pool a small card with its
// name, ring, how far it has got and its top few rows. Tapping a pool opens
// its whole table in place, one pool at a time, with "Previous pool" and
// "Next pool". A picker jumps straight to a pool. Eight pools of eight fit
// in about a screen; a printed page still shows every table in full.
//
// "extra" adds a pool's own controls (its ring, moving people) under its
// opened table, for the division's page.
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { PublicPool, PublicTableRow } from "@/lib/public-types";
import { Button } from "../ui/parts";
import { PoolTable, poolProgress } from "../division/PoolTable";

// How many rows a closed pool card shows.
const TOP_ROWS = 3;

export function PoolGrid({
  pools,
  columns,
  withdrawn,
  caption,
  extra,
  rowAction,
  rowActionLabel,
  firstOpen = null,
}: {
  pools: PublicPool[];
  columns: { label: string; hint: string }[];
  withdrawn?: ReadonlySet<string>;
  // The division's name, for each table's caption.
  caption: string;
  extra?: (pool: PublicPool) => ReactNode;
  // A control at the end of each person's row in an opened pool's table,
  // such as the division page's "Move" menu (see PoolTable).
  rowAction?: (pool: PublicPool, row: PublicTableRow) => ReactNode;
  rowActionLabel?: string;
  // The pool open to begin with, by number. None when left out.
  firstOpen?: number | null;
}) {
  const [open, setOpen] = useState<number | null>(firstOpen ?? (pools.length === 1 ? pools[0].number : null));
  const cards = useRef(new Map<number, HTMLLIElement>());
  // The pool to bring into view once it has opened.
  const jump = useRef<number | null>(null);
  useEffect(() => {
    if (jump.current === null || jump.current !== open) return;
    cards.current.get(jump.current)?.scrollIntoView({ block: "start" });
    jump.current = null;
  }, [open]);
  const shown = pools.some((pool) => pool.number === open) ? open : null;
  const go = (number: number | null) => {
    jump.current = number;
    setOpen(number);
  };

  return (
    <div className="flex flex-col gap-3" data-pool-grid>
      {pools.length > 1 && (
        <div className="flex flex-wrap items-end gap-3 print:hidden">
          <div className="min-w-0 flex-1 basis-56 sm:max-w-sm">
            <label className="label" htmlFor={`poolPicker-${caption}`}>
              Go to a pool
            </label>
            <select
              id={`poolPicker-${caption}`}
              className="field"
              value={shown ?? ""}
              onChange={(event) => go(event.target.value === "" ? null : Number(event.target.value))}
              data-pool-picker
            >
              <option value="">Every pool, in short</option>
              {pools.map((pool) => (
                <option key={pool.number} value={pool.number}>
                  {pool.name}, ring {pool.ringNumber}. {poolProgress(pool)}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 print:block">
        {pools.map((pool, at) => {
          const isOpen = pool.number === shown;
          const started = pool.rows.some((row) => row.fought > 0);
          return (
            <li
              key={pool.number}
              ref={(node) => {
                if (node) cards.current.set(pool.number, node);
                else cards.current.delete(pool.number);
              }}
              className={`rule-section min-w-0 scroll-mt-24 rounded-xl border ${isOpen ? "border-soft sm:col-span-2 xl:col-span-3" : "border-line"} print:mb-4 print:border-line`}
              data-pool={pool.number}
              data-pool-open={isOpen ? "yes" : undefined}
            >
              <button
                type="button"
                className="flex min-h-12 w-full flex-col items-start gap-1 rounded-xl px-3 py-2 text-left hover:bg-raised/50 print:hidden"
                aria-expanded={isOpen}
                onClick={() => go(isOpen ? null : pool.number)}
              >
                <span className="flex w-full flex-wrap items-baseline justify-between gap-x-3">
                  <span className="text-xl font-bold">{pool.name}</span>
                  <span className="text-sm text-soft">
                    Ring {pool.ringNumber}. {poolProgress(pool)}
                  </span>
                </span>
                {!isOpen && (
                  <span className="flex w-full flex-col gap-0.5 text-base">
                    {pool.rows.slice(0, TOP_ROWS).map((row) => (
                      <span key={row.fighter.id} className="flex min-w-0 items-baseline gap-2">
                        <span className="digits w-7 shrink-0 font-bold text-soft">{started ? `${row.rank}${row.tied ? "=" : ""}` : ""}</span>
                        <span className="min-w-0 flex-1 truncate">{row.fighter.name}</span>
                        {started && <span className="digits shrink-0 text-sm text-soft">{row.wins} won</span>}
                      </span>
                    ))}
                    {pool.rows.length > TOP_ROWS && <span className="text-sm text-soft">and {pool.rows.length - TOP_ROWS} more</span>}
                  </span>
                )}
                <span className="text-sm text-soft underline underline-offset-4">{isOpen ? "Close this pool" : "Open the whole table"}</span>
              </button>
              <h3 className="hidden px-3 pt-2 text-xl font-bold print:block">
                {pool.name}, ring {pool.ringNumber}. {poolProgress(pool)}
              </h3>
              <div className={`px-2 pb-3 sm:px-3 ${isOpen ? "" : "hidden print:block"}`}>
                <PoolTable
                  rows={pool.rows}
                  columns={columns}
                  withdrawn={withdrawn}
                  caption={`${caption}, ${pool.name}`}
                  rowAction={isOpen && rowAction ? (row) => rowAction(pool, row) : undefined}
                  rowActionLabel={rowActionLabel}
                />
                {isOpen && extra && <div className="mt-3 print:hidden">{extra(pool)}</div>}
                {isOpen && pools.length > 1 && (
                  <div className="mt-3 flex flex-wrap gap-2 print:hidden">
                    {at > 0 && (
                      <Button small onClick={() => go(pools[at - 1].number)}>
                        Previous pool
                      </Button>
                    )}
                    {at < pools.length - 1 && (
                      <Button small onClick={() => go(pools[at + 1].number)}>
                        Next pool
                      </Button>
                    )}
                    <Button small variant="quiet" onClick={() => go(null)}>
                      Back to every pool
                    </Button>
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
