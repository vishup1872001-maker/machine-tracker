import { describe, it, expect } from "vitest";
import { Prisma } from "@/generated/prisma/client";
import { UNITS, isUnit, toStockQty, assertQtyForUnit, parseQty } from "@/server/stock/units";

const D = (v: string | number) => new Prisma.Decimal(v);
const cable = { stockUnit: "m" as const, purchaseUnit: "roll" as const, purchaseFactor: D("100") };
const angle = { stockUnit: "m" as const, purchaseUnit: "kg" as const, purchaseFactor: D("0.264") };
const sheet = { stockUnit: "sheet" as const, purchaseUnit: "kg" as const, purchaseFactor: D("0.013158") };
const bolts = { stockUnit: "pcs" as const, purchaseUnit: "box" as const, purchaseFactor: D("10") };

describe("units", () => {
  it("knows whole and decimal units", () => {
    expect(UNITS.pcs.whole).toBe(true);
    expect(UNITS.m.whole).toBe(false);
    expect(isUnit("kg")).toBe(true);
    expect(isUnit("kgs")).toBe(false);
  });

  it("3 roll × 100 = 300 m; 10 kg × 0.264 = 2.640 m; 1 box × 10 = 10 pcs", () => {
    expect(toStockQty(D(3), "roll", cable).toString()).toBe("300");
    expect(toStockQty(D(10), "kg", angle).toFixed(3)).toBe("2.640");
    expect(toStockQty(D(1), "box", bolts).toString()).toBe("10");
  });

  it("entering in the stock unit is unchanged", () => {
    expect(toStockQty(D("12.5"), "m", cable).toString()).toBe("12.5");
  });

  it("rounds converted decimals half-up to 3 places", () => {
    expect(toStockQty(D("1.2625"), "kg", { ...angle, purchaseFactor: D(1) }).toString()).toBe("1.263");
    expect(toStockQty(D("0.0005"), "kg", { ...angle, purchaseFactor: D(1) }).toString()).toBe("0.001");
  });

  it("80 kg into a sheet material → not_whole", () => {
    expect(() => toStockQty(D(80), "kg", sheet)).toThrow(expect.objectContaining({ code: "not_whole" }));
  });

  it("a third unit → wrong_unit", () => {
    expect(() => toStockQty(D(1), "drum", cable)).toThrow(expect.objectContaining({ code: "wrong_unit" }));
  });

  it("quantity rules: 2.5 pcs, 0, negatives and >3 decimals are bad", () => {
    expect(() => assertQtyForUnit(D("2.5"), "pcs")).toThrow(expect.objectContaining({ code: "bad_quantity" }));
    expect(() => assertQtyForUnit(D(0), "m")).toThrow(expect.objectContaining({ code: "bad_quantity" }));
    expect(() => assertQtyForUnit(D(-1), "m")).toThrow(expect.objectContaining({ code: "bad_quantity" }));
    expect(() => assertQtyForUnit(D("1.2345"), "m")).toThrow(expect.objectContaining({ code: "bad_quantity" }));
    expect(() => assertQtyForUnit(D("12.5"), "m")).not.toThrow();
    expect(() => assertQtyForUnit(D(3), "pcs")).not.toThrow();
  });

  it("parseQty refuses commas that can't be thousands separators (12,5 is not 125)", () => {
    for (const bad of ["12,5", "1,2,3", "12,50", "1,23.5,0", "0,264", "0,500"]) {
      expect(() => parseQty(bad)).toThrow(expect.objectContaining({ code: "bad_quantity" }));
    }
    expect(parseQty("1,00,000").toString()).toBe("100000");
    expect(parseQty("100,000.5").toString()).toBe("100000.5");
  });

  it("parseQty accepts separators and rejects text", () => {
    expect(parseQty("1,250.5").toString()).toBe("1250.5");
    expect(parseQty(" 12 ").toString()).toBe("12");
    expect(() => parseQty("abc")).toThrow(expect.objectContaining({ code: "bad_quantity" }));
    expect(() => parseQty("")).toThrow(expect.objectContaining({ code: "bad_quantity" }));
  });
});
