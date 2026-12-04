import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/server/db";
import { requireRole } from "@/server/auth/guard";
import type { SessionUser } from "@/server/auth/session";
import { toDateOnly, todayInFactory } from "@/server/dates";
import { computePlan, addDays, type Plan, type PlanInput, type PlanMaterial } from "./plan";

const Dec = Prisma.Decimal;
/** "What if this draft were current?" — used by the release preview. */
export type VersionOverride = { modelId?: string; materialId?: string; versionId: string };

/** Loads open orders, parts lists, stock and builds, then runs the pure planner (design §15.4). */
export async function getPlan(actor: SessionUser | null, today: Date = todayInFactory(), override?: VersionOverride): Promise<Plan & { today: string }> {
  requireRole(actor, "ADMIN");
  const todayStr = toDateOnly(today);

  const machines = await prisma.machine.findMany({
    where: { dispatchedAt: null, order: { status: "OPEN" } },
    select: { id: true, serialNo: true, modelId: true, bomVersionId: true, targetDispatchDate: true, model: { select: { standardBuildDays: true } } },
  });
  const versionOf = (m: (typeof machines)[number]) => (override?.modelId && override.modelId === m.modelId ? override.versionId : m.bomVersionId);

  const madeItems = await prisma.material.findMany({ where: { kind: "MADE" }, select: { id: true } });
  const madeVersion = new Map<string, string>();
  for (const v of await prisma.bomVersion.findMany({ where: { status: "CURRENT", materialId: { in: madeItems.map((m) => m.id) } }, select: { id: true, materialId: true } })) madeVersion.set(v.materialId!, v.id);
  if (override?.materialId) madeVersion.set(override.materialId, override.versionId);

  const versionIds = [...new Set([...machines.map(versionOf).filter((x): x is string => !!x), ...madeVersion.values()])];
  const lines = await prisma.bomLine.findMany({ where: { bomVersionId: { in: versionIds } } });
  const linesBy = new Map<string, { materialId: string; qty: string }[]>();
  for (const l of lines) {
    if (!linesBy.has(l.bomVersionId)) linesBy.set(l.bomVersionId, []);
    linesBy.get(l.bomVersionId)!.push({ materialId: l.materialId, qty: new Dec(l.qty).toString() });
  }

  const issuedRows = await prisma.stockMovement.groupBy({
    by: ["machineId", "materialId"], where: { machineId: { in: machines.map((m) => m.id) }, type: { in: ["ISSUE", "RETURN"] } }, _sum: { qty: true },
  });
  const issued: PlanInput["issued"] = {};
  for (const r of issuedRows) (issued[r.machineId!] ??= {})[r.materialId] = new Dec(r._sum.qty ?? 0).neg().toString();

  const [materials, stock, builds] = await Promise.all([
    prisma.material.findMany({ include: { preferredSupplier: { select: { leadTimeDays: true } } } }),
    prisma.stockMovement.groupBy({ by: ["materialId"], _sum: { qty: true } }),
    prisma.buildJob.findMany({ where: { status: "OPEN" }, select: { materialId: true, qty: true, finishedQty: true } }),
  ]);
  const onHand = new Map(stock.map((s) => [s.materialId, new Dec(s._sum.qty ?? 0).toString()]));
  const openBuilds: Record<string, number> = {};
  for (const b of builds) openBuilds[b.materialId] = (openBuilds[b.materialId] ?? 0) + (b.qty - b.finishedQty);

  const mats: Record<string, PlanMaterial> = {};
  for (const m of materials) {
    mats[m.id] = {
      id: m.id, partNo: m.partNo, name: m.name, unit: m.stockUnit, kind: m.kind, status: m.status, minStock: new Dec(m.minStock).toString(),
      onHand: onHand.get(m.id) ?? "0", purchaseUnit: m.purchaseUnit, purchaseFactor: m.purchaseFactor?.toString() ?? null,
      leadDays: m.leadTimeDays ?? m.preferredSupplier?.leadTimeDays ?? 0, buildDays: m.buildDays,
      bom: m.kind === "MADE" ? (madeVersion.has(m.id) ? (linesBy.get(madeVersion.get(m.id)!) ?? []) : null) : null,
    };
  }

  const plan = computePlan({
    today: todayStr,
    machines: machines.map((m) => {
      const v = versionOf(m);
      return { id: m.id, serialNo: m.serialNo, hasBom: !!v, lines: v ? (linesBy.get(v) ?? []) : [], needDate: addDays(toDateOnly(m.targetDispatchDate), -m.model.standardBuildDays) };
    }),
    issued, materials: mats, openBuilds,
  });
  return { ...plan, today: todayStr };
}
