"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { currentUser } from "@/server/auth/current";
import { createMaterial, updateMaterial } from "@/server/materials/materials.service";
import { toResult, type ActionResult } from "@/server/action-result";

const fields = (f: FormData) => ({
  partNo: String(f.get("partNo") ?? ""), name: String(f.get("name") ?? ""), category: String(f.get("category") ?? ""),
  stockUnit: String(f.get("stockUnit") ?? ""), purchaseUnit: String(f.get("purchaseUnit") ?? ""), purchaseFactor: String(f.get("purchaseFactor") ?? ""),
  binLocation: String(f.get("binLocation") ?? ""), minStock: String(f.get("minStock") ?? "0"), preferredSupplierId: String(f.get("preferredSupplierId") ?? ""),
  leadTimeDays: String(f.get("leadTimeDays") ?? ""), status: String(f.get("status") ?? "ACTIVE") as "ACTIVE", notes: String(f.get("notes") ?? ""),
  kind: String(f.get("kind") ?? "BOUGHT") as "BOUGHT", buildDays: String(f.get("buildDays") ?? ""),
});

export async function saveMaterialAction(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const actor = await currentUser();
  const id = String(f.get("id") ?? "");
  const r = await toResult(() => (id ? updateMaterial(actor, id, fields(f)) : createMaterial(actor, fields(f))));
  if (!r.ok) return r;
  revalidatePath("/materials");
  redirect(`/materials/${r.data!.id}`);
}
