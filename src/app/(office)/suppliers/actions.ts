"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { currentUser } from "@/server/auth/current";
import { createSupplier, updateSupplier, archiveSupplier } from "@/server/suppliers/suppliers.service";
import { toResult, type ActionResult } from "@/server/action-result";

const fields = (f: FormData) => ({
  name: String(f.get("name") ?? ""), contactPerson: String(f.get("contactPerson") ?? ""), phone: String(f.get("phone") ?? ""),
  email: String(f.get("email") ?? ""), address: String(f.get("address") ?? ""), leadTimeDays: String(f.get("leadTimeDays") ?? ""),
  notes: String(f.get("notes") ?? ""),
});

export async function saveSupplierAction(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const actor = await currentUser();
  const id = String(f.get("id") ?? "");
  const r = await toResult(() => (id ? updateSupplier(actor, id, fields(f)) : createSupplier(actor, fields(f))));
  if (!r.ok) return r;
  revalidatePath("/suppliers");
  redirect("/suppliers");
}

export async function archiveSupplierAction(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const actor = await currentUser();
  const r = await toResult(() => archiveSupplier(actor, String(f.get("id")), f.get("archived") === "true"));
  if (!r.ok) return r;
  revalidatePath("/suppliers");
  redirect("/suppliers");
}
