"use server";

import { revalidatePath } from "next/cache";
import { currentUser } from "@/server/auth/current";
import { createUser, setUserActive, resetSecret } from "@/server/auth/users";
import { toResult, type ActionResult } from "@/server/action-result";

const str = (f: FormData, k: string) => String(f.get(k) ?? "");

export async function createUserAction(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const actor = await currentUser();
  const r = await toResult(() =>
    createUser(actor, {
      name: str(form, "name"),
      username: str(form, "username"),
      role: str(form, "role") as "ADMIN" | "STORE" | "SHOP_FLOOR",
      secret: str(form, "secret"),
    }),
  );
  if (r.ok) revalidatePath("/settings/users");
  return r.ok ? { ok: true } : r;
}

export async function toggleUserAction(form: FormData): Promise<void> {
  await setUserActive(await currentUser(), str(form, "id"), str(form, "active") === "true");
  revalidatePath("/settings/users");
}

export async function resetSecretAction(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const actor = await currentUser();
  const r = await toResult(() => resetSecret(actor, str(form, "id"), str(form, "secret")));
  return r.ok ? { ok: true } : r;
}
