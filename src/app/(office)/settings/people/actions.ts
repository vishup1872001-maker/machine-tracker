"use server";

import { revalidatePath } from "next/cache";
import { currentUser } from "@/server/auth/current";
import { createPerson, updatePerson } from "@/server/people/people.service";
import { toResult, type ActionResult } from "@/server/action-result";

export async function addPersonAction(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const actor = await currentUser();
  const r = await toResult(() => createPerson(actor, { name: String(f.get("name") ?? ""), team: String(f.get("team") ?? "") }));
  if (r.ok) revalidatePath("/settings/people");
  return r.ok ? { ok: true } : r;
}

export async function savePersonAction(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const actor = await currentUser();
  const r = await toResult(() =>
    updatePerson(actor, String(f.get("id")), { name: String(f.get("name") ?? ""), team: String(f.get("team") ?? ""), active: f.get("active") === "on" }),
  );
  if (r.ok) revalidatePath("/settings/people");
  return r.ok ? { ok: true } : r;
}
