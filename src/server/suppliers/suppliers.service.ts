import { z } from "zod";
import { prisma } from "@/server/db";
import { audit } from "@/server/audit/audit";
import { requireRole } from "@/server/auth/guard";
import type { SessionUser } from "@/server/auth/session";
import { NotFoundError } from "@/server/errors";

const opt = (max: number) => z.string().trim().max(max).optional().transform((v) => (v ? v : null));

export const SupplierInput = z.object({
  name: z.string().trim().min(1).max(200),
  contactPerson: opt(100),
  phone: opt(50),
  email: z.string().trim().optional().transform((v) => (v ? v : null)).pipe(z.email().nullable()),
  address: opt(500),
  leadTimeDays: z.union([z.string(), z.number()]).optional()
    .transform((v) => (v === undefined || v === "" ? null : Number(v)))
    .pipe(z.number().int().min(0).max(365).nullable()),
  notes: opt(5000),
});
export type SupplierInput = z.input<typeof SupplierInput>;

export async function createSupplier(actor: SessionUser | null, input: SupplierInput) {
  const admin = requireRole(actor, "ADMIN");
  const data = SupplierInput.parse(input);
  return prisma.$transaction(async (tx) => {
    const s = await tx.supplier.create({ data });
    await audit(tx, { userId: admin.id, action: "create", entity: "supplier", entityId: s.id, after: s });
    return s;
  });
}

export async function updateSupplier(actor: SessionUser | null, id: string, input: SupplierInput) {
  const admin = requireRole(actor, "ADMIN");
  const data = SupplierInput.parse(input);
  return prisma.$transaction(async (tx) => {
    const before = await tx.supplier.findUnique({ where: { id } });
    if (!before) throw new NotFoundError();
    const s = await tx.supplier.update({ where: { id }, data });
    await audit(tx, { userId: admin.id, action: "update", entity: "supplier", entityId: id, before, after: s });
    return s;
  });
}

export async function archiveSupplier(actor: SessionUser | null, id: string, archived = true) {
  const admin = requireRole(actor, "ADMIN");
  return prisma.$transaction(async (tx) => {
    const s = await tx.supplier.update({ where: { id }, data: { archived } });
    await audit(tx, { userId: admin.id, action: "update", entity: "supplier", entityId: id, after: { archived } });
    return s;
  });
}

export async function getSupplier(actor: SessionUser | null, id: string) {
  requireRole(actor, "ADMIN", "STORE", "SHOP_FLOOR");
  const s = await prisma.supplier.findUnique({ where: { id } });
  if (!s) throw new NotFoundError();
  return s;
}

export async function listSuppliers(actor: SessionUser | null, opts: { search?: string; includeArchived?: boolean }) {
  requireRole(actor, "ADMIN", "STORE", "SHOP_FLOOR");
  const q = opts.search?.trim();
  return prisma.supplier.findMany({
    where: {
      ...(opts.includeArchived ? {} : { archived: false }),
      ...(q ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { contactPerson: { contains: q, mode: "insensitive" } }] } : {}),
    },
    orderBy: { name: "asc" },
    include: { _count: { select: { materials: true } } },
  });
}
