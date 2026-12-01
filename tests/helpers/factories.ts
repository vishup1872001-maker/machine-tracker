import { prisma } from "@/server/db";
import { hashSecret } from "@/server/auth/password";
import type { Role } from "@/generated/prisma/client";
import type { SessionUser } from "@/server/auth/session";

/** Creates a user directly in the DB (bypasses validation) and returns its SessionUser shape. */
export async function makeUser(role: Role, opts: { username?: string; secret?: string; active?: boolean } = {}): Promise<SessionUser> {
  const u = await prisma.user.create({
    data: {
      name: `${role} user`,
      username: opts.username ?? `${role.toLowerCase()}-${Math.random().toString(36).slice(2, 8)}`,
      passwordHash: await hashSecret(opts.secret ?? "correct-secret-1"),
      role,
      active: opts.active ?? true,
    },
  });
  return { id: u.id, name: u.name, role: u.role };
}
