"use client";

// A small "Move" button at the end of a person's row in a pool's table on
// the division page, while the pools can still change. It opens the other
// pools to choose from, so the name and the control share one row and no
// list repeats the names just to hold a control.
import type { PublicTableRow } from "@/lib/public-types";
import { MenuItem, MoreMenu } from "../ui/menus";

export function MoveMenu({ row, pools, poolNumber, onMove, disabled }: { row: PublicTableRow; pools: { number: number; name: string }[]; poolNumber: number; onMove: (to: number) => void; disabled?: boolean }) {
  return (
    <MoreMenu button="Move" label={`Move ${row.fighter.name} to another pool`} disabled={disabled}>
      {(close) =>
        pools
          .filter((other) => other.number !== poolNumber)
          .map((other) => (
            <MenuItem
              key={other.number}
              onSelect={() => {
                close();
                onMove(other.number);
              }}
            >
              To {other.name}
            </MenuItem>
          ))
      }
    </MoreMenu>
  );
}

