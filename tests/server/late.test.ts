import { describe, it, expect } from "vitest";
import { isLate } from "@/server/machines/late";

const d = (s: string) => new Date(`${s}T00:00:00Z`);

describe("isLate", () => {
  const m = { targetDispatchDate: d("2027-02-15"), dispatchedAt: null };
  it("false on target date, true day after, false once dispatched", () => {
    expect(isLate(m, d("2027-02-15"))).toBe(false);
    expect(isLate(m, d("2027-02-16"))).toBe(true);
    expect(isLate({ ...m, dispatchedAt: new Date("2027-02-20T10:00:00Z") }, d("2027-03-01"))).toBe(false);
  });
});
