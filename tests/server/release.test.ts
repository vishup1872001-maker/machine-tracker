import { describe, it, expect, beforeEach } from "vitest";
import { prisma } from "@/server/db";
import { createDraft, setLine, removeLine, currentVersionId } from "@/server/bom/bom.service";
import { previewRelease, releaseVersion } from "@/server/bom/release.service";
import { receiveStock, issueStock } from "@/server/stock/stock.service";
import { resetDb } from "../helpers/db";
import { makeUser, makeOrderWithMachines, makeMaterial, makeMadeItem, makePerson, stageByName } from "../helpers/factories";

async function setup() {
  const { admin, order, machineIds } = await makeOrderWithMachines(3);
  const model = await prisma.machineModel.findUniqueOrThrow({ where: { code: "M-200" } });
  const store = await makeUser("STORE");
  const ramesh = await makePerson("Ramesh");
  const cable = await makeMaterial({ partNo: "CAB-4C" });
  const motorOld = await makeMaterial({ partNo: "MOT-2.2", stockUnit: "pcs", purchaseUnit: null, purchaseFactor: null });
  const motorNew = await makeMaterial({ partNo: "MOT-3", stockUnit: "pcs", purchaseUnit: null, purchaseFactor: null });
  const v1 = await createDraft(admin, { modelId: model.id });
  await setLine(admin, v1.id, { materialId: cable.id, qty: "12.5" });
  await setLine(admin, v1.id, { materialId: motorOld.id, qty: "1" });
  await releaseVersion(admin, v1.id);
  return { admin, store, ramesh, order, machineIds, model, cable, motorOld, motorNew, v1 };
}

