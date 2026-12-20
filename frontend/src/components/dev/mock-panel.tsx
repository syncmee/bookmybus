"use client";

import { MOCK_MODE } from "@/lib/api/config";
import {
  MOCK_SCENARIOS,
  useMockScenarioStore,
} from "@/lib/api/mock/scenarios";
import { cn } from "@/lib/utils";

/**
 * Dev-only switchboard for failure scenarios (network failure, backend down,
 * session expired…). Rendered only while the mock backend is active; the
 * scenario feeds src/lib/api/mock so each UI state can be exercised without
 * the real service.
 */
export function MockPanel() {
  const scenario = useMockScenarioStore((s) => s.scenario);
  const setScenario = useMockScenarioStore((s) => s.setScenario);
  const active = MOCK_SCENARIOS.find((s) => s.value === scenario)!;

  if (!MOCK_MODE) return null;

  return (
    <div className="fixed bottom-3 left-3 z-50 print:hidden">
      <details className="group">
        <summary
          className={cn(
            "inline-flex cursor-pointer list-none items-center gap-2 rounded-full border bg-card px-3 py-1.5 text-xs font-medium shadow-sm transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2",
            scenario !== "none" && "border-destructive/40 text-destructive"
          )}
        >
          <span
            aria-hidden="true"
            className={cn(
              "size-1.5 rounded-full",
              scenario === "none" ? "bg-emerald-600" : "bg-destructive"
            )}
          />
          Mock API: {active.label}
        </summary>
        <div
          role="radiogroup"
          aria-label="Failure scenario"
          className="mt-2 w-64 space-y-1 rounded-xl border bg-card p-2 shadow-lg"
        >
          {MOCK_SCENARIOS.map((option) => (
            <button
              key={option.value}
              role="radio"
              aria-checked={scenario === option.value}
              onClick={() => setScenario(option.value)}
              className={cn(
                "flex w-full items-start gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2",
                scenario === option.value && "bg-accent"
              )}
            >
              <span className="flex-1">
                <span className="block font-semibold">{option.label}</span>
                <span className="block text-muted-foreground">{option.note}</span>
              </span>
            </button>
          ))}
          <p className="px-2.5 pb-1 pt-2 text-xs leading-snug text-muted-foreground">
            Applies to new requests. Sessions and seat holds reset when the page reloads.
          </p>
        </div>
      </details>
    </div>
  );
}
