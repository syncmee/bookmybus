/**
 * Frontend API configuration.
 *
 * The browser only ever calls same-origin `/api/v1/*` (Next proxies to the
 * FastAPI service — see next.config.ts). Mock mode routes requests to the
 * in-app mock backend instead, so UI code never changes when the real API
 * ships: flip NEXT_PUBLIC_MOCK_MODE=false.
 */

export const API_PREFIX = "/api/v1";

export const MOCK_MODE =
  process.env.NEXT_PUBLIC_MOCK_MODE === "true";

export const REQUEST_TIMEOUT_MS = 15_000;
