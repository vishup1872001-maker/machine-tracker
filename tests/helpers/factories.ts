import { prisma } from "@/server/db";
import { hashSecret } from "@/server/auth/password";
import type { Role } from "@/generated/prisma/client";
import type { SessionUser } from "@/server/auth/session";

/** Creates a user directly in the DB (bypasses validation) and returns its SessionUser shape. */
export async function makeUser(role: Role, opts: { username?: string; secret?: string; active?: boolean } = {}): Promise<SessionUser> {
  const u = await prisma.user.create({
    data: {
      name: `${role} user`,
      username: opts.username ?? `${role.toLowerCase()}-${Math.random().toString(36).slice(2, 8)}`,
      passwordHash: await hashSecret(opts.secret ?? "correct-secret-1"),
      role,
      active: opts.active ?? true,
    },
  });
  return { id: u.id, name: u.name, role: u.role };
}

export async function seedStages(): Promise<void> {
  const { DEFAULT_STAGES } = await import("../../prisma/seed");
  if ((await prisma.stage.count()) > 0) return;
  await prisma.stage.createMany({ data: DEFAULT_STAGES.map((s, i) => ({ name: s.name, kind: s.kind, sequence: (i + 1) * 10 })) });
}

export async function makeCustomer(name = "Anil Sharma") {
  return prisma.customer.create({ data: { name } });
}

export async function makeModel(code = "M-200", standardBuildDays = 30) {
  return prisma.machineModel.create({ data: { code, name: `Model ${code}`, standardBuildDays } });
}

/** Creates an order with `qty` machines of one model via the real service; returns ids. */
export async function makeOrderWithMachines(qty = 1, opts: { promised?: string } = {}) {
  const { createOrder } = await import("@/server/orders/orders.service");
  await seedStages();
  const admin = await makeUser("ADMIN");
  const customer = await makeCustomer();
  const model = (await prisma.machineModel.findUnique({ where: { code: "M-200" } })) ?? (await makeModel("M-200"));
  const order = await createOrder(admin, {
    customerId: customer.id, orderDate: "2026-12-01", promisedDeliveryDate: opts.promised ?? "2027-02-15",
    orderValue: "100000", lines: [{ modelId: model.id, qty }],
  });
  return { admin, order, machineIds: order.machines.map((m) => m.id) };
}

export async function stageByName(name: string) {
  return prisma.stage.findUniqueOrThrow({ where: { name } });
}

export async function makePerson(name = "Ramesh", team: string | null = "Assembly") {
  return prisma.person.create({ data: { name, team } });
}

export async function makeSupplier(name = "Sharma Bearings") {
  return prisma.supplier.create({ data: { name } });
}

export async function makeMaterial(over: Partial<{ partNo: string; name: string; stockUnit: string; purchaseUnit: string | null; purchaseFactor: string | null; minStock: string; status: "ACTIVE" | "PHASING_OUT" | "OBSOLETE" }> = {}) {
  return prisma.material.create({
    data: {
      partNo: over.partNo ?? `MAT-${Math.random().toString(36).slice(2, 7).toUpperCase()}`,
      name: over.name ?? "Control cable 4-core",
      stockUnit: over.stockUnit ?? "m",
      purchaseUnit: over.purchaseUnit === undefined ? "roll" : over.purchaseUnit,
      purchaseFactor: over.purchaseFactor === undefined ? "100" : over.purchaseFactor,
      minStock: over.minStock ?? "0",
      status: over.status ?? "ACTIVE",
    },
  });
}

export async function makeMadeItem(partNo = "BF-200", buildDays = 3) {
  return prisma.material.create({ data: { partNo, name: `Base frame ${partNo}`, stockUnit: "pcs", kind: "MADE", buildDays } });
}
