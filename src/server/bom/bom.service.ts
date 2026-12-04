import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/server/db";
import { audit } from "@/server/audit/audit";
import { requireRole } from "@/server/auth/guard";
import type { SessionUser } from "@/server/auth/session";
import { NotFoundError, ValidationError } from "@/server/errors";
import { assertQtyForUnit, isUnit, parseQty } from "@/server/stock/units";

/** A parts list belongs to a machine model or to a MADE material (design §15.1). */
export type BomOwner = { modelId: string } | { materialId: string };
type Tx = Prisma.TransactionClient;

const ownerWhere = (o: BomOwner) => ("modelId" in o ? { modelId: o.modelId } : { materialId: o.materialId });

export async function currentVersionId(owner: BomOwner, tx: Tx = prisma): Promise<string | null> {
  const v = await tx.bomVersion.findFirst({ where: { ...ownerWhere(owner), status: "CURRENT" }, select: { id: true } });
  return v?.id ?? null;
}

export async function listVersions(actor: SessionUser | null, owner: BomOwner) {
  requireRole(actor, "ADMIN", "STORE", "SHOP_FLOOR");
  const rows = await prisma.bomVersion.findMany({
    where: ownerWhere(owner), orderBy: { versionNo: "desc" },
    include: { releasedBy: { select: { name: true } }, _count: { select: { lines: true, machines: true } } },
  });
  return rows.map((v) => ({
    id: v.id, versionNo: v.versionNo, status: v.status, changeNote: v.changeNote, createdAt: v.createdAt.toISOString(),
    releasedAt: v.releasedAt?.toISOString() ?? null, releasedBy: v.releasedBy?.name ?? null, lineCount: v._count.lines, machineCount: v._count.machines,
  }));
}

export async function getVersion(actor: SessionUser | null, versionId: string) {
  requireRole(actor, "ADMIN", "STORE", "SHOP_FLOOR");
  const v = await prisma.bomVersion.findUnique({
    where: { id: versionId },
    include: {
      model: { select: { id: true, code: true, name: true } },
      material: { select: { id: true, partNo: true, name: true } },
      lines: { include: { material: { select: { id: true, partNo: true, name: true, stockUnit: true, kind: true, status: true } } } },
    },
  });
  if (!v) throw new NotFoundError();
  return {
    id: v.id, versionNo: v.versionNo, status: v.status, changeNote: v.changeNote,
    owner: v.model ? { type: "model" as const, id: v.model.id, code: v.model.code, name: v.model.name } : { type: "material" as const, id: v.material!.id, code: v.material!.partNo, name: v.material!.name },
    lines: v.lines
      .map((l) => ({ materialId: l.materialId, partNo: l.material.partNo, name: l.material.name, unit: l.material.stockUnit, kind: l.material.kind, status: l.material.status, qty: new Prisma.Decimal(l.qty).toString() }))
      .sort((a, b) => a.partNo.localeCompare(b.partNo)),
  };
}

async function lockOwner(tx: Tx, owner: BomOwner) {
  if ("modelId" in owner) await tx.$queryRaw`SELECT id FROM "machine_models" WHERE id = ${owner.modelId} FOR UPDATE`;
  else await tx.$queryRaw`SELECT id FROM "materials" WHERE id = ${owner.materialId} FOR UPDATE`;
}

