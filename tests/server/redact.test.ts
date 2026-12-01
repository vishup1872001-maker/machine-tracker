import { describe, it, expect } from "vitest";
import { redactOrder, redactMachine, COMMERCIAL_FIELDS } from "@/server/permissions/redact";

const order = { id: "o1", orderNo: "ORD-2026-0001", orderValue: "250000.00", advanceReceived: "50000.00", notes: "n" };

describe("redactOrder", () => {
  it("removes commercial fields for STORE and SHOP_FLOOR", () => {
    for (const role of ["STORE", "SHOP_FLOOR"] as const) {
      const r = redactOrder(order, role);
      for (const f of COMMERCIAL_FIELDS) expect(f in r).toBe(false);
      expect(r.orderNo).toBe("ORD-2026-0001");
    }
  });
  it("ADMIN keeps them", () => {
    expect(redactOrder(order, "ADMIN")).toEqual(order);
  });
  it("does not mutate the input", () => {
    redactOrder(order, "STORE");
    expect(order.orderValue).toBe("250000.00");
  });
});

describe("redactMachine", () => {
  it("redacts nested order inside machine object", () => {
    const m = { id: "m1", serialNo: "M200-0001", order };
    const r = redactMachine(m, "SHOP_FLOOR");
    expect("orderValue" in r.order).toBe(false);
    expect(JSON.stringify(r)).not.toContain("250000");
  });
  it("leaves machines without an order untouched", () => {
    const bare: { id: string; order?: null } = { id: "m1" };
    expect(redactMachine(bare, "SHOP_FLOOR")).toEqual({ id: "m1" });
  });
});
