import { apiFetch } from "./client";

export interface Journey {
  id: number;
  origin: string;
  destination: string;
  date: string;
  departs_at: string;
  arrives_at: string;
  duration_minutes: number;
  operator: string;
  bus_type: string;
  fare_paise: number;
}

export interface Details extends Journey {
  boarding_points: string[];
  dropping_points: string[];
}

export interface Rider {
  passenger: string;
  boarding_point: string;
  dropping_point: string;
}

export interface Reservation {
  id: string;
  status: "held" | "confirmed" | "cancelled";
  trip: Journey;
  seats: number[];
  total_paise: number;
  expires_at: number;
  pnr: string | null;
  passenger: string | null;
  boarding_point: string | null;
  dropping_point: string | null;
}

export const checkoutApi = {
  details: (id: number) => apiFetch<Details>("/trips/" + id),
  hold: (trip_id: number, seats: number[], idempotencyKey: string) =>
    apiFetch<Reservation>("/holds", {
      method: "POST",
      idempotencyKey,
      body: { trip_id, seats },
    }),
  restore: (id: string) =>
    apiFetch<Reservation>("/holds/" + encodeURIComponent(id)),
  release: (id: string) =>
    apiFetch<void>("/holds/" + encodeURIComponent(id) + "/release", {
      method: "POST",
    }),
  confirm: (hold_id: string, details: Rider) =>
    apiFetch<Reservation>("/bookings", {
      method: "POST",
      body: { hold_id, ...details },
    }),
};
