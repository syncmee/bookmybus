import { BusGlyph } from "./logo";
import { cn } from "@/lib/utils";

interface RouteLineProps {
  from: string;
  to: string;
  /** Renders the marigold bus marker mid-line (hero moments only). */
  marker?: boolean;
  /** Draws the line in on first paint — the page's one orchestrated moment. */
  animate?: boolean;
  showLabels?: boolean;
  className?: string;
}

/**
 * The A-to-B route line — BookMyBus' core device. Solid origin terminus,
 * dashed highway line, hollow destination terminus. Used everywhere journeys
 * are described: hero, trip cards, summaries.
 */
export function RouteLine({
  from,
  to,
  marker = false,
  animate = false,
  showLabels = true,
  className,
}: RouteLineProps) {
  return (
    <span className={cn("block", className)}>
      <span className="flex w-full items-center" aria-hidden="true">
        <span className="size-2 shrink-0 rounded-full bg-primary" />
        <span className="relative mx-1.5 min-w-6 flex-1">
          <span
            className={cn(
              "absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 border-t-2 border-dashed border-foreground/30",
              animate && "route-grow"
            )}
          />
          {marker && (
            <span className="absolute left-1/2 top-1/2 grid size-6 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-cta text-cta-foreground shadow-sm">
              <BusGlyph className="size-3.5" />
            </span>
          )}
        </span>
        <span className="size-2 shrink-0 rounded-full border-2 border-foreground/60 bg-transparent" />
      </span>
      {showLabels && (
        <span className="mt-1.5 flex w-full items-baseline justify-between gap-3 text-sm">
          <span className="truncate font-medium">{from}</span>
          <span className="truncate text-right text-muted-foreground">{to}</span>
        </span>
      )}
    </span>
  );
}
