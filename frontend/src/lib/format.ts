/**
 * Indian travel formatting helpers.
 *
 * Money is stored as integer paise everywhere (matching the backend's
 * integer-paise pricing rule) and formatted at the edge only.
 */

const inrFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

/** ₹1,250.50 from 125050 paise; ₹1,250 from 125000. */
export function formatINR(paise: number): string {
  return paise % 100 ? new Intl.NumberFormat("en-IN", {style:"currency", currency:"INR",minimumFractionDigits:2}).format(paise / 100) : inrFormatter.format(paise / 100);
}

/** 495 → "8h 15m"; 45 → "45m"; 0 → "0m". */
export function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hours === 0) return `${mins}m`;
  if (mins === 0) return `${hours}h`;
  return `${hours}h ${mins}m`;
}

const IST = "Asia/Kolkata";

const timeFormatter = new Intl.DateTimeFormat("en-IN", {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: IST,
});

/** "22:30" — buses and tickets use 24-hour clock in IST. */
export function formatTime(iso: string): string {
  return timeFormatter.format(new Date(iso));
}

const dateFormatter = new Intl.DateTimeFormat("en-IN", {
  weekday: "short",
  day: "numeric",
  month: "short",
  timeZone: IST,
});

/** "Wed, 24 Dec" from an ISO string or YYYY-MM-DD date. */
export function formatDateLabel(date: string): string {
  const parsed = date.includes("T") ? new Date(date) : parseLocalDate(date);
  return dateFormatter.format(parsed);
}

const istDateParts = new Intl.DateTimeFormat("en-CA", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  timeZone: IST,
});

/** Whole days the arrival falls after the departure in IST calendar days: 0, 1, 2. */
export function arrivalDayOffset(departureIso: string, arrivalIso: string): number {
  const depDate = istDateParts.format(new Date(departureIso));
  const arrDate = istDateParts.format(new Date(arrivalIso));
  const [y1, m1, d1] = depDate.split("-").map(Number);
  const [y2, m2, d2] = arrDate.split("-").map(Number);
  return Math.round(
    (Date.UTC(y2!, m2! - 1, d2!) - Date.UTC(y1!, m1! - 1, d1!)) / 86_400_000
  );
}

/** "" when same-day, "+1 day" / "+2 days" for overnight arrivals. */
export function dayOffsetLabel(departureIso: string, arrivalIso: string): string {
  const offset = arrivalDayOffset(departureIso, arrivalIso);
  if (offset <= 0) return "";
  if (offset === 1) return "+1 day";
  return `+${offset} days`;
}

/** Today's date as YYYY-MM-DD in IST, so "past date" checks match the rider. */
export function istToday(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: IST,
  }).format(new Date());
  return parts; // en-CA formats as YYYY-MM-DD
}

/** YYYY-MM-DD → midnight IST Date (avoids UTC off-by-one on date-only input). */
export function parseLocalDate(date: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1, 12, 0, 0);
}

export function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join("");
}
