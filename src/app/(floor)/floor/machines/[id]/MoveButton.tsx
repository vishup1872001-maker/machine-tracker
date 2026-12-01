"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import type { ActionResult } from "@/server/action-result";
import { moveStageAction } from "./actions";

const INIT: ActionResult<{ stage: string }> = { ok: false, code: "init" };

export function MoveButton({ machineId, fromStageId, next }: { machineId: string; fromStageId: string; next: { id: string; name: string } }) {
  const t = useTranslations("machine");
  const tf = useTranslations("floor");
  const [state, action, pending] = useActionState(moveStageAction, INIT);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="machineId" value={machineId} />
      <input type="hidden" name="expectedFromStageId" value={fromStageId} />
      <input type="hidden" name="toStageId" value={next.id} />
      <input type="hidden" name="toStageName" value={next.name} />
      <label className="block"><span className="text-sm">{tf("noteOptional")}</span><input name="note" className="input" /></label>
      <button className="btn-primary w-full min-h-16 text-xl" disabled={pending}>{t("moveTo", { stage: next.name })} →</button>
      {state.ok && state.data && <p role="status" className="text-green-700">{tf("moved", { stage: state.data.stage })}</p>}
      {!state.ok && state.code === "already_moved" && <p role="alert" className="text-amber-800">{t("alreadyMoved")}</p>}
      {!state.ok && !["init", "already_moved"].includes(state.code) && <p role="alert" className="text-red-700">{state.message ?? state.code}</p>}
    </form>
  );
}
