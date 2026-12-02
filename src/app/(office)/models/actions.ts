"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { currentUser } from "@/server/auth/current";
import { createModel, updateModel } from "@/server/models/models.service";
import { toResult, type ActionResult } from "@/server/action-result";

const fields = (f: FormData) => ({
  code: String(f.get("code") ?? ""),
  name: String(f.get("name") ?? ""),
  description: String(f.get("description") ?? ""),
  standardBuildDays: String(f.get("standardBuildDays") ?? ""),
  active: f.get("active") === "on",
});

export async function saveModelAction(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const actor = await currentUser();
  const id = String(f.get("id") ?? "");
  const r = await toResult(() => (id ? updateModel(actor, id, fields(f)) : createModel(actor, { ...fields(f), active: true })));
  if (!r.ok) return r;
  revalidatePath("/models");
  redirect("/models");
}
