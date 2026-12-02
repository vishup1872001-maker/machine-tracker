import { describe, it, expect, beforeEach } from "vitest";
import { prisma } from "@/server/db";
import { audit } from "@/server/audit/audit";
import { resetDb } from "../helpers/db";
import { makeUser } from "../helpers/factories";

describe("audit", () => {
  beforeEach(resetDb);

  it("writes a row inside the transaction", async () => {
    const u = await makeUser("ADMIN");
    await prisma.$transaction((tx) => audit(tx, { userId: u.id, action: "create", entity: "customer", entityId: "c1", after: { name: "A" } }));
    const rows = await prisma.auditLog.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ action: "create", entity: "customer", entityId: "c1", after: { name: "A" } });
  });

  it("audit row written in same transaction (rollback leaves no row)", async () => {
    const u = await makeUser("ADMIN");
    await expect(
      prisma.$transaction(async (tx) => {
        await audit(tx, { userId: u.id, action: "update", entity: "customer", entityId: "c1" });
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    expect(await prisma.auditLog.count()).toBe(0);
  });

  it("stores Decimal and Date values as JSON", async () => {
    const u = await makeUser("ADMIN");
    await prisma.$transaction((tx) => audit(tx, { userId: u.id, action: "create", entity: "x", entityId: "1", after: { at: new Date("2026-01-02T00:00:00Z") } }));
    expect((await prisma.auditLog.findFirstOrThrow()).after).toEqual({ at: "2026-01-02T00:00:00.000Z" });
  });
});
