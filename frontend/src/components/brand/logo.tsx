import { cn } from "@/lib/utils";

/**
 * BookMyBus mark: a highway-green tile with the bus, and a wordmark riding a
 * route line. The line is the brand device reused across the product.
 */
export function Logo({ className, compact = false }: { className?: string; compact?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <span
        aria-hidden="true"
        className="grid size-9 shrink-0 place-items-center -rotate-6 rounded-xl bg-primary text-primary-foreground"
      >
        <BusGlyph className="size-5" />
      </span>
      {!compact && (
        <span className="font-heading text-2xl font-extrabold tracking-[-0.055em] text-foreground">
          BookMyBus
        </span>
      )}
    </span>
  );
}

export function BusGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <rect x="2.75" y="4" width="18.5" height="12.5" rx="2.5" fill="currentColor" />
      <rect x="5" y="6.25" width="6" height="4.25" rx="1" fill="white" opacity="0.4" />
      <rect x="13" y="6.25" width="6" height="4.25" rx="1" fill="white" opacity="0.4" />
      <rect x="19.75" y="10" width="2.25" height="3" rx="1" fill="currentColor" />
      <circle cx="7" cy="18.75" r="2" fill="currentColor" />
      <circle cx="17" cy="18.75" r="2" fill="currentColor" />
    </svg>
  );
}
