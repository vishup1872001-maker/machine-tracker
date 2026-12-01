import { describe, it, expect, beforeEach } from "vitest";
import { prisma } from "@/server/db";
import { resetDb } from "../helpers/db";
import { runSeed, DEFAULT_STAGES } from "../../prisma/seed";

const EXPECTED = [
  "Order confirmed", "Design", "Material procurement", "Fabrication", "Assembly",
  "Testing/QC", "Ready for dispatch", "Dispatched", "Delivered", "Installation", "Warranty",
];

describe("runSeed", () => {
  beforeEach(resetDb);

  it("creates the 11 default stages in order, idempotently", async () => {
    await runSeed();
    await runSeed();
    const stages = await prisma.stage.findMany({ orderBy: { sequence: "asc" } });
    expect(stages.map((s) => s.name)).toEqual(EXPECTED);
    expect(DEFAULT_STAGES.map((s) => s.name)).toEqual(EXPECTED);
  });

  it("marks exactly one Dispatched and one Delivered stage", async () => {
    await runSeed();
    expect(await prisma.stage.count({ where: { kind: "DISPATCHED" } })).toBe(1);
    expect(await prisma.stage.count({ where: { kind: "DELIVERED" } })).toBe(1);
    expect((await prisma.stage.findFirstOrThrow({ where: { kind: "DISPATCHED" } })).name).toBe("Dispatched");
  });

  it("creates exactly one ADMIN user and default settings", async () => {
    await runSeed();
    await runSeed();
    expect(await prisma.user.count({ where: { role: "ADMIN" } })).toBe(1);
    const keys = (await prisma.setting.findMany()).map((s) => s.key).sort();
    expect(keys).toEqual(["companyName", "currency"]);
  });

  it("stores the seed admin username lower-cased and trimmed, so it matches the login form", async () => {
    const before = process.env.SEED_ADMIN_USERNAME;
    process.env.SEED_ADMIN_USERNAME = "  Owner ";
    try {
      await runSeed();
      expect((await prisma.user.findFirstOrThrow({ where: { role: "ADMIN" } })).username).toBe("owner");
    } finally {
      process.env.SEED_ADMIN_USERNAME = before;
    }
  });
});
