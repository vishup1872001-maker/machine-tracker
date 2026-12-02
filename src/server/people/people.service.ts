import { z } from "zod";
import { prisma } from "@/server/db";
import { audit } from "@/server/audit/audit";
import { requireRole } from "@/server/auth/guard";
import type { SessionUser } from "@/server/auth/session";
import { NotFoundError } from "@/server/errors";

/** People who can take / return / report material (design §14.3). Need not have a login. */
export const PersonInput = z.object({
  name: z.string().trim().min(1).max(100),
  team: z.string().trim().max(60).optional().transform((v) => (v ? v : null)),
  active: z.boolean().optional(),
});
export type PersonInput = z.input<typeof PersonInput>;

export async function createPerson(actor: SessionUser | null, input: PersonInput) {
  const admin = requireRole(actor, "ADMIN");
  const data = PersonInput.parse(input);
  return prisma.$transaction(async (tx) => {
    const p = await tx.person.create({ data: { name: data.name, team: data.team, active: data.active ?? true } });
    await audit(tx, { userId: admin.id, action: "create", entity: "person", entityId: p.id, after: p });
    return p;
  });
}

export async function updatePerson(actor: SessionUser | null, id: string, input: PersonInput) {
  const admin = requireRole(actor, "ADMIN");
  const data = PersonInput.parse(input);
  return prisma.$transaction(async (tx) => {
    const before = await tx.person.findUnique({ where: { id } });
    if (!before) throw new NotFoundError();
    const p = await tx.person.update({ where: { id }, data: { name: data.name, team: data.team, active: data.active ?? before.active } });
    await audit(tx, { userId: admin.id, action: "update", entity: "person", entityId: id, before, after: p });
    return p;
  });
}

export async function listPeople(actor: SessionUser | null, opts: { activeOnly?: boolean }) {
  requireRole(actor, "ADMIN", "STORE", "SHOP_FLOOR");
  return prisma.person.findMany({
    where: opts.activeOnly ? { active: true } : {},
    orderBy: [{ active: "desc" }, { name: "asc" }],
    select: { id: true, name: true, team: true, active: true, userId: true },
  });
}
