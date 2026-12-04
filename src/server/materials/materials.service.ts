import { z } from "zod";
import { Prisma, type MaterialStatus } from "@/generated/prisma/client";
import { prisma } from "@/server/db";
import { audit } from "@/server/audit/audit";
import { requireRole } from "@/server/auth/guard";
import type { SessionUser } from "@/server/auth/session";
import { NotFoundError, ValidationError } from "@/server/errors";
import { UNITS, isUnit, type UnitCode } from "@/server/stock/units";

const Dec = Prisma.Decimal;
const opt = (max: number) => z.string().trim().max(max).optional().transform((v) => (v ? v : null));
const GROUPED = /^([1-9]\d{0,2}(,\d{3})+|[1-9]\d?(,\d{2})*,\d{3})(\.\d+)?$/;
/** Strips thousands separators only; a decimal comma ("12,5") is left in place so validation refuses it. */
const decimalString = (s: unknown) => {
  const t = String(s ?? "").trim();
  return t.includes(",") && !GROUPED.test(t) ? t : t.replace(/,/g, "");
};

export const MaterialInput = z
  .object({
    partNo: z.string().trim().toUpperCase().regex(/^[A-Z0-9._/-]{1,40}$/, "Use letters, digits and . _ / - (max 40)"),
    name: z.string().trim().min(1).max(200),
    category: opt(60),
    stockUnit: z.string().refine(isUnit, "Unknown unit"),
    purchaseUnit: z.string().optional().transform((v) => (v ? v : null)).refine((v) => v === null || isUnit(v), "Unknown unit"),
    purchaseFactor: z.union([z.string(), z.number()]).optional().transform((v) => (v === undefined || decimalString(v) === "" ? null : decimalString(v))),
    binLocation: opt(40),
    minStock: z.union([z.string(), z.number()]).optional().transform((v) => decimalString(v ?? "0") || "0"),
    preferredSupplierId: z.string().optional().transform((v) => (v ? v : null)),
    leadTimeDays: z.union([z.string(), z.number()]).optional()
      .transform((v) => (v === undefined || v === "" ? null : Number(v)))
      .pipe(z.number().int().min(0).max(365).nullable()),
    status: z.enum(["ACTIVE", "PHASING_OUT", "OBSOLETE"]).optional().default("ACTIVE"),
    kind: z.enum(["BOUGHT", "MADE"]).optional().default("BOUGHT"),
    buildDays: z.union([z.string(), z.number()]).optional()
      .transform((v) => (v === undefined || v === "" ? null : Number(v)))
      .pipe(z.number().int().min(0).max(365).nullable()),
    notes: opt(5000),
  })
  .superRefine((m, ctx) => {
    if (m.purchaseUnit) {
      if (m.purchaseUnit === m.stockUnit) ctx.addIssue({ code: "custom", path: ["purchaseUnit"], message: "Purchase unit must differ from stock unit" });
      if (!m.purchaseFactor || !/^\d+(\.\d{1,6})?$/.test(m.purchaseFactor) || new Dec(m.purchaseFactor).lte(0)) {
        ctx.addIssue({ code: "custom", path: ["purchaseFactor"], message: "Give how many stock units one purchase unit is (max 6 decimals)" });
      }
    } else if (m.purchaseFactor) {
      ctx.addIssue({ code: "custom", path: ["purchaseFactor"], message: "Conversion given without a purchase unit" });
    }
    if (m.kind === "MADE") {
      if (!UNITS[m.stockUnit as UnitCode]?.whole) ctx.addIssue({ code: "custom", path: ["stockUnit"], message: "An in-house unit is counted in whole numbers (pcs, set…)" });
      if (m.buildDays === null) ctx.addIssue({ code: "custom", path: ["buildDays"], message: "Give the build time in days" });
    }
    if (!/^\d+(\.\d{1,3})?$/.test(m.minStock) || (UNITS[m.stockUnit as UnitCode]?.whole && !new Dec(m.minStock).isInteger())) {
      ctx.addIssue({ code: "custom", path: ["minStock"], message: "Minimum stock must be a non-negative amount in the stock unit" });
    }
  });
export type MaterialInput = z.input<typeof MaterialInput>;
type MaterialData = z.output<typeof MaterialInput>;

async function checkRefs(data: MaterialData, exceptId?: string) {
  const dup = await prisma.material.findUnique({ where: { partNo: data.partNo } });
  if (dup && dup.id !== exceptId) throw new ValidationError("part_no_taken", "That part number is already used");
  if (data.preferredSupplierId) {
    const s = await prisma.supplier.findUnique({ where: { id: data.preferredSupplierId } });
    if (!s) throw new ValidationError("supplier_not_found");
    if (s.archived) throw new ValidationError("supplier_archived", "That supplier is archived");
  }
}

const toDb = (d: MaterialData) => ({
  partNo: d.partNo, name: d.name, category: d.category, stockUnit: d.stockUnit, purchaseUnit: d.purchaseUnit,
  purchaseFactor: d.purchaseFactor, binLocation: d.binLocation, minStock: d.minStock,
  preferredSupplierId: d.preferredSupplierId, leadTimeDays: d.leadTimeDays, status: d.status as MaterialStatus, notes: d.notes,
  kind: d.kind, buildDays: d.kind === "MADE" ? d.buildDays : null,
});