describe("release", () => {
  beforeEach(resetDb);

  it("first release puts every undispatched machine on v1", async () => {
    const { machineIds, v1 } = await setup();
    const ms = await prisma.machine.findMany({ where: { id: { in: machineIds } } });
    expect(ms.every((m) => m.bomVersionId === v1.id)).toBe(true);
  });

  it("preview: switching / staying counts, added and removed parts, rework for in-progress machines", async () => {
    const { admin, store, ramesh, model, cable, motorOld, motorNew, machineIds: [a, b, c] } = await setup();
    await receiveStock(store, { materialId: motorOld.id, qty: "3", unit: "pcs" });
    await issueStock(store, { materialId: motorOld.id, machineId: a, personId: ramesh.id, qty: "1" });
    await prisma.machine.update({ where: { id: c }, data: { dispatchedAt: new Date(), currentStageId: (await stageByName("Dispatched")).id } });
    const v2 = await createDraft(admin, { modelId: model.id }, "3 kW motor");
    await removeLine(admin, v2.id, motorOld.id);
    await setLine(admin, v2.id, { materialId: motorNew.id, qty: "1" });
    const p = await previewRelease(admin, v2.id);
    expect(p.switching.notStarted).toBe(1);
    expect(p.switching.inProgress.map((m) => m.machineId)).toEqual([a]);
    expect(p.staying).toBe(1);
    expect(p.added).toEqual([expect.objectContaining({ partNo: "MOT-3", qty: "1", total: "2" })]);
    expect(p.removed).toEqual([expect.objectContaining({ partNo: "MOT-2.2", onHand: "2", willPhaseOut: true })]);
    const rework = p.switching.inProgress[0];
    expect(rework.returnToStore).toEqual([expect.objectContaining({ partNo: "MOT-2.2", qty: "1" })]);
    expect(rework.toFit).toEqual([expect.objectContaining({ partNo: "MOT-3", qty: "1" })]);
    void b; void cable;
  });

  it("a part dropped in v2 and put back in v3 becomes active again (and the preview says so)", async () => {
    const { admin, model, motorOld } = await setup();
    const v2 = await createDraft(admin, { modelId: model.id });
    await removeLine(admin, v2.id, motorOld.id);
    await releaseVersion(admin, v2.id);
    expect((await prisma.material.findUniqueOrThrow({ where: { id: motorOld.id } })).status).toBe("PHASING_OUT");
    const v3 = await createDraft(admin, { modelId: model.id });
    await setLine(admin, v3.id, { materialId: motorOld.id, qty: "1" });
    const p = await previewRelease(admin, v3.id);
    expect(p.added).toEqual([expect.objectContaining({ partNo: "MOT-2.2", willReactivate: true })]);
    await releaseVersion(admin, v3.id);
    expect((await prisma.material.findUniqueOrThrow({ where: { id: motorOld.id } })).status).toBe("ACTIVE");
  });

  it("release switches undispatched machines only and phases out dropped parts not used elsewhere", async () => {
    const { admin, model, motorOld, motorNew, cable, v1, machineIds: [a, , c] } = await setup();
    await prisma.machine.update({ where: { id: c }, data: { dispatchedAt: new Date() } });
    const v2 = await createDraft(admin, { modelId: model.id });
    await removeLine(admin, v2.id, motorOld.id);
    await removeLine(admin, v2.id, cable.id);
    await setLine(admin, v2.id, { materialId: motorNew.id, qty: "1" });
    // cable is still used by another current list → must stay ACTIVE
    const frame = await makeMadeItem("BF-200");
    const fv = await createDraft(admin, { materialId: frame.id });
    await setLine(admin, fv.id, { materialId: cable.id, qty: "2" });
    await releaseVersion(admin, fv.id);
    await releaseVersion(admin, v2.id);
    expect(await currentVersionId({ modelId: model.id })).toBe(v2.id);
    expect((await prisma.bomVersion.findUniqueOrThrow({ where: { id: v1.id } })).status).toBe("OLD");
    expect((await prisma.machine.findUniqueOrThrow({ where: { id: a } })).bomVersionId).toBe(v2.id);
    expect((await prisma.machine.findUniqueOrThrow({ where: { id: c } })).bomVersionId).toBe(v1.id);
    expect((await prisma.material.findUniqueOrThrow({ where: { id: motorOld.id } })).status).toBe("PHASING_OUT");
    expect((await prisma.material.findUniqueOrThrow({ where: { id: cable.id } })).status).toBe("ACTIVE");
  });

  it("machines with no version yet switch too; cancelled orders don't", async () => {
    const { admin, model } = await setup();
    const { order, machineIds: [x] } = await makeOrderWithMachines(1);
    await prisma.machine.update({ where: { id: x }, data: { bomVersionId: null } });
    const { order: cancelled, machineIds: [y] } = await makeOrderWithMachines(1);
    await prisma.order.update({ where: { id: cancelled.id }, data: { status: "CANCELLED" } });
    const v2 = await createDraft(admin, { modelId: model.id });
    await releaseVersion(admin, v2.id);
    expect((await prisma.machine.findUniqueOrThrow({ where: { id: x } })).bomVersionId).toBe(v2.id);
    expect((await prisma.machine.findUniqueOrThrow({ where: { id: y } })).bomVersionId).not.toBe(v2.id);
    void order;
  });

  it("release during issue: both succeed, machine on the new version, movement kept", async () => {
    const { admin, store, ramesh, model, cable, machineIds: [a] } = await setup();
    await receiveStock(store, { materialId: cable.id, qty: "1", unit: "roll" });
    const v2 = await createDraft(admin, { modelId: model.id });
    await setLine(admin, v2.id, { materialId: cable.id, qty: "13" });
    const [rel, iss] = await Promise.allSettled([
      releaseVersion(admin, v2.id),
      issueStock(store, { materialId: cable.id, machineId: a, personId: ramesh.id, qty: "12.5" }),
    ]);
    expect(rel.status).toBe("fulfilled");
    expect(iss.status).toBe("fulfilled");
    expect((await prisma.machine.findUniqueOrThrow({ where: { id: a } })).bomVersionId).toBe(v2.id);
    expect(await prisma.stockMovement.count({ where: { machineId: a, type: "ISSUE" } })).toBe(1);
  });

  it("a released draft can't be released again; empty lists can't be released; admin only", async () => {
    const { admin, model, v1 } = await setup();
    await expect(releaseVersion(admin, v1.id)).rejects.toMatchObject({ code: "not_draft" });
    const v2 = await createDraft(admin, { modelId: model.id });
    await prisma.bomLine.deleteMany({ where: { bomVersionId: v2.id } });
    await expect(releaseVersion(admin, v2.id)).rejects.toMatchObject({ code: "empty_bom" });
    await expect(previewRelease(await makeUser("STORE"), v2.id)).rejects.toMatchObject({ status: 403 });
  });

  it("releasing a frame version leaves machines alone and reports frames in stock", async () => {
    const { admin, cable, machineIds: [a], v1 } = await setup();
    const frame = await makeMadeItem("BF-200");
    const f1 = await createDraft(admin, { materialId: frame.id });
    await setLine(admin, f1.id, { materialId: cable.id, qty: "2" });
    await releaseVersion(admin, f1.id);
    await prisma.stockMovement.create({ data: { materialId: frame.id, qty: "2", type: "BUILT", userId: admin.id } });
    const f2 = await createDraft(admin, { materialId: frame.id });
    await setLine(admin, f2.id, { materialId: cable.id, qty: "3" });
    expect(await previewRelease(admin, f2.id)).toMatchObject({ framesInStock: "2", openBuilds: 0 });
    await releaseVersion(admin, f2.id);
    expect((await prisma.machine.findUniqueOrThrow({ where: { id: a } })).bomVersionId).toBe(v1.id);
  });
});
