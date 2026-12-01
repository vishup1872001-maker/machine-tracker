"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { currentUser } from "@/server/auth/current";
import { createCustomer, updateCustomer, archiveCustomer } from "@/server/customers/customers.service";
import { toResult, type ActionResult } from "@/server/action-result";

const fields = (f: FormData) => ({
  name: String(f.get("name") ?? ""),
  company: String(f.get("company") ?? ""),
  phone: String(f.get("phone") ?? ""),
  email: String(f.get("email") ?? ""),
  address: String(f.get("address") ?? ""),
  taxId: String(f.get("taxId") ?? ""),
  notes: String(f.get("notes") ?? ""),
});

export async function saveCustomerAction(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const actor = await currentUser();
  const id = String(f.get("id") ?? "");
  const r = await toResult(() => (id ? updateCustomer(actor, id, fields(f)) : createCustomer(actor, fields(f))));
  if (!r.ok) return r;
  revalidatePath("/customers");
  redirect(`/customers/${r.data!.id}`);
}

export async function archiveCustomerAction(f: FormData): Promise<void> {
  await archiveCustomer(await currentUser(), String(f.get("id")), f.get("archived") === "true");
  revalidatePath("/customers");
}
