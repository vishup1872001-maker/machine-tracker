import { describe, it, expect, beforeEach } from "vitest";
import { prisma } from "@/server/db";
import { createSupplier, updateSupplier, archiveSupplier, listSuppliers } from "@/server/suppliers/suppliers.service";
import { resetDb } from "../helpers/db";
import { makeUser } from "../helpers/factories";

describe("suppliers", () => {
  beforeEach(resetDb);

  it("create, search, update, archive; audited", async () => {
    const admin = await makeUser("ADMIN");
    const s = await createSupplier(admin, { name: "Sharma Bearings", contactPerson: "Mohan", phone: "98100 11111", leadTimeDays: "7" });
    await createSupplier(admin, { name: "Gupta Cables" });
    expect((await listSuppliers(admin, { search: "sharma" })).map((x) => x.name)).toEqual(["Sharma Bearings"]);
    await updateSupplier(admin, s.id, { name: "Sharma Bearings Co", leadTimeDays: "10" });
    await archiveSupplier(admin, s.id);
    expect((await listSuppliers(admin, {})).map((x) => x.name)).toEqual(["Gupta Cables"]);
    expect(await prisma.auditLog.count({ where: { entity: "supplier" } })).toBe(4);
  });

  it("STORE cannot write; bad email and lead time > 365 rejected", async () => {
    await expect(createSupplier(await makeUser("STORE"), { name: "X" })).rejects.toMatchObject({ status: 403 });
    const admin = await makeUser("ADMIN");
    await expect(createSupplier(admin, { name: "X", email: "nope" })).rejects.toThrow();
    await expect(createSupplier(admin, { name: "X", leadTimeDays: "400" })).rejects.toThrow();
  });
});
