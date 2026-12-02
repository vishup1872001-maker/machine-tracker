import { describe, it, expect, beforeEach } from "vitest";
import { prisma } from "@/server/db";
import {
  receiveStock, issueStock, returnStock, countStock, scrapStock, reverseMovement, onHand, issuedToMachine, listMovements,
} from "@/server/stock/stock.service";
import { getMaterial } from "@/server/materials/materials.service";
import { resetDb } from "../helpers/db";
import { makeUser, makeOrderWithMachines, makeMaterial, makePerson, makeSupplier, stageByName } from "../helpers/factories";

async function setup() {
  const { admin, order, machineIds } = await makeOrderWithMachines(2);
  const store = await makeUser("STORE");
  const ramesh = await makePerson("Ramesh");
  const cable = await makeMaterial({ partNo: "CAB-4C", stockUnit: "m", purchaseUnit: "roll", purchaseFactor: "100" });
  return { admin, store, ramesh, cable, order, m1: machineIds[0], m2: machineIds[1] };
}
const stock = async (id: string) => (await onHand(id)).toString();

describe("receive", () => {
  beforeEach(resetDb);

  it("3 roll records +300 m and keeps what was typed", async () => {
    const { store, cable } = await setup();
    const s = await makeSupplier();
    await receiveStock(store, { materialId: cable.id, qty: "3", unit: "roll", supplierId: s.id, reference: "INV-114" });
    expect(await stock(cable.id)).toBe("300");
    const mv = await prisma.stockMovement.findFirstOrThrow({ where: { materialId: cable.id } });
    expect(mv).toMatchObject({ type: "RECEIPT", enteredUnit: "roll", reference: "INV-114", supplierId: s.id });
    expect(mv.enteredQty?.toString()).toBe("3");
  });

  it("in the stock unit; a third unit → wrong_unit; 80 kg into sheets → not_whole", async () => {
    const { store, cable } = await setup();
    await receiveStock(store, { materialId: cable.id, qty: "12.5", unit: "m" });
    expect(await stock(cable.id)).toBe("12.5");
    await expect(receiveStock(store, { materialId: cable.id, qty: "1", unit: "drum" })).rejects.toMatchObject({ code: "wrong_unit" });
    const sheet = await makeMaterial({ partNo: "SS-2MM", stockUnit: "sheet", purchaseUnit: "kg", purchaseFactor: "0.013158" });
    await expect(receiveStock(store, { materialId: sheet.id, qty: "80", unit: "kg" })).rejects.toMatchObject({ code: "not_whole" });
  });

  it("receipt to an OBSOLETE material → material_inactive", async () => {
    const { store } = await setup();
    const old = await makeMaterial({ partNo: "OLD", status: "OBSOLETE" });
    await expect(receiveStock(store, { materialId: old.id, qty: "1", unit: "m" })).rejects.toMatchObject({ code: "material_inactive" });
  });
});

