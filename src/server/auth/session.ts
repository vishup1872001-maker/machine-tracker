import { createHash, randomBytes } from "node:crypto";
import type { Role } from "@/generated/prisma/client";
import { prisma } from "@/server/db";
import { verifySecret } from "./password";
import { afterFailure, isLocked } from "./lockout";

export type SessionUser = { id: string; name: string; role: Role };

export type LoginResult = { ok: true; sessionId: string } | { ok: false; reason: "invalid" | "locked" | "inactive" };

const HOUR = 3_600_000;
export const SESSION_TTL_MS: Record<Role, number> = {
  ADMIN: 12 * HOUR,
  OFFICE: 12 * HOUR,
  STORE: 30 * 24 * HOUR,
  SHOP_FLOOR: 30 * 24 * HOUR,
};

/** Only a SHA-256 of the token is stored, so a database leak does not leak live sessions. */
const tokenHash = (token: string) => createHash("sha256").update(token).digest("hex");

export async function login(username: string, secret: string, now: Date = new Date()): Promise<LoginResult> {
  const user = await prisma.user.findUnique({ where: { username } });
  if (!user) return { ok: false, reason: "invalid" };
  if (isLocked(user.lockedUntil, now)) return { ok: false, reason: "locked" };

  if (!(await verifySecret(secret, user.passwordHash))) {
    await prisma.user.update({ where: { id: user.id }, data: afterFailure(user.failedLogins, now) });
    return { ok: false, reason: "invalid" };
  }
  if (!user.active) return { ok: false, reason: "inactive" };

  const token = randomBytes(32).toString("base64url");
  await prisma.$transaction([
    prisma.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: null } }),
    prisma.session.create({
      data: { id: tokenHash(token), userId: user.id, expiresAt: new Date(now.getTime() + SESSION_TTL_MS[user.role]) },
    }),
  ]);
  return { ok: true, sessionId: token };
}

export async function getSessionUser(sessionId: string | undefined, now: Date = new Date()): Promise<SessionUser | null> {
  if (!sessionId) return null;
  const s = await prisma.session.findUnique({ where: { id: tokenHash(sessionId) }, include: { user: true } });
  if (!s || s.expiresAt.getTime() <= now.getTime() || !s.user.active) return null;
  return { id: s.user.id, name: s.user.name, role: s.user.role };
}

export async function logout(sessionId: string): Promise<void> {
  await prisma.session.deleteMany({ where: { id: tokenHash(sessionId) } });
}
