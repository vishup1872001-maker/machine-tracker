import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/server/db";
import { audit } from "@/server/audit/audit";
import { requireRole } from "@/server/auth/guard";
import type { SessionUser } from "@/server/auth/session";
import { NotFoundError, ValidationError } from "@/server/errors";
import { onHand } from "@/server/stock/stock.service";
import { getPlan } from "@/server/planning/planning.service";
import { todayInFactory } from "@/server/dates";

type Tx = Prisma.TransactionClient;
type Decimal = Prisma.Decimal;
const Dec = Prisma.Decimal;
export type PartRow = { materialId: string; partNo: string; name: string; unit: string; qty: string };

async function linesOf(versionId: string | null): Promise<Map<string, { qty: Decimal; partNo: string; name: string; unit: string }>> {
  if (!versionId) return new Map();
  const lines = await prisma.bomLine.findMany({ where: { bomVersionId: versionId }, include: { material: { select: { partNo: true, name: true, stockUnit: true } } } });
  return new Map(lines.map((l) => [l.materialId, { qty: new Dec(l.qty), partNo: l.material.partNo, name: l.material.name, unit: l.material.stockUnit }]));
}

async function materialInfo(id: string): Promise<{ partNo: string; name: string; unit: string }> {
  const x = await prisma.material.findUniqueOrThrow({ where: { id }, select: { partNo: true, name: true, stockUnit: true } });
  return { partNo: x.partNo, name: x.name, unit: x.stockUnit };
}

/** Machines a model release applies to: not dispatched, order still open (design §15.1). */
const switchingWhere = (modelId: string) => ({ modelId, dispatchedAt: null, order: { status: "OPEN" as const } });

/** Net quantity of each material issued to each of the given machines. */
async function issuedByMachine(machineIds: string[]): Promise<Map<string, Map<string, Decimal>>> {
  const rows = machineIds.length === 0 ? [] : await prisma.stockMovement.groupBy({
    by: ["machineId", "materialId"], where: { machineId: { in: machineIds }, type: { in: ["ISSUE", "RETURN"] } }, _sum: { qty: true },
  });
  const out = new Map<string, Map<string, Decimal>>();
  for (const r of rows) {
    const q = new Dec(r._sum.qty ?? 0).neg();
    if (q.isZero()) continue;
    if (!out.has(r.machineId!)) out.set(r.machineId!, new Map());
    out.get(r.machineId!)!.set(r.materialId, q);
  }
  return out;
}

async function usedInOtherCurrent(materialId: string, exceptOwner: { modelId?: string | null; materialId?: string | null }): Promise<boolean> {
  const n = await prisma.bomLine.count({
    where: {
      materialId,
      bomVersion: { status: "CURRENT", NOT: exceptOwner.modelId ? { modelId: exceptOwner.modelId } : { materialId: exceptOwner.materialId! } },
    },
  });
  return n > 0;
}

/** What releasing this draft would change. Computed only — nothing is saved (design §15.2). */
export async function previewRelease(actor: SessionUser | null, draftId: string, today: Date = todayInFactory()) {
  const admin = requireRole(actor, "ADMIN");
  const draft = await prisma.bomVersion.findUnique({ where: { id: draftId } });
  if (!draft) throw new NotFoundError();
  if (draft.status !== "DRAFT") throw new ValidationError("not_draft", "Only a draft can be released");
  const owner = draft.modelId ? { modelId: draft.modelId } : { materialId: draft.materialId! };
  const current = await prisma.bomVersion.findFirst({ where: { ...owner, status: "CURRENT" } });
  const [oldLines, newLines] = await Promise.all([linesOf(current?.id ?? null), linesOf(draft.id)]);

  let notStarted = 0, staying = 0;
  const inProgress: { machineId: string; serialNo: string; returnToStore: PartRow[]; toFit: PartRow[] }[] = [];
  let switchingCount = 0;
  let framesInStock: string | undefined, openBuilds: number | undefined;

  if (draft.modelId) {
    const machines = await prisma.machine.findMany({ where: switchingWhere(draft.modelId), select: { id: true, serialNo: true }, orderBy: { serialNo: "asc" } });
    switchingCount = machines.length;
    staying = await prisma.machine.count({ where: { modelId: draft.modelId, NOT: { id: { in: machines.map((m) => m.id) } } } });
    const issued = await issuedByMachine(machines.map((m) => m.id));
    for (const m of machines) {
      const held = issued.get(m.id);
      if (!held) { notStarted++; continue; }
      const returnToStore: PartRow[] = [];
      for (const [materialId, q] of held) {
        const need = newLines.get(materialId)?.qty ?? new Dec(0);
        if (q.gt(need)) {
          const mat: { partNo: string; name: string; unit: string } = oldLines.get(materialId) ?? newLines.get(materialId) ?? (await materialInfo(materialId));
          returnToStore.push({ materialId, partNo: mat.partNo, name: mat.name, unit: mat.unit, qty: q.minus(need).toString() });
        }
      }
      const toFit: PartRow[] = [];
      for (const [materialId, l] of newLines) {
        const delta = l.qty.minus(oldLines.get(materialId)?.qty ?? 0);
        if (delta.gt(0)) toFit.push({ materialId, partNo: l.partNo, name: l.name, unit: l.unit, qty: delta.toString() });
      }
      inProgress.push({ machineId: m.id, serialNo: m.serialNo, returnToStore, toFit });
    }
  } else {
    framesInStock = (await onHand(draft.materialId!)).toString();
    openBuilds = await prisma.buildJob.count({ where: { materialId: draft.materialId!, status: "OPEN" } });
  }

  // Order-by / start-by dates for added parts, from the buying plan run as if this draft were current.
  const plan = await getPlan(admin, today, { ...(draft.modelId ? { modelId: draft.modelId } : { materialId: draft.materialId! }), versionId: draft.id });
  const planRow = (id: string) => plan.buy.find((r) => r.materialId === id) ?? plan.build.find((r) => r.materialId === id);
  const newIds = [...newLines.keys()].filter((id) => !oldLines.has(id));
  const phasingOut = new Set((await prisma.material.findMany({ where: { id: { in: newIds }, status: "PHASING_OUT" }, select: { id: true } })).map((m) => m.id));
  const added = [...newLines].flatMap(([materialId, l]) => {
    const delta = l.qty.minus(oldLines.get(materialId)?.qty ?? 0);
    const r = planRow(materialId);
    return delta.gt(0) ? [{ materialId, partNo: l.partNo, name: l.name, unit: l.unit, qty: delta.toString(), total: delta.mul(switchingCount).toString(), by: r?.by ?? null, urgent: r?.urgent ?? false, willReactivate: phasingOut.has(materialId) }] : [];
  });
  const removed = [];
  for (const [materialId, l] of oldLines) {
    if (newLines.has(materialId)) continue;
    removed.push({ materialId, partNo: l.partNo, name: l.name, unit: l.unit, qty: l.qty.toString(), onHand: (await onHand(materialId)).toString(), willPhaseOut: !(await usedInOtherCurrent(materialId, owner)) });
  }
  return {
    draftId: draft.id, versionNo: draft.versionNo, owner,
    switching: { notStarted, inProgress }, staying, added, removed, framesInStock, openBuilds, emptyDraft: newLines.size === 0,
  };
}

