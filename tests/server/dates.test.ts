import { describe, it, expect } from "vitest";
import { parseDateOnly, toDateOnly, todayInFactory } from "@/server/dates";

describe("date-only helpers", () => {
  it("round-trips yyyy-mm-dd", () => {
    expect(toDateOnly(parseDateOnly("2027-02-15"))).toBe("2027-02-15");
  });
  it("rejects impossible dates and other formats", () => {
    expect(() => parseDateOnly("2026-02-30")).toThrow();
    expect(() => parseDateOnly("15/02/2027")).toThrow();
    expect(() => parseDateOnly("")).toThrow();
  });
  it("today is taken in the factory time zone, not UTC", () => {
    const lateEveningUtc = new Date("2026-12-01T20:00:00Z"); // 01:30 on 2 Dec in India
    expect(toDateOnly(todayInFactory(lateEveningUtc, "Asia/Kolkata"))).toBe("2026-12-02");
    expect(toDateOnly(todayInFactory(lateEveningUtc, "America/New_York"))).toBe("2026-12-01");
  });
});
