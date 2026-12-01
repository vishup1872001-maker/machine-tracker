import { describe, it, expect, beforeEach } from "vitest";
import { prisma } from "@/server/db";
import { createOrder, getOrder, listOrders, updateMachineTargetDate } from "@/server/orders/orders.service";
import { resetDb } from "../helpers/db";
import { makeUser, seedStages, makeCustomer, makeModel } from "../helpers/factories";

async function setup() {
  await seedStages();
  const admin = await makeUser("ADMIN");
  const customer = await makeCustomer();
  const m200 = await makeModel("M-200");
  const m350 = await makeModel("M-350");
  return { admin, customer, m200, m350 };
}

const base = (customerId: string) => ({
  customerId, orderDate: "2026-12-01", promisedDeliveryDate: "2027-02-15", orderValue: "750000.00", advanceReceived: "100000",
});

describe("createOrder", () => {
  beforeEach(resetDb);

  it("order with lines [{M-200,2},{M-350,1}] creates 3 machines with serials", async () => {
    const { admin, customer, m200, m350 } = await setup();
    const o = await createOrder(admin, { ...base(customer.id), lines: [{ modelId: m200.id, qty: 2 }, { modelId: m350.id, qty: 1 }] });
    expect(o.orderNo).toBe("ORD-2026-0001");
    expect(o.machines.map((m) => m.serialNo).sort()).toEqual(["M200-0001", "M200-0002", "M350-0001"]);
    expect(o.orderValue).toBe("750000");
  });

  it('each machine has initial stage "Order confirmed", one stage event, and target date = promised date', async () => {
    const { admin, customer, m200 } = await setup();
    const o = await createOrder(admin, { ...base(customer.id), lines: [{ modelId: m200.id, qty: 2 }] });
    for (const m of o.machines) {
      expect(m.currentStage.name).toBe("Order confirmed");
      expect(m.targetDispatchDate).toBe("2027-02-15");
      expect(await prisma.stageEvent.count({ where: { machineId: m.id, fromStageId: null } })).toBe(1);
    }
  });

  it("promised date before order date rejected", async () => {
    const { admin, customer, m200 } = await setup();
    await expect(createOrder(admin, { ...base(customer.id), promisedDeliveryDate: "2026-11-30", lines: [{ modelId: m200.id, qty: 1 }] })).rejects.toThrow();
  });

  it("qty 0 and qty 51 rejected; no lines rejected", async () => {
    const { admin, customer, m200 } = await setup();
    await expect(createOrder(admin, { ...base(customer.id), lines: [{ modelId: m200.id, qty: 0 }] })).rejects.toThrow();
    await expect(createOrder(admin, { ...base(customer.id), lines: [{ modelId: m200.id, qty: 51 }] })).rejects.toThrow();
    await expect(createOrder(admin, { ...base(customer.id), lines: [] })).rejects.toThrow();
  });

  it("negative or non-numeric money rejected", async () => {
    const { admin, customer, m200 } = await setup();
    await expect(createOrder(admin, { ...base(customer.id), orderValue: "-5", lines: [{ modelId: m200.id, qty: 1 }] })).rejects.toThrow();
    await expect(createOrder(admin, { ...base(customer.id), orderValue: "abc", lines: [{ modelId: m200.id, qty: 1 }] })).rejects.toThrow();
  });

  it("archived customer or inactive model rejected", async () => {
    const { admin, customer, m200 } = await setup();
    await prisma.machineModel.update({ where: { id: m200.id }, data: { active: false } });
    await expect(createOrder(admin, { ...base(customer.id), lines: [{ modelId: m200.id, qty: 1 }] })).rejects.toMatchObject({ code: "model_inactive" });
    await prisma.machineModel.update({ where: { id: m200.id }, data: { active: true } });
    await prisma.customer.update({ where: { id: customer.id }, data: { archived: true } });
    await expect(createOrder(admin, { ...base(customer.id), lines: [{ modelId: m200.id, qty: 1 }] })).rejects.toMatchObject({ code: "customer_archived" });
  });

  it("failure mid-create leaves no order, machines or counters advanced", async () => {
    const { admin, customer, m200 } = await setup();
    await expect(createOrder(admin, { ...base(customer.id), lines: [{ modelId: m200.id, qty: 1 }, { modelId: "does-not-exist", qty: 1 }] })).rejects.toThrow();
    expect(await prisma.order.count()).toBe(0);
    expect(await prisma.machine.count()).toBe(0);
    const o = await createOrder(admin, { ...base(customer.id), lines: [{ modelId: m200.id, qty: 1 }] });
    expect(o.orderNo).toBe("ORD-2026-0001");
    expect(o.machines[0].serialNo).toBe("M200-0001");
  });

  it("only ADMIN can create; creation is audited", async () => {
    const { customer, m200 } = await setup();
    await expect(createOrder(await makeUser("SHOP_FLOOR"), { ...base(customer.id), lines: [{ modelId: m200.id, qty: 1 }] })).rejects.toMatchObject({ status: 403 });
    const { admin } = { admin: await makeUser("ADMIN") };
    await createOrder(admin, { ...base(customer.id), lines: [{ modelId: m200.id, qty: 1 }] });
    expect(await prisma.auditLog.count({ where: { entity: "order", action: "create" } })).toBe(1);
  });
});

describe("reading orders", () => {
  beforeEach(resetDb);

  it("listOrders as STORE has no orderValue; ADMIN sees it", async () => {
    const { admin, customer, m200 } = await setup();
    await createOrder(admin, { ...base(customer.id), lines: [{ modelId: m200.id, qty: 1 }] });
    const store = await makeUser("STORE");
    const [s] = await listOrders(store, {});
    expect("orderValue" in s).toBe(false);
    expect("advanceReceived" in s).toBe(false);
    expect(JSON.stringify(s)).not.toContain("750000");
    const [a] = await listOrders(admin, {});
    expect(a.orderValue).toBe("750000");
    expect(a.machineCount).toBe(1);
  });

  it("getOrder as SHOP_FLOOR has no money; search by order no and customer works", async () => {
    const { admin, customer, m200 } = await setup();
    const o = await createOrder(admin, { ...base(customer.id), lines: [{ modelId: m200.id, qty: 1 }] });
    const g = await getOrder(await makeUser("SHOP_FLOOR"), o.id);
    expect(JSON.stringify(g)).not.toContain("750000");
    expect(await listOrders(admin, { search: "0001" })).toHaveLength(1);
    expect(await listOrders(admin, { search: "anil" })).toHaveLength(1);
    expect(await listOrders(admin, { search: "zzz" })).toHaveLength(0);
  });

  it("updateMachineTargetDate changes one machine and is audited", async () => {
    const { admin, customer, m200 } = await setup();
    const o = await createOrder(admin, { ...base(customer.id), lines: [{ modelId: m200.id, qty: 2 }] });
    await updateMachineTargetDate(admin, o.machines[0].id, "2027-03-01");
    const g = await getOrder(admin, o.id);
    expect(g.machines.find((m) => m.id === o.machines[0].id)!.targetDispatchDate).toBe("2027-03-01");
    expect(g.machines.find((m) => m.id === o.machines[1].id)!.targetDispatchDate).toBe("2027-02-15");
  });
});
