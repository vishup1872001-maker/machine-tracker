"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { prisma } from "@/server/db";
import { currentUser } from "@/server/auth/current";
import { startBuild, finishBuild, returnFromBuild, cancelBuild } from "@/server/builds/builds.service";
import { toResult, type ActionResult } from "@/server/action-result";

export type BuildResult = ActionResult<{ done: string }>;
const s = (f: FormData, k: string) => String(f.get(k) ?? "");

function refresh(id: string, materialId?: string) {
  revalidatePath(`/floor/builds/${id}`);
  revalidatePath("/floor/builds");
  revalidatePath("/builds");
  revalidatePath("/planning");
  if (materialId) { revalidatePath(`/floor/stock/${materialId}`); revalidatePath(`/materials/${materialId}`); }
}

export async function startBuildAction(_p: BuildResult, f: FormData): Promise<BuildResult> {
  const actor = await currentUser();
  const r = await toResult(() => startBuild(actor, { materialId: s(f, "materialId"), qty: s(f, "qty"), personId: s(f, "personId"), note: s(f, "note") }));
  if (!r.ok) return r;
  refresh(r.data!.id, r.data!.materialId);
  redirect(`/floor/builds/${r.data!.id}`);
}

export async function finishBuildAction(_p: BuildResult, f: FormData): Promise<BuildResult> {
  const actor = await currentUser();
  const t = await getTranslations("builds.done");
  const id = s(f, "buildJobId");
  const machineId = s(f, "machineId") || null;
  const r = await toResult(async () => {
    const b = await finishBuild(actor, { buildJobId: id, qty: s(f, "qty"), machineId, personId: s(f, "personId") || null });
    const serial = machineId ? (await prisma.machine.findUnique({ where: { id: machineId }, select: { serialNo: true } }))?.serialNo : null;
    return { done: serial ? t("finishedIssued", { qty: s(f, "qty"), serial }) : t("finished", { qty: s(f, "qty") }), materialId: b.materialId };
  });
  if (r.ok) { refresh(id, r.data!.materialId); if (machineId) revalidatePath(`/floor/machines/${machineId}`); }
  return r.ok ? { ok: true, data: { done: r.data!.done } } : r;
}

export async function returnBuildAction(_p: BuildResult, f: FormData): Promise<BuildResult> {
  const actor = await currentUser();
  const t = await getTranslations("builds.done");
  const id = s(f, "buildJobId");
  const r = await toResult(async () => {
    await returnFromBuild(actor, { buildJobId: id, materialId: s(f, "materialId"), qty: s(f, "qty"), personId: s(f, "personId") });
    return { done: t("returned") };
  });
  if (r.ok) refresh(id, s(f, "materialId"));
  return r;
}

export async function cancelBuildAction(_p: BuildResult, f: FormData): Promise<BuildResult> {
  const actor = await currentUser();
  const t = await getTranslations("builds.done");
  const id = s(f, "buildJobId");
  const r = await toResult(async () => { await cancelBuild(actor, { buildJobId: id, reason: s(f, "reason") }); return { done: t("cancelled") }; });
  if (r.ok) refresh(id);
  return r;
}
