"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { currentUser } from "@/server/auth/current";
import { createDraft, setLine, removeLine, setChangeNote, deleteDraft, getVersion } from "@/server/bom/bom.service";
import { releaseVersion } from "@/server/bom/release.service";
import { toResult, type ActionResult } from "@/server/action-result";

const s = (f: FormData, k: string) => String(f.get(k) ?? "");
const ownerPath = (o: { type: "model" | "material"; id: string }) => (o.type === "model" ? `/models/${o.id}` : `/materials/${o.id}`);

export async function newDraftAction(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const actor = await currentUser();
  const owner = s(f, "ownerType") === "model" ? { modelId: s(f, "ownerId") } : { materialId: s(f, "ownerId") };
  const r = await toResult(() => createDraft(actor, owner));
  if (!r.ok) return r;
  redirect(`/bom/${r.data!.id}`);
}

export async function setLineAction(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const actor = await currentUser();
  const r = await toResult(() => setLine(actor, s(f, "versionId"), { materialId: s(f, "materialId"), qty: s(f, "qty") }));
  if (r.ok) revalidatePath(`/bom/${s(f, "versionId")}`);
  return r.ok ? { ok: true } : r;
}

export async function removeLineAction(f: FormData): Promise<void> {
  await removeLine(await currentUser(), s(f, "versionId"), s(f, "materialId"));
  revalidatePath(`/bom/${s(f, "versionId")}`);
}

export async function noteAction(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const actor = await currentUser();
  const r = await toResult(() => setChangeNote(actor, s(f, "versionId"), s(f, "note")));
  if (r.ok) revalidatePath(`/bom/${s(f, "versionId")}`);
  return r.ok ? { ok: true } : r;
}

export async function deleteDraftAction(f: FormData): Promise<void> {
  const actor = await currentUser();
  const v = await getVersion(actor, s(f, "versionId"));
  await deleteDraft(actor, v.id);
  redirect(ownerPath(v.owner));
}

export async function releaseAction(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const actor = await currentUser();
  const id = s(f, "versionId");
  const r = await toResult(async () => {
    const v = await getVersion(actor, id);
    await releaseVersion(actor, id);
    return ownerPath(v.owner);
  });
  if (!r.ok) return r;
  revalidatePath("/planning");
  redirect(r.data!);
}
