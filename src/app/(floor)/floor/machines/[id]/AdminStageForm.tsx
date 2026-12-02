"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { FormError } from "@/components/FormMessages";
import type { ActionResult } from "@/server/action-result";
import { moveStageAction } from "./actions";

const INIT: ActionResult<{ stage: string }> = { ok: false, code: "init" };

export function AdminStageForm({ machineId, fromStageId, stages }: { machineId: string; fromStageId: string; stages: { id: string; name: string }[] }) {
  const t = useTranslations("machine");
  const [state, action, pending] = useActionState(moveStageAction, INIT);
  // Controlled fields: React resets uncontrolled form fields after every action, which would lose
  // the chosen stage when the server asks for a note.
  const [toStageId, setToStageId] = useState("");
  const [note, setNote] = useState("");
  const toStageName = stages.find((s) => s.id === toStageId)?.name ?? "";
  return (
    <form action={action} data-testid="admin-stage-form" className="card space-y-2">
      <h2 className="font-semibold">{t("adminTitle")}</h2>
      <p className="text-xs text-slate-500">{t("adminHelp")}</p>
      <input type="hidden" name="machineId" value={machineId} />
      <input type="hidden" name="expectedFromStageId" value={fromStageId} />
      <input type="hidden" name="toStageName" value={toStageName} />
      <select name="toStageId" className="input" value={toStageId} required onChange={(e) => setToStageId(e.target.value)}>
        <option value="" disabled>—</option>
        {stages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
      </select>
      <label className="block"><span className="text-sm">{t("note")} *</span><input name="note" className="input" value={note} onChange={(e) => setNote(e.target.value)} /></label>
      <button className="btn" disabled={pending}>{t("changeStage")}</button>
      <FormError r={state} ns="machine" />
    </form>
  );
}
