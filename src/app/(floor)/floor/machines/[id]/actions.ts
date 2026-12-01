"use server";

import { revalidatePath } from "next/cache";
import { currentUser } from "@/server/auth/current";
import { moveStage } from "@/server/machines/stages.service";
import { toResult, type ActionResult } from "@/server/action-result";

export async function moveStageAction(_p: ActionResult<{ stage: string }>, f: FormData): Promise<ActionResult<{ stage: string }>> {
  const actor = await currentUser();
  const machineId = String(f.get("machineId"));
  const r = await toResult(async () => {
    await moveStage(actor, {
      machineId,
      expectedFromStageId: String(f.get("expectedFromStageId")),
      toStageId: String(f.get("toStageId")),
      note: String(f.get("note") ?? ""),
    });
    return { stage: String(f.get("toStageName")) };
  });
  revalidatePath(`/floor/machines/${machineId}`);
  revalidatePath("/floor");
  return r;
}
