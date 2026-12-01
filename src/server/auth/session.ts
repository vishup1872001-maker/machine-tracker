import { createHash, randomBytes } from "node:crypto";
import type { Role } from "@/generated/prisma/client";
import { prisma } from "@/server/db";
import { verifySecret } from "./password";
import { LOCK_MINUTES, MAX_FAILED_LOGINS } from "./lockout";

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

  // Reserve this attempt atomically BEFORE the slow password check, so parallel guesses each
  // count (a read-then-write counter lets a burst of N guesses count as one failure).
  const reserved = await prisma.$queryRaw<{ failed_logins: number }[]>`
    UPDATE "users" SET "failed_logins" = "failed_logins" + 1
    WHERE "id" = ${user.id} AND ("locked_until" IS NULL OR "locked_until" <= ${now})
    RETURNING "failed_logins"`;
  if (reserved.length === 0) return { ok: false, reason: "locked" };
  const attempt = reserved[0].failed_logins;
  const lock = () =>
    prisma.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: new Date(now.getTime() + LOCK_MINUTES * 60_000) } });
  if (attempt > MAX_FAILED_LOGINS) {
    await lock();
    return { ok: false, reason: "locked" };
  }

  if (!(await verifySecret(secret, user.passwordHash))) {
    if (attempt >= MAX_FAILED_LOGINS) await lock();
    return { ok: false, reason: "invalid" };
  }
  if (!user.active) return { ok: false, reason: "inactive" };

  // Correct secret: succeed only if no parallel failure locked the account meanwhile.
  const cleared = await prisma.user.updateMany({
    where: { id: user.id, OR: [{ lockedUntil: null }, { lockedUntil: { lte: now } }] },
    data: { failedLogins: 0, lockedUntil: null },
  });
  if (cleared.count === 0) return { ok: false, reason: "locked" };

  const token = randomBytes(32).toString("base64url");
  await prisma.session.create({
    data: { id: tokenHash(token), userId: user.id, expiresAt: new Date(now.getTime() + SESSION_TTL_MS[user.role]) },
  });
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
