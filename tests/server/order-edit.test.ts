import { describe, it, expect, beforeEach } from "vitest";
import { prisma } from "@/server/db";
import { updateOrder, setOrderCancelled, getOrder } from "@/server/orders/orders.service";
import { moveStage } from "@/server/machines/stages.service";
import { listFloorMachines } from "@/server/machines/floor.service";
import { getDashboard } from "@/server/dashboard/dashboard.service";
import { resetDb } from "../helpers/db";
import { makeUser, makeOrderWithMachines, makeCustomer, stageByName } from "../helpers/factories";

const edit = (o: { customer: { id: string } }, over: Record<string, string> = {}) => ({
  customerId: o.customer.id, orderDate: "2026-12-01", promisedDeliveryDate: "2027-02-15", orderValue: "100000", advanceReceived: "0", notes: "", ...over,
});

describe("updateOrder", () => {
  beforeEach(resetDb);

  it("records a later advance and corrected value; audited", async () => {
    const { admin, order } = await makeOrderWithMachines(1);
    await updateOrder(admin, order.id, edit(order, { orderValue: "120000", advanceReceived: "40000", notes: "Advance by NEFT" }));
    const o = await getOrder(admin, order.id);
    expect(o).toMatchObject({ orderValue: "120000", advanceReceived: "40000", notes: "Advance by NEFT" });
    expect(await prisma.auditLog.count({ where: { entity: "order", action: "update", entityId: order.id } })).toBe(1);
  });

  it("moving the promised date moves machine targets that followed it, keeps custom targets", async () => {
    const { admin, order, machineIds: [a, b] } = await makeOrderWithMachines(2);
    await prisma.machine.update({ where: { id: b }, data: { targetDispatchDate: new Date("2027-01-31T00:00:00Z") } });
    await updateOrder(admin, order.id, edit(order, { promisedDeliveryDate: "2027-03-10" }));
    const o = await getOrder(admin, order.id);
    expect(o.machines.find((m) => m.id === a)!.targetDispatchDate).toBe("2027-03-10");
    expect(o.machines.find((m) => m.id === b)!.targetDispatchDate).toBe("2027-01-31");
  });

  it("can switch customer; rejects promised < order date, archived customer, non-admin", async () => {
    const { admin, order } = await makeOrderWithMachines(1);
    const other = await makeCustomer("Meera Iyer");
    await updateOrder(admin, order.id, edit(order, { customerId: other.id }));
    expect((await getOrder(admin, order.id)).customer.name).toBe("Meera Iyer");
    await expect(updateOrder(admin, order.id, edit(order, { customerId: other.id, promisedDeliveryDate: "2026-11-01" }))).rejects.toThrow();
    const gone = await makeCustomer("Gone Ltd");
    await prisma.customer.update({ where: { id: gone.id }, data: { archived: true } });
    await expect(updateOrder(admin, order.id, edit(order, { customerId: gone.id }))).rejects.toMatchObject({ code: "customer_archived" });
    await expect(updateOrder(await makeUser("SHOP_FLOOR"), order.id, edit(order))).rejects.toMatchObject({ status: 403 });
  });
});

describe("cancel / reopen", () => {
  beforeEach(resetDb);

  it("needs a reason; cancelled machines leave the floor list and dashboard and cannot be moved; reopen restores", async () => {
    const { admin, order, machineIds: [a] } = await makeOrderWithMachines(1, { promised: "2026-12-05" });
    await expect(setOrderCancelled(admin, order.id, true, " ")).rejects.toMatchObject({ code: "reason_required" });
    await setOrderCancelled(admin, order.id, true, "Customer withdrew");
    expect((await getOrder(admin, order.id)).status).toBe("CANCELLED");
    const floor = await makeUser("SHOP_FLOOR");
    expect(await listFloorMachines(floor)).toHaveLength(0);
    const dash = await getDashboard(admin, new Date("2026-12-20T00:00:00Z"));
    expect(dash.late).toHaveLength(0);
    expect(dash.perStage.reduce((n, s) => n + s.count, 0)).toBe(0);
    expect(dash.openOrders).toBe(0);
    const m = await prisma.machine.findUniqueOrThrow({ where: { id: a } });
    await expect(moveStage(floor, { machineId: a, expectedFromStageId: m.currentStageId, toStageId: (await stageByName("Design")).id })).rejects.toMatchObject({ code: "order_cancelled" });
    await setOrderCancelled(admin, order.id, false, "Customer came back");
    expect((await getOrder(admin, order.id)).status).toBe("OPEN");
    expect(await listFloorMachines(floor)).toHaveLength(1);
    expect(await prisma.auditLog.count({ where: { entity: "order", entityId: order.id, action: "update" } })).toBe(2);
  });
});
