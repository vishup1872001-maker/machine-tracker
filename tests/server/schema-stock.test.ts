import { describe, it, expect, beforeEach } from "vitest";
import { prisma } from "@/server/db";
import { resetDb } from "../helpers/db";
import { makeUser, makeMaterial, makePerson } from "../helpers/factories";

describe("stock schema", () => {
  beforeEach(resetDb);

  it("part numbers are unique", async () => {
    await makeMaterial({ partNo: "BRG-6205" });
    await expect(makeMaterial({ partNo: "BRG-6205" })).rejects.toThrow();
  });

  it("a movement can be reversed only once (reversalOfId unique)", async () => {
    const u = await makeUser("ADMIN");
    const m = await makeMaterial();
    const first = await prisma.stockMovement.create({ data: { materialId: m.id, qty: "5", type: "RECEIPT", userId: u.id } });
    await prisma.stockMovement.create({ data: { materialId: m.id, qty: "-5", type: "RECEIPT", userId: u.id, reversalOfId: first.id } });
    await expect(prisma.stockMovement.create({ data: { materialId: m.id, qty: "-5", type: "RECEIPT", userId: u.id, reversalOfId: first.id } })).rejects.toThrow();
  });

  it("people exist without a login, and at most one person per login", async () => {
    const p = await makePerson("Ramesh");
    expect(p.userId).toBeNull();
    const u = await makeUser("STORE");
    await prisma.person.create({ data: { name: "Sita", userId: u.id } });
    await expect(prisma.person.create({ data: { name: "Sita 2", userId: u.id } })).rejects.toThrow();
  });
});
