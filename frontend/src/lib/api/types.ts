/**
 * Domain contracts the UI is allowed to depend on. These mirror the proposed
 * FastAPI payloads (see docs/api-requirements.md); prices are integer paise.
 */

export interface City {
  id: string;
  name: string;
  state: string;
}

export interface Trip {
  id: string;
  operatorName: string;
  busType: string;
  departsAt: string; // ISO instant
  arrivesAt: string; // ISO instant
  durationMinutes: number;
  farePaise: number; // per seat, server-authoritative
  seatsTotal: number;
  availableSeats?: number;
}

export interface Seat {
  no: number;
  status: "available" | "blocked";
}

export interface User {
  id: string;
  fullName: string;
  email: string;
  username: string;
}

export type ApiErrorCode =
  | "bad_request" // 400 — invalid input
  | "unauthorized" // 401 — not signed in / session expired
  | "forbidden" // 403
  | "not_found" // 404
  | "conflict" // 409 — seat taken, hold expired, fare changed (Phase B/C)
  | "gone" // 410 — reservation window closed
  | "unavailable" // 503 — backend temporarily down
  | "network" // fetch failed — offline / DNS / proxy down
  | "server" // 5xx
  | "unknown";

export class ApiError extends Error {
  readonly code: ApiErrorCode;
  readonly status?: number;

  constructor(code: ApiErrorCode, message: string, status?: number) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.status = status;
  }
}

/** One plain sentence per failure class, for alerts and toasts. */
export function apiErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    switch (error.code) {
      case "network":
        return "Can't reach BookMyBus right now. Check your connection and try again.";
      case "unavailable":
        return "The booking service is temporarily unavailable. Try again in a moment.";
      case "unauthorized":
        return "Your session has ended. Sign in to continue.";
      case "conflict":
        return "That option is no longer available — review the latest details and try again.";
      case "gone":
        return "This reservation window has closed.";
      case "server":
        return "Something went wrong on our side. Please try again.";
      default:
        return error.message || "Something went wrong. Please try again.";
    }
  }
  return "Something went wrong. Please try again.";
}
