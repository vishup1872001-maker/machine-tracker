import { describe, it, expect, beforeEach } from "vitest";
import { prisma } from "@/server/db";
import { getPlan } from "@/server/planning/planning.service";
import { machineNeeds } from "@/server/planning/needs";
import { createDraft, setLine, removeLine } from "@/server/bom/bom.service";
import { releaseVersion, previewRelease } from "@/server/bom/release.service";
import { receiveStock, issueStock } from "@/server/stock/stock.service";
import { startBuild } from "@/server/builds/builds.service";
import { resetDb } from "../helpers/db";
import { makeUser, makeOrderWithMachines, makeMaterial, makeMadeItem, makePerson, makeSupplier } from "../helpers/factories";

const TODAY = new Date("2026-12-02T00:00:00Z");

async function setup() {
  // 2 machines, target dispatch 2027-02-15, model build days 30 → need date 2027-01-16
  const { admin, order, machineIds } = await makeOrderWithMachines(2);
  const model = await prisma.machineModel.findUniqueOrThrow({ where: { code: "M-200" } });
  const store = await makeUser("STORE");
  const ramesh = await makePerson("Ramesh");
  const supplier = await prisma.supplier.update({ where: { id: (await makeSupplier("Gupta Cables")).id }, data: { leadTimeDays: 10 } });
  const cable = await prisma.material.update({ where: { id: (await makeMaterial({ partNo: "CAB-4C" })).id }, data: { preferredSupplierId: supplier.id } });
  const channel = await makeMaterial({ partNo: "CH-100", stockUnit: "m", purchaseUnit: "length", purchaseFactor: "6" });
  const frame = await makeMadeItem("BF-200", 4);
  const f = await createDraft(admin, { materialId: frame.id });
  await setLine(admin, f.id, { materialId: channel.id, qty: "14" });
  await releaseVersion(admin, f.id);
  const v1 = await createDraft(admin, { modelId: model.id });
  await setLine(admin, v1.id, { materialId: cable.id, qty: "12.5" });
  await setLine(admin, v1.id, { materialId: frame.id, qty: "1" });
  await releaseVersion(admin, v1.id);
  return { admin, store, ramesh, order, machineIds, model, cable, channel, frame };
}

describe("getPlan (from the database)", () => {
  beforeEach(resetDb);

  it("open orders → build frames and buy cable and steel with order-by dates", async () => {
    const { admin, store, cable } = await setup();
    await receiveStock(store, { materialId: cable.id, qty: "10", unit: "m" });
    const p = await getPlan(admin, TODAY);
    expect(p.build).toEqual([expect.objectContaining({ partNo: "BF-200", qty: "2", by: "2027-01-12", machines: ["M200-0001", "M200-0002"] })]);
    expect(p.buy).toEqual(expect.arrayContaining([
      expect.objectContaining({ partNo: "CAB-4C", need: "25", have: "10", qty: "15", by: "2027-01-06" }),
      expect.objectContaining({ partNo: "CH-100", need: "28", qty: "28", purchaseQty: "5", purchaseUnit: "length", by: "2027-01-12" }),
    ]));
  });

  it("issued parts, frames in stock and open builds all reduce the suggestions; admin only", async () => {
    const { admin, store, ramesh, cable, channel, frame, machineIds: [a] } = await setup();
    await receiveStock(store, { materialId: cable.id, qty: "12.5", unit: "m" });
    await issueStock(store, { materialId: cable.id, machineId: a, personId: ramesh.id, qty: "12.5" });
    await receiveStock(store, { materialId: channel.id, qty: "14", unit: "m" });
    await startBuild(store, { materialId: frame.id, qty: "1", personId: ramesh.id });
    const p = await getPlan(admin, TODAY);
    expect(p.build.find((r) => r.partNo === "BF-200")).toMatchObject({ qty: "1", beingBuilt: "1" });
    expect(p.buy.find((r) => r.partNo === "CAB-4C")).toMatchObject({ qty: "12.5" });
    expect(p.buy.find((r) => r.partNo === "CH-100")).toMatchObject({ qty: "14" });
    await expect(getPlan(store, TODAY)).rejects.toMatchObject({ status: 403 });
  });

  it("dispatched machines and cancelled orders are left out; machines without a parts list are warned about", async () => {
    const { admin, order, machineIds: [a, b] } = await setup();
    await prisma.machine.update({ where: { id: a }, data: { dispatchedAt: new Date() } });
    await prisma.machine.update({ where: { id: b }, data: { bomVersionId: null } });
    const p = await getPlan(admin, TODAY);
    expect(p.build).toEqual([]);
    expect(p.warnings).toEqual([expect.objectContaining({ kind: "no_bom", machines: ["M200-0002"] })]);
    await prisma.order.update({ where: { id: order.id }, data: { status: "CANCELLED" } });
    expect((await getPlan(admin, TODAY)).warnings).toEqual([]);
  });
});

describe("machineNeeds", () => {
  beforeEach(resetDb);

  it("needed vs issued, and excess to return after a version drops a part", async () => {
    const { admin, store, ramesh, model, cable, machineIds: [a] } = await setup();
    await receiveStock(store, { materialId: cable.id, qty: "20", unit: "m" });
    await issueStock(store, { materialId: cable.id, machineId: a, personId: ramesh.id, qty: "5" });
    const before = await machineNeeds(a);
    expect(before.rows.find((r) => r.partNo === "CAB-4C")).toMatchObject({ needed: "12.5", issued: "5", stillNeeded: "7.5", excess: "0" });
    expect(before.rows.find((r) => r.partNo === "BF-200")).toMatchObject({ needed: "1", issued: "0", stillNeeded: "1" });
    const v2 = await createDraft(admin, { modelId: model.id });
    await removeLine(admin, v2.id, cable.id);
    await releaseVersion(admin, v2.id);
    const after = await machineNeeds(a);
    expect(after.rows.find((r) => r.partNo === "CAB-4C")).toMatchObject({ needed: "0", issued: "5", stillNeeded: "0", excess: "5" });
  });
});

describe("release preview order-by dates", () => {
  beforeEach(resetDb);

  it("added parts show when to order them if the draft is released", async () => {
    const { admin, model } = await setup();
    const motor = await makeMaterial({ partNo: "MOT-3", stockUnit: "pcs", purchaseUnit: null, purchaseFactor: null });
    const v2 = await createDraft(admin, { modelId: model.id });
    await setLine(admin, v2.id, { materialId: motor.id, qty: "1" });
    const p = await previewRelease(admin, v2.id, TODAY);
    expect(p.added).toEqual([expect.objectContaining({ partNo: "MOT-3", total: "2", by: "2027-01-16" })]);
  });
});
