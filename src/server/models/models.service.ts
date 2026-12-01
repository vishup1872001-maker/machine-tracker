import { z } from "zod";
import { prisma } from "@/server/db";
import { audit } from "@/server/audit/audit";
import { requireRole } from "@/server/auth/guard";
import type { SessionUser } from "@/server/auth/session";
import { NotFoundError, ValidationError } from "@/server/errors";

export const ModelInput = z.object({
  code: z.string().trim().min(1).max(30).transform((v) => v.toUpperCase()),
  name: z.string().trim().min(1).max(200),
  description: z.string().trim().max(2000).optional().transform((v) => (v ? v : null)),
  standardBuildDays: z.coerce.number().int().min(1).max(365),
  active: z.boolean().optional(),
});
export type ModelInput = z.input<typeof ModelInput>;

async function assertCodeFree(code: string, exceptId?: string) {
  const existing = await prisma.machineModel.findUnique({ where: { code } });
  if (existing && existing.id !== exceptId) throw new ValidationError("code_taken", "That model code is already used");
}

export async function createModel(actor: SessionUser | null, input: ModelInput) {
  const admin = requireRole(actor, "ADMIN");
  const data = ModelInput.parse(input);
  await assertCodeFree(data.code);
  return prisma.$transaction(async (tx) => {
    const m = await tx.machineModel.create({ data });
    await audit(tx, { userId: admin.id, action: "create", entity: "machine_model", entityId: m.id, after: m });
    return m;
  });
}

export async function updateModel(actor: SessionUser | null, id: string, input: ModelInput) {
  const admin = requireRole(actor, "ADMIN");
  const data = ModelInput.parse(input);
  await assertCodeFree(data.code, id);
  return prisma.$transaction(async (tx) => {
    const before = await tx.machineModel.findUnique({ where: { id } });
    if (!before) throw new NotFoundError();
    const m = await tx.machineModel.update({ where: { id }, data });
    await audit(tx, { userId: admin.id, action: "update", entity: "machine_model", entityId: id, before, after: m });
    return m;
  });
}

export async function listModels(actor: SessionUser | null, opts: { activeOnly?: boolean }) {
  requireRole(actor, "ADMIN");
  return prisma.machineModel.findMany({
    where: opts.activeOnly ? { active: true } : {},
    orderBy: { code: "asc" },
    include: { _count: { select: { machines: true } } },
  });
}

export async function getModel(actor: SessionUser | null, id: string) {
  requireRole(actor, "ADMIN");
  const m = await prisma.machineModel.findUnique({ where: { id } });
  if (!m) throw new NotFoundError();
  return m;
}
