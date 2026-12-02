import { describe, it, expect, beforeEach } from "vitest";
import { prisma } from "@/server/db";
import { nextOrderNo, nextSerialNo } from "@/server/numbering/numbering";
import { resetDb } from "../helpers/db";

const d = (s: string) => new Date(`${s}T00:00:00Z`);

describe("nextOrderNo", () => {
  beforeEach(resetDb);

  it("first order of year is ORD-2026-0001, then 0002", async () => {
    expect(await prisma.$transaction((tx) => nextOrderNo(tx, d("2026-03-01")))).toBe("ORD-2026-0001");
    expect(await prisma.$transaction((tx) => nextOrderNo(tx, d("2026-03-02")))).toBe("ORD-2026-0002");
  });

  it("new year restarts at 0001", async () => {
    await prisma.$transaction((tx) => nextOrderNo(tx, d("2026-12-31")));
    expect(await prisma.$transaction((tx) => nextOrderNo(tx, d("2027-01-01")))).toBe("ORD-2027-0001");
  });

  it("a back-dated order after the new year continues the old year's sequence", async () => {
    await prisma.$transaction((tx) => nextOrderNo(tx, d("2026-12-30")));
    await prisma.$transaction((tx) => nextOrderNo(tx, d("2027-01-02")));
    expect(await prisma.$transaction((tx) => nextOrderNo(tx, d("2026-12-31")))).toBe("ORD-2026-0002");
  });

  it("rolled-back transaction does not consume a number", async () => {
    await expect(prisma.$transaction(async (tx) => { await nextOrderNo(tx, d("2026-05-01")); throw new Error("x"); })).rejects.toThrow();
    expect(await prisma.$transaction((tx) => nextOrderNo(tx, d("2026-05-01")))).toBe("ORD-2026-0001");
  });

  it("parallel allocation is unique", async () => {
    const results = await Promise.all(
      Array.from({ length: 50 }, () => prisma.$transaction((tx) => nextOrderNo(tx, d("2026-06-01")))),
    );
    expect(new Set(results).size).toBe(50);
    expect(results.sort().at(-1)).toBe("ORD-2026-0050");
  });
});

describe("nextSerialNo", () => {
  beforeEach(resetDb);

  it('serial strips dash: model "M-200" → "M200-0001"', async () => {
    expect(await prisma.$transaction((tx) => nextSerialNo(tx, "M-200"))).toBe("M200-0001");
    expect(await prisma.$transaction((tx) => nextSerialNo(tx, "M-200"))).toBe("M200-0002");
  });

  it("each model has its own sequence and it never resets", async () => {
    await prisma.$transaction((tx) => nextSerialNo(tx, "M-200"));
    expect(await prisma.$transaction((tx) => nextSerialNo(tx, "m 350"))).toBe("M350-0001");
  });

  it("grows past 9999 without breaking", async () => {
    await prisma.counter.create({ data: { key: "serial:M200", year: 0, value: 9999 } });
    expect(await prisma.$transaction((tx) => nextSerialNo(tx, "M-200"))).toBe("M200-10000");
  });
});
