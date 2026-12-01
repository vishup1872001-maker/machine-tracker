import { describe, it, expect, beforeEach } from "vitest";
import { prisma } from "@/server/db";
import { createCustomer, updateCustomer, listCustomers, archiveCustomer, getCustomer } from "@/server/customers/customers.service";
import { resetDb } from "../helpers/db";
import { makeUser } from "../helpers/factories";

describe("customers", () => {
  beforeEach(resetDb);

  it("creates and searches by name or company, case-insensitive", async () => {
    const admin = await makeUser("ADMIN");
    await createCustomer(admin, { name: "Anil Sharma", company: "Shakti Foods" });
    await createCustomer(admin, { name: "Meera Iyer", company: "Coastal Agro" });
    expect((await listCustomers(admin, { search: "shakti" })).map((c) => c.name)).toEqual(["Anil Sharma"]);
    expect((await listCustomers(admin, { search: "MEERA" })).map((c) => c.name)).toEqual(["Meera Iyer"]);
    expect(await listCustomers(admin, {})).toHaveLength(2);
  });

  it("SHOP_FLOOR cannot create customer (403)", async () => {
    const floor = await makeUser("SHOP_FLOOR");
    await expect(createCustomer(floor, { name: "X" })).rejects.toMatchObject({ status: 403 });
  });

  it("archived customers hidden by default", async () => {
    const admin = await makeUser("ADMIN");
    const c = await createCustomer(admin, { name: "Old Co" });
    await archiveCustomer(admin, c.id);
    expect(await listCustomers(admin, {})).toHaveLength(0);
    expect(await listCustomers(admin, { includeArchived: true })).toHaveLength(1);
  });

  it("rejects an empty name and a malformed email", async () => {
    const admin = await makeUser("ADMIN");
    await expect(createCustomer(admin, { name: "  " })).rejects.toThrow();
    await expect(createCustomer(admin, { name: "A", email: "not-an-email" })).rejects.toThrow();
  });

  it("update changes fields; each write produces one audit row", async () => {
    const admin = await makeUser("ADMIN");
    const c = await createCustomer(admin, { name: "A" });
    await updateCustomer(admin, c.id, { name: "A2", phone: "98450 12345" });
    expect((await getCustomer(admin, c.id)).phone).toBe("98450 12345");
    expect(await prisma.auditLog.count({ where: { entity: "customer" } })).toBe(2);
  });
});
