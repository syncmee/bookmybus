"use client";

import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";

/**
 * Failure-scenario switches for the mock backend. They exist so every UI
 * state the brief demands (network failure, backend down, session expired…)
 * can be demoed before the real service returns those conditions.
 *
 * The chosen scenario is stored in sessionStorage (dev tooling only — never
 * passenger data, never credentials).
 */
export type MockScenario =
  | "none"
  | "network_off"
  | "backend_down"
  | "session_expired"
  | "server_error"
  | "slow";

export const MOCK_SCENARIOS: { value: MockScenario; label: string; note: string }[] = [
  { value: "none", label: "Happy path", note: "Everything works" },
  { value: "network_off", label: "Network failure", note: "Requests fail offline" },
  { value: "backend_down", label: "Backend down", note: "Service returns 503" },
  { value: "session_expired", label: "Session expired", note: "Auth becomes 401" },
  { value: "server_error", label: "Server error", note: "Service returns 500" },
  { value: "slow", label: "Slow service", note: "Adds 2.5s latency" },
];

interface ScenarioState {
  scenario: MockScenario;
  setScenario: (scenario: MockScenario) => void;
}

export const useMockScenarioStore = create<ScenarioState>()(
  persist(
    (set) => ({
      scenario: "none",
      setScenario: (scenario) => set({ scenario }),
    }),
    { name: "bmb.mock-scenario", storage: createJSONStorage(() => sessionStorage) }
  )
);

export function currentScenario(): MockScenario {
  return useMockScenarioStore.getState().scenario;
}
