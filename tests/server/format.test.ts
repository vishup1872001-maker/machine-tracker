import { describe, it, expect } from "vitest";
import { formatDate, formatMoney } from "@/lib/format";

describe("display formats", () => {
  it("dates show as dd-MMM-yy", () => {
    expect(formatDate("2027-02-15")).toBe("15-Feb-27");
    expect(formatDate("2026-12-01T10:00:00.000Z")).toBe("01-Dec-26");
    expect(formatDate(null)).toBe("");
  });
  it("money gets separators and the configured currency, blank when hidden", () => {
    expect(formatMoney("750000", "INR")).toBe("INR 750,000");
    expect(formatMoney("1250.5", "")).toBe("1,250.50");
    expect(formatMoney(undefined, "INR")).toBe("");
  });
});
