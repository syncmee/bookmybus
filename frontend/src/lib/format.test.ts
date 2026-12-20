import { describe, expect, it } from "vitest";
import {
  arrivalDayOffset,
  dayOffsetLabel,
  formatDuration,
  formatINR,
  istToday,
  parseLocalDate,
} from "./format";

describe("formatINR", () => {
  it("formats whole rupees without decimals", () => {
    expect(formatINR(125000)).toBe("₹1,250");
  });

  it("formats paise with two decimals when needed", () => {
    expect(formatINR(125050)).toBe("₹1,250.50");
  });

  it("groups large amounts in the Indian system", () => {
    expect(formatINR(123456789)).toBe("₹12,34,567.89");
  });
});

describe("formatDuration", () => {
  it("renders hours and minutes", () => {
    expect(formatDuration(495)).toBe("8h 15m");
  });

  it("renders bare minutes", () => {
    expect(formatDuration(45)).toBe("45m");
  });

  it("renders whole hours", () => {
    expect(formatDuration(180)).toBe("3h");
  });
});

describe("overnight arrivals", () => {
  // Delhi → Jaipur overnight: dep 22:30 IST, arr 06:45 next day.
  const dep = "2026-12-24T22:30:00+05:30";
  const arr = "2026-12-25T06:45:00+05:30";

  it("detects a one-day offset", () => {
    expect(arrivalDayOffset(dep, arr)).toBe(1);
  });

  it("labels it +1 day", () => {
    expect(dayOffsetLabel(dep, arr)).toBe("+1 day");
  });

  it("returns no label for same-day arrivals", () => {
    expect(dayOffsetLabel(dep, "2026-12-24T23:15:00+05:30")).toBe("");
    expect(dayOffsetLabel(dep, dep)).toBe("");
  });

  it("handles multi-day journeys", () => {
    expect(dayOffsetLabel(dep, "2026-12-26T09:00:00+05:30")).toBe("+2 days");
  });
});

describe("istToday", () => {
  it("returns a YYYY-MM-DD string", () => {
    expect(istToday()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("parses back through parseLocalDate without shifting days", () => {
    const today = istToday();
    const parsed = parseLocalDate(today);
    expect(parsed.getDate()).toBe(Number(today.slice(8, 10)));
  });
});
