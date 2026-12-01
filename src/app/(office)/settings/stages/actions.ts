"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { currentUser } from "@/server/auth/current";
import { updateStages } from "@/server/machines/stages.service";
import { toResult, type ActionResult } from "@/server/action-result";

export async function saveStagesAction(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const actor = await currentUser();
  const ids = f.getAll("id").map(String);
  const names = f.getAll("name").map(String);
  const seqs = f.getAll("sequence").map(String);
  const activeIds = new Set(f.getAll("active").map(String));
  const rows = names
    .map((name, i) => ({ id: ids[i] || undefined, name, sequence: seqs[i], active: activeIds.has(ids[i] || `new-${i}`) }))
    .filter((r) => r.id || r.name.trim());
  const r = await toResult(() => updateStages(actor, rows as never));
  if (!r.ok) return r;
  revalidatePath("/settings/stages");
  redirect("/settings/stages?saved=1");
}
