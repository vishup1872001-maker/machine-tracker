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

import { formatTimestamp } from "@/lib/format";

describe("formatTimestamp", () => {
  it("shows the factory's local date and time, not UTC", () => {
    // 20:00 UTC on 30 Nov = 01:30 on 1 Dec in India (the nightly backup time)
    expect(formatTimestamp("2026-11-30T20:00:00Z", "Asia/Kolkata")).toBe("01-Dec-26 01:30");
    expect(formatTimestamp("2026-11-30T20:00:00Z", "America/New_York")).toBe("30-Nov-26 15:00");
    expect(formatTimestamp(null, "Asia/Kolkata")).toBe("");
  });
});

import { formatQty } from "@/lib/format";

describe("formatQty", () => {
  it("shows separators, up to 3 decimals, no trailing zeros", () => {
    expect(formatQty("1250.500")).toBe("1,250.5");
    expect(formatQty("287.125")).toBe("287.125");
    expect(formatQty("10")).toBe("10");
  });
});

import { onHandText } from "@/server/stock/stock-view";

describe("onHandText", () => {
  it("shows the purchase-unit equivalent when there is one", () => {
    expect(onHandText("287.5", "m", "roll", "100")).toBe("287.5 m (= 2.875 roll)");
    expect(onHandText("4", "pcs", null, null)).toBe("4 pcs");
  });
});
