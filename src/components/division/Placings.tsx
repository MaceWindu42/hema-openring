// A division's placings: first, second, third and the rest. People who
// share a place have the same number. It says plainly whether the placings
// are final or still provisional.
import type { PublicPlacing } from "@/lib/public-types";
import { ordinal } from "@/lib/tournament/standings";

export function placeText(placing: Pick<PublicPlacing, "place" | "shared">): string {
  return `${ordinal(placing.place)}${placing.shared ? " equal" : ""}`;
}

export function Placings({ placings, final, highlight, limit }: { placings: PublicPlacing[]; final: boolean; highlight?: string | null; limit?: number }) {
  const shown = limit ? placings.slice(0, limit) : placings;
  return (
    <div>
      <p className={`text-[0.85em] font-bold ${final ? "text-good" : "text-warn"}`}>
        {final ? "Final placings" : "Provisional placings: the organiser has not marked this division final yet"}
      </p>
      <ol className="mt-[0.3em] flex flex-col">
        {shown.map((placing) => (
          <li
            key={placing.fighter.id}
            className={`flex min-w-0 items-baseline gap-[0.6em] border-t border-line py-[0.2em] ${highlight === placing.fighter.id ? "bg-raised" : ""}`}
          >
            <span className={`w-[5.2em] shrink-0 font-bold ${placing.place <= 3 ? "text-accent" : "text-soft"}`}>{placeText(placing)}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold" title={placing.fighter.name}>
                {placing.fighter.name}
                {placing.withdrawn && <span className="ml-[0.5em] text-[0.875em] font-normal text-warn">Withdrawn</span>}
              </span>
              {placing.fighter.club && (
                <span className="block truncate text-[0.875em] text-soft" title={placing.fighter.club}>
                  {placing.fighter.club}
                </span>
              )}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