describe("issue / return", () => {
  beforeEach(resetDb);

  it("issue reduces stock, links machine and who took it", async () => {
    const { store, ramesh, cable, m1 } = await setup();
    await receiveStock(store, { materialId: cable.id, qty: "1", unit: "roll" });
    await issueStock(store, { materialId: cable.id, machineId: m1, personId: ramesh.id, qty: "12.5" });
    expect(await stock(cable.id)).toBe("87.5");
    expect(await issuedToMachine(m1)).toEqual([expect.objectContaining({ partNo: "CAB-4C", qty: "12.5", stockUnit: "m" })]);
    const [mv] = await listMovements(cable.id, {});
    expect(mv).toMatchObject({ type: "ISSUE", qty: "-12.5", personName: "Ramesh", userName: "STORE user", machineSerial: "M200-0001" });
  });

  it('insufficient_stock with a clear message ("Only 4 m in stock")', async () => {
    const { store, ramesh, cable, m1 } = await setup();
    await receiveStock(store, { materialId: cable.id, qty: "4", unit: "m" });
    await expect(issueStock(store, { materialId: cable.id, machineId: m1, personId: ramesh.id, qty: "5" }))
      .rejects.toMatchObject({ code: "insufficient_stock", message: expect.stringContaining("Only 4 m in stock") });
  });

  it("parallel issues never go negative", async () => {
    const { store, ramesh, cable, m1 } = await setup();
    await receiveStock(store, { materialId: cable.id, qty: "5", unit: "m" });
    const results = await Promise.allSettled(
      Array.from({ length: 5 }, () => issueStock(store, { materialId: cable.id, machineId: m1, personId: ramesh.id, qty: "5" })),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    for (const r of results.filter((r) => r.status === "rejected") as PromiseRejectedResult[]) expect(r.reason.code).toBe("insufficient_stock");
    expect(await stock(cable.id)).toBe("0");
  });

  it("2.5 pcs issue → bad_quantity", async () => {
    const { store, ramesh, m1 } = await setup();
    const brg = await makeMaterial({ partNo: "BRG", stockUnit: "pcs", purchaseUnit: null, purchaseFactor: null });
    await receiveStock(store, { materialId: brg.id, qty: "10", unit: "pcs" });
    await expect(issueStock(store, { materialId: brg.id, machineId: m1, personId: ramesh.id, qty: "2.5" })).rejects.toMatchObject({ code: "bad_quantity" });
  });

  it("issue needs a person who is active", async () => {
    const { store, cable, m1 } = await setup();
    await receiveStock(store, { materialId: cable.id, qty: "10", unit: "m" });
    await expect(issueStock(store, { materialId: cable.id, machineId: m1, personId: "", qty: "1" })).rejects.toMatchObject({ code: "person_required" });
    const gone = await prisma.person.create({ data: { name: "Left company", active: false } });
    await expect(issueStock(store, { materialId: cable.id, machineId: m1, personId: gone.id, qty: "1" })).rejects.toMatchObject({ code: "person_inactive" });
  });

  it("return_exceeds_issued; returning everything empties the machine's list; return needs returned-by", async () => {
    const { store, ramesh, cable, m1, m2 } = await setup();
    await receiveStock(store, { materialId: cable.id, qty: "10", unit: "m" });
    await issueStock(store, { materialId: cable.id, machineId: m1, personId: ramesh.id, qty: "3" });
    await expect(returnStock(store, { materialId: cable.id, machineId: m1, personId: ramesh.id, qty: "4" })).rejects.toMatchObject({ code: "return_exceeds_issued" });
    await expect(returnStock(store, { materialId: cable.id, machineId: m2, personId: ramesh.id, qty: "1" })).rejects.toMatchObject({ code: "return_exceeds_issued" });
    await expect(returnStock(store, { materialId: cable.id, machineId: m1, personId: "", qty: "1" })).rejects.toMatchObject({ code: "person_required" });
    await returnStock(store, { materialId: cable.id, machineId: m1, personId: ramesh.id, qty: "3" });
    expect(await issuedToMachine(m1)).toEqual([]);
    expect(await stock(cable.id)).toBe("10");
  });

  it("a missing machine or supplier gives a plain message, not a code", async () => {
    const { store, ramesh, cable } = await setup();
    await receiveStock(store, { materialId: cable.id, qty: "10", unit: "m" });
    await expect(issueStock(store, { materialId: cable.id, machineId: "", personId: ramesh.id, qty: "1" }))
      .rejects.toMatchObject({ code: "machine_required", message: "Choose the machine" });
    await expect(returnStock(store, { materialId: cable.id, machineId: "", personId: ramesh.id, qty: "1" }))
      .rejects.toMatchObject({ code: "machine_required", message: "Choose the machine" });
    await expect(issueStock(store, { materialId: cable.id, machineId: "nope", personId: ramesh.id, qty: "1" }))
      .rejects.toMatchObject({ code: "machine_required", message: "Choose the machine" });
    await expect(receiveStock(store, { materialId: cable.id, qty: "1", unit: "m", supplierId: "nope" }))
      .rejects.toMatchObject({ code: "supplier_not_found", message: "That supplier no longer exists — pick another" });
  });

  it("no issues to dispatched machines or cancelled orders", async () => {
    const { admin, store, ramesh, cable, order, m1, m2 } = await setup();
    await receiveStock(store, { materialId: cable.id, qty: "10", unit: "m" });
    await prisma.machine.update({ where: { id: m1 }, data: { dispatchedAt: new Date(), currentStageId: (await stageByName("Dispatched")).id } });
    await expect(issueStock(store, { materialId: cable.id, machineId: m1, personId: ramesh.id, qty: "1" })).rejects.toMatchObject({ code: "machine_dispatched" });
    await prisma.order.update({ where: { id: order.id }, data: { status: "CANCELLED" } });
    await expect(issueStock(store, { materialId: cable.id, machineId: m2, personId: ramesh.id, qty: "1" })).rejects.toMatchObject({ code: "order_cancelled" });
    void admin;
  });
});

describe("count / scrap / exact decimals", () => {
  beforeEach(resetDb);

  it("count with a difference needs a reason and records the difference; equal count records 0 and the count date", async () => {
    const { store, cable } = await setup();
    await receiveStock(store, { materialId: cable.id, qty: "300", unit: "m" });
    await expect(countStock(store, { materialId: cable.id, counted: "287.5" })).rejects.toMatchObject({ code: "reason_required" });
    expect(await countStock(store, { materialId: cable.id, counted: "287.5", reason: "Offcuts not recorded" })).toEqual({ difference: "-12.5" });
    expect(await stock(cable.id)).toBe("287.5");
    expect(await countStock(store, { materialId: cable.id, counted: "287.5" })).toEqual({ difference: "0" });
    expect((await getMaterial(store, cable.id)).lastCountedAt).not.toBeNull();
    await expect(countStock(store, { materialId: cable.id, counted: "-1", reason: "x" })).rejects.toMatchObject({ code: "bad_quantity" });
  });

  it("scrap needs a reason, cannot exceed stock, person optional", async () => {
    const { store, cable } = await setup();
    await receiveStock(store, { materialId: cable.id, qty: "5", unit: "m" });
    await expect(scrapStock(store, { materialId: cable.id, qty: "1", reason: " " })).rejects.toMatchObject({ code: "reason_required" });
    await expect(scrapStock(store, { materialId: cable.id, qty: "6", reason: "damaged" })).rejects.toMatchObject({ code: "insufficient_stock" });
    await scrapStock(store, { materialId: cable.id, qty: "2", reason: "Insulation cut" });
    expect(await stock(cable.id)).toBe("3");
  });

  it("0.1 + 0.2 = 0.3 exactly, then issuing 0.3 leaves exactly 0", async () => {
    const { store, ramesh, cable, m1 } = await setup();
    await receiveStock(store, { materialId: cable.id, qty: "0.1", unit: "m" });
    await receiveStock(store, { materialId: cable.id, qty: "0.2", unit: "m" });
    expect(await stock(cable.id)).toBe("0.3");
    await issueStock(store, { materialId: cable.id, machineId: m1, personId: ramesh.id, qty: "0.3" });
    expect(await stock(cable.id)).toBe("0");
  });
});

describe("reversal, permissions, audit, history", () => {
  beforeEach(resetDb);

  it("admin reverses once; a reversal that would go negative is refused; store cannot reverse", async () => {
    const { admin, store, ramesh, cable, m1 } = await setup();
    const rec = await receiveStock(store, { materialId: cable.id, qty: "10", unit: "m" });
    const iss = await issueStock(store, { materialId: cable.id, machineId: m1, personId: ramesh.id, qty: "4" });
    await expect(reverseMovement(store, { movementId: iss.id, reason: "wrong machine" })).rejects.toMatchObject({ status: 403 });
    await expect(reverseMovement(admin, { movementId: iss.id, reason: "" })).rejects.toMatchObject({ code: "reason_required" });
    await reverseMovement(admin, { movementId: iss.id, reason: "wrong machine" });
    expect(await stock(cable.id)).toBe("10");
    await expect(reverseMovement(admin, { movementId: iss.id, reason: "again" })).rejects.toMatchObject({ code: "already_reversed" });
    await issueStock(store, { materialId: cable.id, machineId: m1, personId: ramesh.id, qty: "8" });
    await expect(reverseMovement(admin, { movementId: rec.id, reason: "typo" })).rejects.toMatchObject({ code: "insufficient_stock" });
  });

  it("an issue that was partly returned cannot be reversed until the return is reversed", async () => {
    const { admin, store, ramesh, cable, m1 } = await setup();
    await receiveStock(store, { materialId: cable.id, qty: "10", unit: "m" });
    const iss = await issueStock(store, { materialId: cable.id, machineId: m1, personId: ramesh.id, qty: "5" });
    const ret = await returnStock(store, { materialId: cable.id, machineId: m1, personId: ramesh.id, qty: "3" });
    await expect(reverseMovement(admin, { movementId: iss.id, reason: "wrong machine" }))
      .rejects.toMatchObject({ code: "reverse_return_first", message: expect.stringContaining("3 m") });
    expect(await stock(cable.id)).toBe("8");
    await reverseMovement(admin, { movementId: ret.id, reason: "return was a mistake" });
    await reverseMovement(admin, { movementId: iss.id, reason: "wrong machine" });
    expect(await stock(cable.id)).toBe("10");
    expect(await issuedToMachine(m1)).toEqual([]);
  });

  it("shop floor cannot move stock; every write is audited", async () => {
    const { store, cable } = await setup();
    await expect(receiveStock(await makeUser("SHOP_FLOOR"), { materialId: cable.id, qty: "1", unit: "m" })).rejects.toMatchObject({ status: 403 });
    await receiveStock(store, { materialId: cable.id, qty: "1", unit: "m" });
    await countStock(store, { materialId: cable.id, counted: "1" });
    expect(await prisma.auditLog.count({ where: { entity: "stock_movement" } })).toBe(2);
  });

  it("history can be filtered by person", async () => {
    const { store, ramesh, cable, m1 } = await setup();
    const suresh = await makePerson("Suresh");
    await receiveStock(store, { materialId: cable.id, qty: "10", unit: "m" });
    await issueStock(store, { materialId: cable.id, machineId: m1, personId: ramesh.id, qty: "1" });
    await issueStock(store, { materialId: cable.id, machineId: m1, personId: suresh.id, qty: "2" });
    expect((await listMovements(cable.id, { personId: suresh.id })).map((m) => m.qty)).toEqual(["-2"]);
    expect(await listMovements(cable.id, {})).toHaveLength(3);
  });
});
