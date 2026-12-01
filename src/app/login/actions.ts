"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { login, getSessionUser, logout, SESSION_TTL_MS } from "@/server/auth/session";
import { SESSION_COOKIE, homeFor } from "@/server/auth/current";

export type LoginState = { error?: "invalid" | "locked" | "inactive"; username?: string };

export async function loginAction(_prev: LoginState, form: FormData): Promise<LoginState> {
  const username = String(form.get("username") ?? "").trim().toLowerCase();
  const secret = String(form.get("secret") ?? "");
  const r = await login(username, secret);
  if (!r.ok) return { error: r.reason, username };
  const user = await getSessionUser(r.sessionId);
  if (!user) return { error: "invalid", username };
  (await cookies()).set(SESSION_COOKIE, r.sessionId, {
    httpOnly: true,
    sameSite: "lax",
    secure: (process.env.APP_BASE_URL ?? "").startsWith("https://"),
    path: "/",
    maxAge: Math.floor(SESSION_TTL_MS[user.role] / 1000),
  });
  redirect(homeFor(user.role));
}

export async function logoutAction(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await logout(token);
  jar.delete(SESSION_COOKIE);
  redirect("/login");
}
