import { z } from "zod";
import { prisma } from "@/server/db";
import { audit } from "@/server/audit/audit";
import { requireRole } from "@/server/auth/guard";
import type { SessionUser } from "@/server/auth/session";
import { NotFoundError } from "@/server/errors";

const optional = z.string().trim().max(500).optional().transform((v) => (v ? v : null));

export const CustomerInput = z.object({
  name: z.string().trim().min(1).max(200),
  company: optional,
  phone: optional,
  email: z.string().trim().optional().transform((v) => (v ? v : null)).pipe(z.email().nullable()),
  address: optional,
  taxId: optional,
  notes: z.string().trim().max(5000).optional().transform((v) => (v ? v : null)),
});
export type CustomerInput = z.input<typeof CustomerInput>;

export async function createCustomer(actor: SessionUser | null, input: CustomerInput) {
  const admin = requireRole(actor, "ADMIN");
  const data = CustomerInput.parse(input);
  return prisma.$transaction(async (tx) => {
    const c = await tx.customer.create({ data });
    await audit(tx, { userId: admin.id, action: "create", entity: "customer", entityId: c.id, after: c });
    return c;
  });
}

export async function updateCustomer(actor: SessionUser | null, id: string, input: CustomerInput) {
  const admin = requireRole(actor, "ADMIN");
  const data = CustomerInput.parse(input);
  return prisma.$transaction(async (tx) => {
    const before = await tx.customer.findUnique({ where: { id } });
    if (!before) throw new NotFoundError();
    const c = await tx.customer.update({ where: { id }, data });
    await audit(tx, { userId: admin.id, action: "update", entity: "customer", entityId: id, before, after: c });
    return c;
  });
}

/** Customers are never deleted (orders reference them); archiving hides them from pickers. */
export async function archiveCustomer(actor: SessionUser | null, id: string, archived = true) {
  const admin = requireRole(actor, "ADMIN");
  return prisma.$transaction(async (tx) => {
    const c = await tx.customer.update({ where: { id }, data: { archived } });
    await audit(tx, { userId: admin.id, action: "update", entity: "customer", entityId: id, after: { archived } });
    return c;
  });
}

export async function getCustomer(actor: SessionUser | null, id: string) {
  requireRole(actor, "ADMIN");
  const c = await prisma.customer.findUnique({ where: { id } });
  if (!c) throw new NotFoundError();
  return c;
}

export async function listCustomers(actor: SessionUser | null, opts: { search?: string; includeArchived?: boolean }) {
  requireRole(actor, "ADMIN");
  const q = opts.search?.trim();
  return prisma.customer.findMany({
    where: {
      ...(opts.includeArchived ? {} : { archived: false }),
      ...(q
        ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { company: { contains: q, mode: "insensitive" } }, { phone: { contains: q } }] }
        : {}),
    },
    orderBy: { name: "asc" },
    include: { _count: { select: { orders: true } } },
  });
}
