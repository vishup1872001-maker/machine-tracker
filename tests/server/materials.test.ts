import { describe, it, expect, beforeEach } from "vitest";
import { prisma } from "@/server/db";
import { createMaterial, updateMaterial, listMaterials, getMaterial, listCategories } from "@/server/materials/materials.service";
import { resetDb } from "../helpers/db";
import { makeUser, makeSupplier } from "../helpers/factories";

const cable = { partNo: "cab-4c", name: "Control cable 4-core", category: "Electrical", stockUnit: "m", purchaseUnit: "roll", purchaseFactor: "100", minStock: "50" };

async function receive(materialId: string, qty: string, userId: string) {
  await prisma.stockMovement.create({ data: { materialId, qty, type: "RECEIPT", userId } });
}

describe("materials", () => {
  beforeEach(resetDb);

  it("stores part no. upper-case; duplicate in other case → part_no_taken", async () => {
    const admin = await makeUser("ADMIN");
    const m = await createMaterial(admin, cable);
    expect(m.partNo).toBe("CAB-4C");
    await expect(createMaterial(admin, { ...cable, partNo: "CAB-4c" })).rejects.toMatchObject({ code: "part_no_taken" });
  });

  it("purchase unit rules: needs a factor, must differ from stock unit, factor > 0 and ≤ 6 decimals", async () => {
    const admin = await makeUser("ADMIN");
    await expect(createMaterial(admin, { ...cable, purchaseFactor: "" })).rejects.toThrow();
    await expect(createMaterial(admin, { ...cable, partNo: "A", purchaseUnit: "m" })).rejects.toThrow();
    await expect(createMaterial(admin, { ...cable, partNo: "B", purchaseFactor: "0" })).rejects.toThrow();
    await expect(createMaterial(admin, { ...cable, partNo: "C", purchaseFactor: "0.1234567" })).rejects.toThrow();
    await expect(createMaterial(admin, { ...cable, partNo: "D", stockUnit: "kgs" })).rejects.toThrow();
    await expect(createMaterial(admin, { ...cable, partNo: "E", purchaseUnit: "", purchaseFactor: "" })).resolves.toBeTruthy();
  });

  it("a decimal comma is refused in minimum stock and conversion (12,5 is not 125)", async () => {
    const admin = await makeUser("ADMIN");
    await expect(createMaterial(admin, { ...cable, minStock: "12,5" })).rejects.toThrow();
    await expect(createMaterial(admin, { ...cable, partNo: "Q", purchaseFactor: "0,264" })).rejects.toThrow();
    expect((await createMaterial(admin, { ...cable, partNo: "R", minStock: "1,000" })).minStock.toString()).toBe("1000");
  });

  it("minStock must suit the unit: 2.5 pcs rejected", async () => {
    const admin = await makeUser("ADMIN");
    await expect(createMaterial(admin, { partNo: "BRG", name: "Bearing", stockUnit: "pcs", minStock: "2.5" })).rejects.toThrow();
    await expect(createMaterial(admin, { partNo: "BRG", name: "Bearing", stockUnit: "pcs", minStock: "-1" })).rejects.toThrow();
  });

  it("list shows on hand from movements and flags low stock; lowOnly filter; obsolete hidden", async () => {
    const admin = await makeUser("ADMIN");
    const a = await createMaterial(admin, cable);
    const b = await createMaterial(admin, { partNo: "BRG-6205", name: "Bearing 6205", stockUnit: "pcs", minStock: "10" });
    await createMaterial(admin, { partNo: "OLD-1", name: "Old part", stockUnit: "pcs", status: "OBSOLETE" });
    await receive(a.id, "300", admin.id);
    await receive(b.id, "4", admin.id);
    const rows = await listMaterials(admin, {});
    expect(rows.map((r) => r.partNo)).toEqual(["BRG-6205", "CAB-4C"]);
    expect(rows.find((r) => r.partNo === "CAB-4C")).toMatchObject({ onHand: "300", low: false });
    expect(rows.find((r) => r.partNo === "BRG-6205")).toMatchObject({ onHand: "4", low: true });
    expect((await listMaterials(admin, { lowOnly: true })).map((r) => r.partNo)).toEqual(["BRG-6205"]);
    expect((await listMaterials(admin, { includeObsolete: true }))).toHaveLength(3);
    expect((await listMaterials(admin, { search: "bearing" })).map((r) => r.partNo)).toEqual(["BRG-6205"]);
    expect(await listCategories()).toEqual(["Electrical"]);
  });

  it("stock unit is locked once stock has moved", async () => {
    const admin = await makeUser("ADMIN");
    const a = await createMaterial(admin, cable);
    await updateMaterial(admin, a.id, { ...cable, stockUnit: "L", purchaseUnit: "drum", purchaseFactor: "210" });
    await receive(a.id, "10", admin.id);
    await expect(updateMaterial(admin, a.id, { ...cable, stockUnit: "m" })).rejects.toMatchObject({ code: "unit_locked" });
    await expect(updateMaterial(admin, a.id, { ...cable, stockUnit: "L", purchaseUnit: "drum", purchaseFactor: "200", name: "Hydraulic oil" })).resolves.toBeTruthy();
  });

  it("preferred supplier must exist and not be archived; getMaterial returns it", async () => {
    const admin = await makeUser("ADMIN");
    const s = await makeSupplier();
    const m = await createMaterial(admin, { ...cable, preferredSupplierId: s.id });
    expect((await getMaterial(admin, m.id)).preferredSupplier?.name).toBe("Sharma Bearings");
    await prisma.supplier.update({ where: { id: s.id }, data: { archived: true } });
    await expect(createMaterial(admin, { ...cable, partNo: "X", preferredSupplierId: s.id })).rejects.toMatchObject({ code: "supplier_archived" });
  });

  it("shop floor can read but not create", async () => {
    const floor = await makeUser("SHOP_FLOOR");
    await expect(createMaterial(floor, cable)).rejects.toMatchObject({ status: 403 });
    expect(await listMaterials(floor, {})).toEqual([]);
  });

  it("MADE items: need a whole-number unit and build days; BOUGHT ignores build days", async () => {
    const admin = await makeUser("ADMIN");
    await expect(createMaterial(admin, { partNo: "BF-1", name: "Frame", stockUnit: "m", kind: "MADE", buildDays: "3" })).rejects.toThrow();
    await expect(createMaterial(admin, { partNo: "BF-2", name: "Frame", stockUnit: "pcs", kind: "MADE" })).rejects.toThrow();
    const made = await createMaterial(admin, { partNo: "BF-3", name: "Frame", stockUnit: "pcs", kind: "MADE", buildDays: "3" });
    expect(made).toMatchObject({ kind: "MADE", buildDays: 3 });
    const bought = await createMaterial(admin, { partNo: "BRG-X", name: "Bearing", stockUnit: "pcs", buildDays: "9" });
    expect(bought).toMatchObject({ kind: "BOUGHT", buildDays: null });
  });

  it("kind can't change once stock has moved (kind_locked)", async () => {
    const admin = await makeUser("ADMIN");
    const m = await createMaterial(admin, { partNo: "BF-4", name: "Frame", stockUnit: "pcs", kind: "MADE", buildDays: "3" });
    await receive(m.id, "1", admin.id);
    await expect(updateMaterial(admin, m.id, { partNo: "BF-4", name: "Frame", stockUnit: "pcs", kind: "BOUGHT" })).rejects.toMatchObject({ code: "kind_locked" });
  });
});
