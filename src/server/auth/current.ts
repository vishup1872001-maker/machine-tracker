import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { Role } from "@/generated/prisma/client";
import { getSessionUser, type SessionUser } from "./session";

export const SESSION_COOKIE = "mt_session";

export async function currentUser(): Promise<SessionUser | null> {
  const jar = await cookies();
  return getSessionUser(jar.get(SESSION_COOKIE)?.value);
}

/** For pages: redirect to /login when signed out, to the user's home when the role is wrong. */
export async function pageUser(...roles: Role[]): Promise<SessionUser> {
  const user = await currentUser();
  if (!user) redirect("/login");
  if (roles.length > 0 && !roles.includes(user.role)) redirect(homeFor(user.role));
  return user;
}

export function homeFor(role: Role): string {
  return role === "ADMIN" || role === "OFFICE" ? "/dashboard" : "/floor";
}
