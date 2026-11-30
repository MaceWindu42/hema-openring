// Moving a person to another pool from their own row in the pool's table:
// the name and the "Move" control share one row, there is no second list
// repeating the names, and once the pools are locked the control is gone.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { PublicPool, PublicTableRow } from "@/lib/public-types";
import { PoolTable } from "../division/PoolTable";
import { MoveMenu } from "./MoveMenu";
import { PoolGrid } from "./PoolGrid";

const row = (id: string, name: string): PublicTableRow => ({
  fighter: { id, name, club: "" },
  rank: 1,
  tied: false,
  fought: 0,
  wins: 0,
  losses: 0,
  draws: 0,
  values: [],
  placedBy: null,
});

const pools: PublicPool[] = [
  { number: 1, name: "Pool A", ringNumber: 1, done: 0, total: 3, rows: [row("p1", "Ada Quill"), row("p2", "Bram Orrin"), row("p3", "Cora Venn")] },
  { number: 2, name: "Pool B", ringNumber: 2, done: 0, total: 3, rows: [row("p4", "Dov Ash"), row("p5", "Edda Lund"), row("p6", "Finn Rhee")] },
];

const move = (pool: PublicPool, item: PublicTableRow) => createElement(MoveMenu, { row: item, pools, poolNumber: pool.number, onMove: () => undefined });

describe("moving a person from their table row", () => {
  it("puts a labelled Move button at the end of every row, in the same row as the name", () => {
    const html = renderToStaticMarkup(createElement(PoolTable, { rows: pools[0].rows, columns: [], rowAction: (item: PublicTableRow) => move(pools[0], item), rowActionLabel: "Move to another pool" }));
    const rows = html.split("<tr").slice(2);
    expect(rows).toHaveLength(3);
    for (const [index, name] of ["Ada Quill", "Bram Orrin", "Cora Venn"].entries()) {
      expect(rows[index]).toContain(name);
      expect(rows[index]).toContain(`aria-label="Move ${name} to another pool"`);
      expect(rows[index]).toContain(">Move<");
    }
    expect(html).toContain('<span class="sr-only">Move to another pool</span>');
    // Each name is written once: no second list holding the controls.
    expect(html.split("Ada Quill").length - 1).toBe(2);
  });

  it("shows the Move button only on the opened pool, and not at all once the pools are locked", () => {
    const open = renderToStaticMarkup(createElement(PoolGrid, { pools, columns: [], caption: "Open", firstOpen: 1, rowAction: move, rowActionLabel: "Move to another pool" }));
    expect(open).toContain('aria-label="Move Ada Quill to another pool"');
    expect(open).not.toContain('aria-label="Move Dov Ash to another pool"');
    const locked = renderToStaticMarkup(createElement(PoolGrid, { pools, columns: [], caption: "Open", firstOpen: 1 }));
    expect(locked).not.toContain("to another pool");
    expect(locked).not.toContain("data-row-action");
  });
});
