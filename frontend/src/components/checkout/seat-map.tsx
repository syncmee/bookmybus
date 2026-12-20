import { CircleDot, Check, X, RefreshCw } from "lucide-react";
import type { Seat } from "@/lib/api/types";

export function SeatMap({
  seats,
  selected,
  toggle,
  refresh,
  busy,
  fetching,
  sleeper,
}: {
  seats: Seat[];
  selected: number[];
  toggle: (n: number) => void;
  refresh: () => void;
  busy: boolean;
  fetching: boolean;
  sleeper: boolean;
}) {
  return (
    <section className="booking-panel" aria-label="Seat map">
      <div className="flex items-center justify-between gap-2">
        <h2>Choose seats</h2>
        <button
          className="flex min-h-11 items-center gap-2 text-sm font-bold text-primary"
          type="button"
          onClick={refresh}
          disabled={busy || fetching}
        >
          <RefreshCw className={fetching ? "size-4 animate-spin" : "size-4"} />{" "}
          Refresh
        </button>
      </div>
      <div className="seat-legend">
        <span>
          <i /> Available
        </span>
        <span>
          <i className="picked">
            <Check />
          </i>{" "}
          Selected
        </span>
        <span>
          <i className="taken">
            <X />
          </i>{" "}
          Taken
        </span>
      </div>
      <div className={"coach " + (sleeper ? "sleeper" : "")}>
        <div className="coach-front">
          <span>Front</span>
          <CircleDot className="size-5" aria-hidden />
        </div>
        <div className="coach-grid">
          {seats.map(({ no, status }) => {
            const picked = selected.includes(no);
            const taken = status === "blocked";
            return (
              <button
                type="button"
                key={no}
                aria-label={"Seat " + no + (taken ? ", taken" : "")}
                aria-pressed={picked}
                disabled={busy || taken}
                className={taken ? "taken" : picked ? "picked" : ""}
                onClick={() => toggle(no)}
              >
                {no}
                {taken ? <X /> : picked ? <Check /> : null}
              </button>
            );
          })}
        </div>
      </div>
      <p className="mt-4 text-center text-sm text-muted-foreground">
        Demo layout · {seats.filter((s) => s.status === "available").length}{" "}
        available
      </p>
    </section>
  );
}