export async function createMaterial(actor: SessionUser | null, input: MaterialInput) {
  const admin = requireRole(actor, "ADMIN");
  const data = MaterialInput.parse(input);
  await checkRefs(data);
  return prisma.$transaction(async (tx) => {
    const m = await tx.material.create({ data: toDb(data) });
    await audit(tx, { userId: admin.id, action: "create", entity: "material", entityId: m.id, after: m });
    return m;
  });
}

export async function updateMaterial(actor: SessionUser | null, id: string, input: MaterialInput) {
  const admin = requireRole(actor, "ADMIN");
  const data = MaterialInput.parse(input);
  await checkRefs(data, id);
  return prisma.$transaction(async (tx) => {
    const before = await tx.material.findUnique({ where: { id } });
    if (!before) throw new NotFoundError();
    const used = (await tx.stockMovement.count({ where: { materialId: id } })) > 0;
    if (before.stockUnit !== data.stockUnit && used) {
      throw new ValidationError("unit_locked", "The stock unit can't change once stock has moved");
    }
    if (before.kind !== data.kind && (used || (await tx.bomLine.count({ where: { materialId: id } })) > 0 || (await tx.bomVersion.count({ where: { materialId: id } })) > 0)) {
      throw new ValidationError("kind_locked", "Bought / made in-house can't change once the item is used");
    }
    const m = await tx.material.update({ where: { id }, data: toDb(data) });
    await audit(tx, { userId: admin.id, action: "update", entity: "material", entityId: id, before, after: m });
    return m;
  });
}

export type MaterialRow = {
  id: string; partNo: string; name: string; category: string | null; stockUnit: string; purchaseUnit: string | null;
  purchaseFactor: string | null; binLocation: string | null; minStock: string; onHand: string; low: boolean; status: MaterialStatus;
  kind: "BOUGHT" | "MADE"; buildDays: number | null;
};

type Raw = Prisma.MaterialGetPayload<object>;
function toRow(m: Raw, onHand: Prisma.Decimal): MaterialRow {
  const min = new Dec(m.minStock);
  return {
    id: m.id, partNo: m.partNo, name: m.name, category: m.category, stockUnit: m.stockUnit, purchaseUnit: m.purchaseUnit,
    purchaseFactor: m.purchaseFactor?.toString() ?? null, binLocation: m.binLocation, minStock: min.toString(),
    onHand: onHand.toString(), low: m.status === "ACTIVE" && min.gt(0) && onHand.lt(min), status: m.status,
    kind: m.kind, buildDays: m.buildDays,
  };
}

async function onHandMap(ids: string[]): Promise<Map<string, Prisma.Decimal>> {
  if (ids.length === 0) return new Map();
  const sums = await prisma.stockMovement.groupBy({ by: ["materialId"], _sum: { qty: true }, where: { materialId: { in: ids } } });
  return new Map(sums.map((s) => [s.materialId, new Dec(s._sum.qty ?? 0)]));
}

export async function listMaterials(
  actor: SessionUser | null,
  opts: { search?: string; category?: string; lowOnly?: boolean; includeObsolete?: boolean },
): Promise<MaterialRow[]> {
  requireRole(actor, "ADMIN", "STORE", "SHOP_FLOOR");
  const q = opts.search?.trim();
  const rows = await prisma.material.findMany({
    where: {
      ...(opts.includeObsolete ? {} : { status: { not: "OBSOLETE" } }),
      ...(opts.category ? { category: opts.category } : {}),
      ...(q ? { OR: [{ partNo: { contains: q, mode: "insensitive" } }, { name: { contains: q, mode: "insensitive" } }, { binLocation: { contains: q, mode: "insensitive" } }] } : {}),
    },
    orderBy: { partNo: "asc" },
    take: 5000,
  });
  const sums = await onHandMap(rows.map((r) => r.id));
  const list = rows.map((m) => toRow(m, sums.get(m.id) ?? new Dec(0)));
  return opts.lowOnly ? list.filter((r) => r.low) : list;
}

export async function getMaterial(actor: SessionUser | null, id: string) {
  requireRole(actor, "ADMIN", "STORE", "SHOP_FLOOR");
  const m = await prisma.material.findUnique({ where: { id }, include: { preferredSupplier: { select: { id: true, name: true } } } });
  if (!m) throw new NotFoundError();
  const sums = await onHandMap([id]);
  const lastCount = await prisma.stockMovement.findFirst({ where: { materialId: id, type: "ADJUST" }, orderBy: { at: "desc" }, select: { at: true } });
  return {
    ...toRow(m, sums.get(id) ?? new Dec(0)),
    leadTimeDays: m.leadTimeDays, notes: m.notes, preferredSupplierId: m.preferredSupplierId,
    preferredSupplier: m.preferredSupplier, lastCountedAt: lastCount?.at.toISOString() ?? null,
  };
}

export async function findMaterialByPartNo(partNo: string) {
  return prisma.material.findUnique({ where: { partNo: partNo.trim().toUpperCase() }, select: { id: true } });
}

export async function listCategories(): Promise<string[]> {
  const rows = await prisma.material.findMany({ where: { category: { not: null } }, distinct: ["category"], select: { category: true }, orderBy: { category: "asc" } });
  return rows.map((r) => r.category!);
}
