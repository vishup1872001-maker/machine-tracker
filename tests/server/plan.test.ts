import { describe, it, expect } from "vitest";
import { computePlan, type PlanInput, type PlanMaterial } from "@/server/planning/plan";

const mat = (over: Partial<PlanMaterial> & { id: string }): PlanMaterial => ({
  partNo: over.id.toUpperCase(), name: over.id, unit: "pcs", kind: "BOUGHT", status: "ACTIVE", minStock: "0", onHand: "0",
  purchaseUnit: null, purchaseFactor: null, leadDays: 0, buildDays: null, bom: null, ...over,
});
const machine = (id: string, needDate: string, lines: [string, string][], hasBom = true) =>
  ({ id, serialNo: id.toUpperCase(), needDate, hasBom, lines: lines.map(([materialId, qty]) => ({ materialId, qty })) });
const input = (over: Partial<PlanInput>): PlanInput => ({ today: "2026-12-02", machines: [], issued: {}, materials: {}, openBuilds: {}, ...over });
const index = (...ms: PlanMaterial[]) => Object.fromEntries(ms.map((m) => [m.id, m]));

describe("computePlan", () => {
  it("one machine, one bought part: buy what's missing, order by need date − lead time", () => {
    const p = computePlan(input({
      machines: [machine("m1", "2026-12-20", [["brg", "4"]])],
      materials: index(mat({ id: "brg", onHand: "1", leadDays: 7 })),
    }));
    expect(p.buy).toEqual([expect.objectContaining({ materialId: "brg", need: "4", have: "1", qty: "3", by: "2026-12-13", urgent: false, machines: ["M1"] })]);
    expect(p.build).toEqual([]);
  });

  it("parts already issued to a machine reduce its demand to zero", () => {
    const p = computePlan(input({
      machines: [machine("m1", "2026-12-20", [["cab", "12.5"]])],
      issued: { m1: { cab: "12.5" } },
      materials: index(mat({ id: "cab", unit: "m" })),
    }));
    expect(p.buy).toEqual([]);
  });

  it("frames: stock covers the earliest machine; the rest are built, start-by from the 2nd machine's date", () => {
    const p = computePlan(input({
      machines: [machine("a", "2026-12-10", [["bf", "1"]]), machine("c", "2026-12-30", [["bf", "1"]]), machine("b", "2026-12-20", [["bf", "1"]])],
      materials: index(
        mat({ id: "bf", kind: "MADE", onHand: "1", buildDays: 3, bom: [{ materialId: "ch", qty: "14" }] }),
        mat({ id: "ch", unit: "m", onHand: "10", leadDays: 5 }),
      ),
    }));
    expect(p.build).toEqual([expect.objectContaining({ materialId: "bf", need: "3", have: "1", qty: "2", by: "2026-12-17", machines: ["B", "C"] })]);
    // 2 frames × 14 m = 28 m needed from 17-Dec (frame need 20-Dec − 3 build days); 10 m in stock → buy 18 m, by 17-Dec − 5
    expect(p.buy).toEqual([expect.objectContaining({ materialId: "ch", need: "28", have: "10", qty: "18", by: "2026-12-12", machines: ["B", "C"] })]);
  });

  it("open builds count as frames on the way", () => {
    const p = computePlan(input({
      machines: [machine("a", "2026-12-20", [["bf", "2"]])],
      materials: index(mat({ id: "bf", kind: "MADE", buildDays: 3, bom: [{ materialId: "ch", qty: "14" }] }), mat({ id: "ch", unit: "m" })),
      openBuilds: { bf: 2 },
    }));
    expect(p.build).toEqual([]);
    expect(p.buy).toEqual([]);
  });

  it("minimum stock is topped up, with and without demand", () => {
    const noDemand = computePlan(input({ materials: index(mat({ id: "brg", onHand: "4", minStock: "10" })) }));
    expect(noDemand.buy).toEqual([expect.objectContaining({ qty: "6", by: "2026-12-02", urgent: true })]);
    const withDemand = computePlan(input({
      machines: [machine("m1", "2026-12-20", [["brg", "8"]])],
      materials: index(mat({ id: "brg", onHand: "4", minStock: "10" })),
    }));
    expect(withDemand.buy[0]).toMatchObject({ need: "8", qty: "14" });
  });

  it("purchase units are rounded up: 18 m at 6 m per length → 3 length", () => {
    const p = computePlan(input({
      machines: [machine("m1", "2026-12-20", [["ch", "18"]])],
      materials: index(mat({ id: "ch", unit: "m", purchaseUnit: "length", purchaseFactor: "6" })),
    }));
    expect(p.buy[0]).toMatchObject({ qty: "18", purchaseQty: "3", purchaseUnit: "length" });
    const q = computePlan(input({
      machines: [machine("m1", "2026-12-20", [["ch", "19"]])],
      materials: index(mat({ id: "ch", unit: "m", purchaseUnit: "length", purchaseFactor: "6" })),
    }));
    expect(q.buy[0]).toMatchObject({ purchaseQty: "4" });
  });

  it("urgent when the order-by date is today or earlier", () => {
    const p = computePlan(input({
      machines: [machine("m1", "2026-12-05", [["brg", "1"]])],
      materials: index(mat({ id: "brg", leadDays: 7 })),
    }));
    expect(p.buy[0]).toMatchObject({ by: "2026-11-28", urgent: true });
  });

  it("phasing-out parts are never suggested; still-needed ones become warnings; machines without a parts list too", () => {
    const p = computePlan(input({
      machines: [machine("m1", "2026-12-20", [["old", "1"]]), machine("m2", "2026-12-20", [], false)],
      materials: index(mat({ id: "old", status: "PHASING_OUT" })),
    }));
    expect(p.buy).toEqual([]);
    expect(p.warnings).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: "phasing_out", partNo: "OLD", machines: ["M1"] }),
      expect.objectContaining({ kind: "no_bom", machines: ["M2"] }),
    ]));
  });

  it("an in-house item without a parts list is a warning, not a silent zero", () => {
    const p = computePlan(input({
      machines: [machine("m1", "2026-12-20", [["bf", "1"]])],
      materials: index(mat({ id: "bf", kind: "MADE", buildDays: 2, bom: null })),
    }));
    expect(p.build[0]).toMatchObject({ qty: "1" });
    expect(p.warnings).toEqual([expect.objectContaining({ kind: "made_no_bom", partNo: "BF" })]);
  });
});
