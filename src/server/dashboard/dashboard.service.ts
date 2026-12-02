import { prisma } from "@/server/db";
import { requireRole } from "@/server/auth/guard";
import type { SessionUser } from "@/server/auth/session";
import { DAY_MS, toDateOnly } from "@/server/dates";
import { daysLate } from "@/server/machines/late";
import { listMaterials } from "@/server/materials/materials.service";

export type Dashboard = {
  perStage: { stageId: string; name: string; count: number }[];
  late: { machineId: string; serialNo: string; orderId: string; customerName: string; targetDispatchDate: string; daysLate: number; stageName: string }[];
  dueThisWeek: number;
  openOrders: number;
  lowStock: { materialId: string; partNo: string; name: string; onHand: string; minStock: string; stockUnit: string }[];
  lowStockCount: number;
};

/** `today` is the factory's calendar date (UTC-midnight Date). */
export async function getDashboard(actor: SessionUser | null, today: Date): Promise<Dashboard> {
  requireRole(actor, "ADMIN");
  const stages = await prisma.stage.findMany({ orderBy: { sequence: "asc" } });
  const delivered = stages.find((s) => s.kind === "DELIVERED")!;
  const pipeline = stages.filter((s) => s.sequence < delivered.sequence);

  const counts = await prisma.machine.groupBy({ by: ["currentStageId"], _count: { _all: true }, where: { currentStageId: { in: pipeline.map((s) => s.id) }, order: { status: { not: "CANCELLED" } } } });
  const countOf = new Map(counts.map((c) => [c.currentStageId, c._count._all]));
  const perStage = pipeline
    .map((s) => ({ stageId: s.id, name: s.name, count: countOf.get(s.id) ?? 0, active: s.active }))
    .filter((s) => s.active || s.count > 0)
    .map(({ active: _a, ...s }) => s);

  const lateRows = await prisma.machine.findMany({
    where: { dispatchedAt: null, targetDispatchDate: { lt: today }, order: { status: { not: "CANCELLED" } } },
    include: { order: { include: { customer: { select: { name: true } } } }, currentStage: { select: { name: true } } },
    orderBy: { targetDispatchDate: "asc" },
    take: 200,
  });
  const late = lateRows.map((m) => ({
    machineId: m.id,
    serialNo: m.serialNo,
    orderId: m.orderId,
    customerName: m.order.customer.name,
    targetDispatchDate: toDateOnly(m.targetDispatchDate),
    daysLate: daysLate(m.targetDispatchDate, today),
    stageName: m.currentStage.name,
  }));

  const [dueThisWeek, openOrders] = await Promise.all([
    prisma.machine.count({ where: { dispatchedAt: null, targetDispatchDate: { gte: today, lt: new Date(today.getTime() + 7 * DAY_MS) }, order: { status: { not: "CANCELLED" } } } }),
    prisma.order.count({ where: { status: "OPEN" } }),
  ]);
  const low = await listMaterials(actor, { lowOnly: true });
  const lowStock = low.slice(0, 20).map((m) => ({ materialId: m.id, partNo: m.partNo, name: m.name, onHand: m.onHand, minStock: m.minStock, stockUnit: m.stockUnit }));
  return { perStage, late, dueThisWeek, openOrders, lowStock, lowStockCount: low.length };
}