/** Draft → current; machines switch; dropped parts no longer used anywhere are phased out. */
export async function releaseVersion(actor: SessionUser | null, draftId: string) {
  const admin = requireRole(actor, "ADMIN");
  return prisma.$transaction(async (tx: Tx) => {
    const pre = await tx.bomVersion.findUnique({ where: { id: draftId } });
    if (!pre) throw new NotFoundError();
    if (pre.modelId) await tx.$queryRaw`SELECT id FROM "machine_models" WHERE id = ${pre.modelId} FOR UPDATE`;
    else await tx.$queryRaw`SELECT id FROM "materials" WHERE id = ${pre.materialId} FOR UPDATE`;
    const locked = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "bom_versions" WHERE id = ${draftId} FOR UPDATE`;
    if (locked.length === 0) throw new NotFoundError();
    const draft = await tx.bomVersion.findUniqueOrThrow({ where: { id: draftId }, include: { lines: true } });
    if (draft.status !== "DRAFT") throw new ValidationError("not_draft", "Only a draft can be released");
    if (draft.lines.length === 0) throw new ValidationError("empty_bom", "Add at least one part before releasing");
    const owner = draft.modelId ? { modelId: draft.modelId } : { materialId: draft.materialId! };
    const old = await tx.bomVersion.findFirst({ where: { ...owner, status: "CURRENT" }, include: { lines: true } });
    if (old) await tx.bomVersion.update({ where: { id: old.id }, data: { status: "OLD" } });
    await tx.bomVersion.update({ where: { id: draft.id }, data: { status: "CURRENT", releasedAt: new Date(), releasedById: admin.id } });
    let switched = 0;
    if (draft.modelId) {
      switched = (await tx.machine.updateMany({ where: switchingWhere(draft.modelId), data: { bomVersionId: draft.id } })).count;
    }
    const kept = new Set(draft.lines.map((l) => l.materialId));
    const wasIn = new Set((old?.lines ?? []).map((l) => l.materialId));
    const putBack = [...kept].filter((id) => !wasIn.has(id));
    const reactivated = putBack.length === 0 ? [] : (await tx.material.findMany({ where: { id: { in: putBack }, status: "PHASING_OUT" }, select: { id: true } })).map((m) => m.id);
    if (reactivated.length) await tx.material.updateMany({ where: { id: { in: reactivated } }, data: { status: "ACTIVE" } });
    const phasedOut: string[] = [];
    for (const l of old?.lines ?? []) {
      if (kept.has(l.materialId)) continue;
      const stillUsed = await tx.bomLine.count({ where: { materialId: l.materialId, bomVersion: { status: "CURRENT" } } });
      if (stillUsed === 0) {
        const r = await tx.material.updateMany({ where: { id: l.materialId, status: "ACTIVE" }, data: { status: "PHASING_OUT" } });
        if (r.count) phasedOut.push(l.materialId);
      }
    }
    await audit(tx, { userId: admin.id, action: "update", entity: "bom_version", entityId: draft.id, after: { released: draft.versionNo, owner, switched, phasedOut, reactivated } });
    return { versionNo: draft.versionNo, switched, phasedOut, reactivated };
  });
}
