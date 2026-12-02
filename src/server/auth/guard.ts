import type { Role } from "@/generated/prisma/client";
import type { SessionUser } from "./session";
import { AppError } from "@/server/errors";

export class AuthError extends AppError {
  constructor(status: 401 | 403) {
    super(status, status === 401 ? "unauthenticated" : "forbidden");
  }
}

export function requireRole(user: SessionUser | null, ...roles: Role[]): SessionUser {
  if (!user) throw new AuthError(401);
  if (!roles.includes(user.role)) throw new AuthError(403);
  return user;
}
