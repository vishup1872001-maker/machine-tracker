import { describe, it, expect, beforeEach } from "vitest";
import { prisma } from "@/server/db";
import { createDraft, setLine, removeLine, getVersion, listVersions, currentVersionId, setChangeNote, deleteDraft } from "@/server/bom/bom.service";
import { createOrder } from "@/server/orders/orders.service";
import { resetDb } from "../helpers/db";
import { makeUser, makeModel, makeMaterial, makeMadeItem, makeCustomer, seedStages } from "../helpers/factories";

async function setup() {
  await seedStages();
  const admin = await makeUser("ADMIN");
  const model = await makeModel("M-200");
  const cable = await makeMaterial({ partNo: "CAB-4C" });
  const brg = await makeMaterial({ partNo: "BRG-6205", stockUnit: "pcs", purchaseUnit: null, purchaseFactor: null });
  const frame = await makeMadeItem("BF-200");
  return { admin, model, cable, brg, frame };
}

/** Releases a draft directly (release service comes in Task 3). */
async function markCurrent(versionId: string) {
  await prisma.bomVersion.update({ where: { id: versionId }, data: { status: "CURRENT" } });
}

describe("parts lists", () => {
  beforeEach(resetDb);

  it("first draft is v1 and empty; lines can be added, changed and removed", async () => {
    const { admin, model, cable, brg } = await setup();
    const d = await createDraft(admin, { modelId: model.id }, "First design");
    expect(d).toMatchObject({ versionNo: 1, status: "DRAFT" });
    await setLine(admin, d.id, { materialId: cable.id, qty: "12.5" });
    await setLine(admin, d.id, { materialId: brg.id, qty: "4" });
    await setLine(admin, d.id, { materialId: brg.id, qty: "6" });
    await removeLine(admin, d.id, cable.id);
    const v = await getVersion(admin, d.id);
    expect(v.lines.map((l) => [l.partNo, l.qty])).toEqual([["BRG-6205", "6"]]);
    expect(v.changeNote).toBe("First design");
  });

  it("a second draft copies the current version; only one draft at a time", async () => {
    const { admin, model, cable } = await setup();
    const v1 = await createDraft(admin, { modelId: model.id });
    await setLine(admin, v1.id, { materialId: cable.id, qty: "12.5" });
    await markCurrent(v1.id);
    const v2 = await createDraft(admin, { modelId: model.id }, "Longer cable");
    expect(v2.versionNo).toBe(2);
    expect((await getVersion(admin, v2.id)).lines.map((l) => l.qty)).toEqual(["12.5"]);
    await expect(createDraft(admin, { modelId: model.id })).rejects.toMatchObject({ code: "draft_exists" });
    expect((await listVersions(admin, { modelId: model.id })).map((v) => [v.versionNo, v.status])).toEqual([[2, "DRAFT"], [1, "CURRENT"]]);
    expect(await currentVersionId({ modelId: model.id })).toBe(v1.id);
  });

  it("validates lines: whole units, made-in-made, self-reference, obsolete parts", async () => {
    const { admin, model, brg, frame } = await setup();
    const d = await createDraft(admin, { modelId: model.id });
    await expect(setLine(admin, d.id, { materialId: brg.id, qty: "2.5" })).rejects.toMatchObject({ code: "bad_quantity" });
    await setLine(admin, d.id, { materialId: frame.id, qty: "1" });
    const fd = await createDraft(admin, { materialId: frame.id });
    const other = await makeMadeItem("BF-300");
    await expect(setLine(admin, fd.id, { materialId: other.id, qty: "1" })).rejects.toMatchObject({ code: "made_in_made" });
    await expect(setLine(admin, fd.id, { materialId: frame.id, qty: "1" })).rejects.toMatchObject({ code: "self_reference" });
    const old = await makeMaterial({ partNo: "OLD", status: "OBSOLETE" });
    await expect(setLine(admin, d.id, { materialId: old.id, qty: "1" })).rejects.toMatchObject({ code: "material_inactive" });
  });

  it("only MADE materials can have a parts list", async () => {
    const { admin, brg } = await setup();
    await expect(createDraft(admin, { materialId: brg.id })).rejects.toMatchObject({ code: "not_made" });
  });

  it("released versions can't be edited; drafts can be deleted; store can't edit", async () => {
    const { admin, model, cable } = await setup();
    const v1 = await createDraft(admin, { modelId: model.id });
    await markCurrent(v1.id);
    await expect(setLine(admin, v1.id, { materialId: cable.id, qty: "1" })).rejects.toMatchObject({ code: "not_draft" });
    await expect(setChangeNote(admin, v1.id, "x")).rejects.toMatchObject({ code: "not_draft" });
    const v2 = await createDraft(admin, { modelId: model.id });
    await expect(createDraft(await makeUser("STORE"), { modelId: model.id })).rejects.toMatchObject({ status: 403 });
    await expect(setLine(await makeUser("STORE"), v2.id, { materialId: cable.id, qty: "1" })).rejects.toMatchObject({ status: 403 });
    await deleteDraft(admin, v2.id);
    expect(await listVersions(admin, { modelId: model.id })).toHaveLength(1);
    expect(await prisma.auditLog.count({ where: { entity: "bom_version" } })).toBeGreaterThan(0);
  });

  it("new orders' machines take the model's current version", async () => {
    const { admin, model } = await setup();
    const v1 = await createDraft(admin, { modelId: model.id });
    await markCurrent(v1.id);
    const c = await makeCustomer();
    const o = await createOrder(admin, { customerId: c.id, orderDate: "2026-12-01", promisedDeliveryDate: "2027-01-31", orderValue: "1", lines: [{ modelId: model.id, qty: 2 }] });
    const ms = await prisma.machine.findMany({ where: { orderId: o.id } });
    expect(ms.map((m) => m.bomVersionId)).toEqual([v1.id, v1.id]);
  });
});
