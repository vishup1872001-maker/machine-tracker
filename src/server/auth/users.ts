import { z } from "zod";
import type { Role } from "@/generated/prisma/client";
import { prisma } from "@/server/db";
import { ValidationError } from "@/server/errors";
import { audit } from "@/server/audit/audit";
import { hashSecret } from "./password";
import { requireRole } from "./guard";
import type { SessionUser } from "./session";

export const UserInput = z.object({
  name: z.string().trim().min(1).max(100),
  username: z.string().trim().toLowerCase().regex(/^[a-z0-9._-]{1,40}$/),
  role: z.enum(["ADMIN", "STORE", "SHOP_FLOOR"]),
  secret: z.string(),
});
export type UserInput = z.input<typeof UserInput>;

/** Floor roles use a numeric PIN (4+ digits); admins a password (10+ chars). */
export function checkSecretRules(role: Role, secret: string): void {
  if (role === "ADMIN" || role === "OFFICE") {
    if (secret.length < 10) throw new ValidationError("secret_too_short", "Password must be at least 10 characters");
  } else if (!/^\d{4,}$/.test(secret)) {
    throw new ValidationError("pin_invalid", "PIN must be at least 4 digits");
  }
}

export async function createUser(actor: SessionUser | null, input: UserInput) {
  const admin = requireRole(actor, "ADMIN");
  const data = UserInput.parse(input);
  checkSecretRules(data.role, data.secret);
  if (await prisma.user.findUnique({ where: { username: data.username } })) {
    throw new ValidationError("username_taken", "That username is already used");
  }
  const passwordHash = await hashSecret(data.secret);
  return prisma.$transaction(async (tx) => {
    const u = await tx.user.create({ data: { name: data.name, username: data.username, role: data.role, passwordHash } });
    await tx.person.create({ data: { name: data.name, userId: u.id } }); // every login user can also be picked as "taken by"
    await audit(tx, { userId: admin.id, action: "create", entity: "user", entityId: u.id, after: { name: u.name, username: u.username, role: u.role } });
    return { id: u.id, name: u.name, username: u.username, role: u.role, active: u.active };
  });
}

export async function setUserActive(actor: SessionUser | null, userId: string, active: boolean) {
  const admin = requireRole(actor, "ADMIN");
  return prisma.$transaction(async (tx) => {
    const before = await tx.user.findUniqueOrThrow({ where: { id: userId } });
    const u = await tx.user.update({ where: { id: userId }, data: { active } });
    if (!active) await tx.session.deleteMany({ where: { userId } });
    await audit(tx, { userId: admin.id, action: "update", entity: "user", entityId: userId, before: { active: before.active }, after: { active } });
    return u;
  });
}

export async function resetSecret(actor: SessionUser | null, userId: string, secret: string) {
  const admin = requireRole(actor, "ADMIN");
  const target = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  checkSecretRules(target.role, secret);
  const passwordHash = await hashSecret(secret);
  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id: userId }, data: { passwordHash, failedLogins: 0, lockedUntil: null } });
    await tx.session.deleteMany({ where: { userId } });
    await audit(tx, { userId: admin.id, action: "update", entity: "user", entityId: userId, after: { secretReset: true } });
  });
}

export function listUsers(actor: SessionUser | null) {
  requireRole(actor, "ADMIN");
  return prisma.user.findMany({
    select: { id: true, name: true, username: true, role: true, active: true, lockedUntil: true },
    orderBy: [{ active: "desc" }, { name: "asc" }],
  });
}
