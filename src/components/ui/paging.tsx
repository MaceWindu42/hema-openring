"use client";

// Long lists on the desk show a page at a time, about 25 rows, with
// "Show more" and "Show all (n)" under them, so a page with hundreds of
// people or matches stays a few screens long.
import { useState } from "react";
import { Button } from "./parts";

export const PAGE_ROWS = 25;

// The first "count" items, and the buttons to show more. "resetKey" starts
// again from the first page when a search or filter changes.
export function usePaged<T>(items: readonly T[], size = PAGE_ROWS, resetKey = ""): { shown: readonly T[]; more: ShowMoreProps } {
  const [state, setState] = useState({ key: resetKey, count: size });
  const count = state.key === resetKey ? state.count : size;
  return {
    shown: items.slice(0, count),
    more: {
      left: Math.max(0, items.length - count),
      total: items.length,
      size,
      onMore: () => setState({ key: resetKey, count: count + size }),
      onAll: () => setState({ key: resetKey, count: items.length }),
    },
  };
}

export interface ShowMoreProps {
  left: number;
  total: number;
  size: number;
  onMore: () => void;
  onAll: () => void;
}

// Nothing when every row is shown.
export function ShowMore({ left, total, size, onMore, onAll }: ShowMoreProps) {
  if (left <= 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-2" data-show-more>
      <p className="text-sm text-soft">
        Showing {total - left} of {total}.
      </p>
      <Button small onClick={onMore}>
        Show {Math.min(size, left)} more
      </Button>
      {left > size && (
        <Button small variant="quiet" onClick={onAll}>
          Show all ({total})
        </Button>
      )}
    </div>
  );
}