export async function createDraft(actor: SessionUser | null, owner: BomOwner, changeNote?: string) {
  const admin = requireRole(actor, "ADMIN");
  return prisma.$transaction(async (tx) => {
    await lockOwner(tx, owner);
    if ("materialId" in owner) {
      const m = await tx.material.findUnique({ where: { id: owner.materialId } });
      if (!m) throw new NotFoundError();
      if (m.kind !== "MADE") throw new ValidationError("not_made", "Only in-house items have a parts list");
    } else if (!(await tx.machineModel.findUnique({ where: { id: owner.modelId } }))) throw new NotFoundError();
    if (await tx.bomVersion.findFirst({ where: { ...ownerWhere(owner), status: "DRAFT" } })) {
      throw new ValidationError("draft_exists", "There is already a draft — finish or delete it first");
    }
    const last = await tx.bomVersion.findFirst({ where: ownerWhere(owner), orderBy: { versionNo: "desc" } });
    const current = await tx.bomVersion.findFirst({ where: { ...ownerWhere(owner), status: "CURRENT" }, include: { lines: true } });
    const draft = await tx.bomVersion.create({
      data: {
        ...ownerWhere(owner), versionNo: (last?.versionNo ?? 0) + 1, status: "DRAFT", changeNote: changeNote?.trim() || null,
        lines: { create: (current?.lines ?? []).map((l) => ({ materialId: l.materialId, qty: l.qty })) },
      },
    });
    await audit(tx, { userId: admin.id, action: "create", entity: "bom_version", entityId: draft.id, after: { owner, versionNo: draft.versionNo, copiedFrom: current?.versionNo ?? null } });
    return draft;
  });
}

/** Locks the version row, then checks it is still a draft — so a release can't happen in between. */
async function draftFor(tx: Tx, versionId: string) {
  await tx.$queryRaw`SELECT id FROM "bom_versions" WHERE id = ${versionId} FOR UPDATE`;
  const v = await tx.bomVersion.findUnique({ where: { id: versionId } });
  if (!v) throw new NotFoundError();
  if (v.status !== "DRAFT") throw new ValidationError("not_draft", "Released versions can't be changed — make a new draft");
  return v;
}

export async function setLine(actor: SessionUser | null, versionId: string, input: { materialId: string; qty: string }) {
  const admin = requireRole(actor, "ADMIN");
  return prisma.$transaction(async (tx) => {
    const v = await draftFor(tx, versionId);
    const m = await tx.material.findUnique({ where: { id: input.materialId } });
    if (!m) throw new ValidationError("material_not_found", "Pick a material");
    if (m.status === "OBSOLETE") throw new ValidationError("material_inactive", "That material is obsolete");
    if (v.materialId) {
      if (m.id === v.materialId) throw new ValidationError("self_reference", "An item can't contain itself");
      if (m.kind === "MADE") throw new ValidationError("made_in_made", "An in-house unit can only contain bought parts");
    }
    const qty = parseQty(input.qty);
    if (!isUnit(m.stockUnit)) throw new ValidationError("bad_quantity");
    assertQtyForUnit(qty, m.stockUnit);
    const line = await tx.bomLine.upsert({
      where: { bomVersionId_materialId: { bomVersionId: v.id, materialId: m.id } },
      create: { bomVersionId: v.id, materialId: m.id, qty }, update: { qty },
    });
    await audit(tx, { userId: admin.id, action: "update", entity: "bom_version", entityId: v.id, after: { line: { partNo: m.partNo, qty: qty.toString() } } });
    return line;
  });
}

export async function removeLine(actor: SessionUser | null, versionId: string, materialId: string) {
  const admin = requireRole(actor, "ADMIN");
  await prisma.$transaction(async (tx) => {
    const v = await draftFor(tx, versionId);
    await tx.bomLine.deleteMany({ where: { bomVersionId: v.id, materialId } });
    await audit(tx, { userId: admin.id, action: "update", entity: "bom_version", entityId: v.id, after: { removed: materialId } });
  });
}

export async function setChangeNote(actor: SessionUser | null, versionId: string, note: string) {
  const admin = requireRole(actor, "ADMIN");
  await prisma.$transaction(async (tx) => {
    const v = await draftFor(tx, versionId);
    await tx.bomVersion.update({ where: { id: v.id }, data: { changeNote: note.trim() || null } });
    await audit(tx, { userId: admin.id, action: "update", entity: "bom_version", entityId: v.id, after: { changeNote: note } });
  });
}

export async function deleteDraft(actor: SessionUser | null, versionId: string) {
  const admin = requireRole(actor, "ADMIN");
  await prisma.$transaction(async (tx) => {
    const v = await draftFor(tx, versionId);
    await tx.bomVersion.delete({ where: { id: v.id } });
    await audit(tx, { userId: admin.id, action: "delete", entity: "bom_version", entityId: v.id, before: { versionNo: v.versionNo } });
  });
}
