/** Fresh, known data for the browser tests. Runs against TEST_DATABASE_URL only. */
import { writeFileSync } from "node:fs";
import { prisma } from "../../src/server/db";
import { hashSecret } from "../../src/server/auth/password";
import { createOrder } from "../../src/server/orders/orders.service";
import { receiveStock } from "../../src/server/stock/stock.service";
import { createDraft, setLine } from "../../src/server/bom/bom.service";
import { releaseVersion } from "../../src/server/bom/release.service";
import { resetDb } from "../helpers/db";
import { DEFAULT_STAGES } from "../../prisma/seed";

async function main() {
  if (!process.env.DATABASE_URL?.includes("test")) throw new Error("Refusing to seed a non-test database");
  await resetDb();
  await prisma.stage.createMany({ data: DEFAULT_STAGES.map((s, i) => ({ name: s.name, kind: s.kind, sequence: (i + 1) * 10 })) });
  await prisma.setting.createMany({ data: [{ key: "currency", value: "INR" }, { key: "companyName", value: "Test Works" }] });
  const mk = async (username: string, role: "ADMIN" | "STORE" | "SHOP_FLOOR", secret: string, name: string) =>
    prisma.user.create({ data: { username, role, name, passwordHash: await hashSecret(secret) } });
  const admin = await mk("admin", "ADMIN", "admin-password-1", "Owner");
  await mk("ravi", "SHOP_FLOOR", "4821", "Ravi");
  const sita = await mk("sita", "STORE", "1234", "Sita");
  const customer = await prisma.customer.create({ data: { name: "Anil Sharma", company: "Shakti Foods" } });
  const model = await prisma.machineModel.create({ data: { code: "M-200", name: "Mixer 200", standardBuildDays: 30 } });
  const order = await createOrder({ id: admin.id, name: admin.name, role: "ADMIN" }, {
    customerId: customer.id, orderDate: "2026-12-01", promisedDeliveryDate: "2027-02-15", orderValue: "750000", lines: [{ modelId: model.id, qty: 2 }],
  });
  const fabrication = await prisma.stage.findUniqueOrThrow({ where: { name: "Fabrication" } });
  await prisma.machine.updateMany({ where: { orderId: order.id }, data: { currentStageId: fabrication.id } });
  // Phase 2: people and stock
  await prisma.person.createMany({ data: [{ name: "Ramesh", team: "Assembly" }, { name: "Suresh", team: "Fabrication" }] });
  const cable = await prisma.material.create({ data: { partNo: "CAB-4C", name: "Control cable 4-core", category: "Electrical", stockUnit: "m", purchaseUnit: "roll", purchaseFactor: "100", minStock: "50", binLocation: "R2-B3" } });
  const brg = await prisma.material.create({ data: { partNo: "BRG-6205", name: "Bearing 6205", category: "Bearings", stockUnit: "pcs", minStock: "10", binLocation: "R1-A1" } });
  const sitaUser = { id: sita.id, name: sita.name, role: "STORE" as const };
  await receiveStock(sitaUser, { materialId: cable.id, qty: "3", unit: "roll" });
  await receiveStock(sitaUser, { materialId: brg.id, qty: "4", unit: "pcs" });
  // Phase 3: steel channel and an in-house base frame with its own released parts list (the model's list is made in the test)
  const channel = await prisma.material.create({ data: { partNo: "CH-100", name: "MS channel 100x50", category: "Steel", stockUnit: "m", purchaseUnit: "length", purchaseFactor: "6", binLocation: "S1" } });
  const frame = await prisma.material.create({ data: { partNo: "BF-200", name: "Base frame BF-200", stockUnit: "pcs", kind: "MADE", buildDays: 3, binLocation: "F1" } });
  const adminUser = { id: admin.id, name: admin.name, role: "ADMIN" as const };
  const fv = await createDraft(adminUser, { materialId: frame.id }, "First frame design");
  await setLine(adminUser, fv.id, { materialId: channel.id, qty: "14" });
  await releaseVersion(adminUser, fv.id);
  writeFileSync("tests/e2e/.state.json", JSON.stringify({ orderId: order.id, machines: order.machines.map((m) => ({ id: m.id, serialNo: m.serialNo })), cableId: cable.id, bearingId: brg.id, channelId: channel.id, frameId: frame.id }));
}

main().finally(() => prisma.$disconnect());
