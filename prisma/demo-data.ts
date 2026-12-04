/**
 * Sample data so you can try the app straight away (trial only — docker-compose.trial.yml).
 * Runs only when the database has no customers yet, so it never touches real data.
 */
import "dotenv/config";
import { pathToFileURL } from "node:url";
import { prisma } from "../src/server/db";
import { hashSecret } from "../src/server/auth/password";
import { createOrder } from "../src/server/orders/orders.service";
import { moveStage } from "../src/server/machines/stages.service";
import { receiveStock, issueStock } from "../src/server/stock/stock.service";
import type { SessionUser } from "../src/server/auth/session";

export async function runDemoData(): Promise<"created" | "skipped"> {
  if ((await prisma.customer.count()) > 0) return "skipped";
  const adminRow = await prisma.user.findFirstOrThrow({ where: { role: "ADMIN" } });
  const owner: SessionUser = { id: adminRow.id, name: adminRow.name, role: "ADMIN" };

  const mkUser = async (username: string, name: string, role: "STORE" | "SHOP_FLOOR", pin: string) => {
    const u = await prisma.user.create({ data: { username, name, role, passwordHash: await hashSecret(pin) } });
    await prisma.person.create({ data: { name, userId: u.id } });
    return { id: u.id, name: u.name, role: u.role } as SessionUser;
  };
  const ravi = await mkUser("ravi", "Ravi (fabrication)", "SHOP_FLOOR", "4821");
  const store = await mkUser("sita", "Sita (store)", "STORE", "1234");
  const ramesh = await prisma.person.create({ data: { name: "Ramesh", team: "Assembly" } });

  const cust = (name: string, company: string, phone: string) => prisma.customer.create({ data: { name, company, phone } });
  const c1 = await cust("Anil Sharma", "Shakti Foods Pvt Ltd", "98450 12345");
  const c2 = await cust("Meera Iyer", "Coastal Agro Industries", "99001 23456");
  const c3 = await cust("Rajesh Patel", "Patel Spices", "98250 34567");

  const model = (code: string, name: string, days: number) => prisma.machineModel.create({ data: { code, name, standardBuildDays: days } });
  const mx = await model("M-200", "Ribbon Mixer 200 L", 30);
  const pv = await model("P-500", "Pulverizer 500 kg/h", 45);

  const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
  const o1 = await createOrder(owner, { customerId: c1.id, orderDate: day(-60), promisedDeliveryDate: day(-3), orderValue: "1850000", advanceReceived: "600000", lines: [{ modelId: mx.id, qty: 2 }], notes: "Sample order" });
  const o2 = await createOrder(owner, { customerId: c2.id, orderDate: day(-30), promisedDeliveryDate: day(20), orderValue: "2400000", advanceReceived: "800000", lines: [{ modelId: pv.id, qty: 1 }] });
  await createOrder(owner, { customerId: c3.id, orderDate: day(-5), promisedDeliveryDate: day(45), orderValue: "650000", lines: [{ modelId: mx.id, qty: 1 }] });

  const walk = async (machineId: string, steps: number) => {
    for (let i = 0; i < steps; i++) {
      const m = await prisma.machine.findUniqueOrThrow({ where: { id: machineId }, include: { currentStage: true } });
      const next = await prisma.stage.findFirst({ where: { active: true, sequence: { gt: m.currentStage.sequence } }, orderBy: { sequence: "asc" } });
      if (!next) return;
      await moveStage(i % 2 ? ravi : owner, { machineId, expectedFromStageId: m.currentStageId, toStageId: next.id });
    }
  };
  await walk(o1.machines[0].id, 4);
  await walk(o1.machines[1].id, 5);
  await walk(o2.machines[0].id, 3);

  const supplier = await prisma.supplier.create({ data: { name: "Gupta Cables", contactPerson: "Mohan Gupta", phone: "98100 11111", leadTimeDays: 7 } });
  const cable = await prisma.material.create({ data: { partNo: "CAB-4C", name: "Control cable 4-core", category: "Electrical", stockUnit: "m", purchaseUnit: "roll", purchaseFactor: "100", minStock: "50", binLocation: "R2-B3", preferredSupplierId: supplier.id } });
  const brg = await prisma.material.create({ data: { partNo: "BRG-6205", name: "Bearing 6205", category: "Bearings", stockUnit: "pcs", minStock: "10", binLocation: "R1-A1" } });
  await prisma.material.create({ data: { partNo: "OIL-68", name: "Hydraulic oil 68", category: "Consumables", stockUnit: "L", purchaseUnit: "drum", purchaseFactor: "210", minStock: "100", binLocation: "Y-1" } });
  await receiveStock(store, { materialId: cable.id, qty: "3", unit: "roll", supplierId: supplier.id, reference: "INV-114" });
  await receiveStock(store, { materialId: brg.id, qty: "4", unit: "pcs" });
  await issueStock(store, { materialId: cable.id, machineId: o1.machines[0].id, personId: ramesh.id, qty: "12.5" });
  return "created";
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runDemoData()
    .then((r) => console.log(r === "created" ? "Sample data added" : "Sample data skipped (database already has data)"))
    .finally(() => prisma.$disconnect());
}
