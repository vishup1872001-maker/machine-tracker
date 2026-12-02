"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { FormError, INIT } from "@/components/FormMessages";
import { saveModelAction } from "./actions";

type M = { id: string; code: string; name: string; description: string | null; standardBuildDays: number; active: boolean };

export function ModelForm({ model }: { model?: M }) {
  const t = useTranslations("models");
  const tc = useTranslations("common");
  const [state, action, pending] = useActionState(saveModelAction, INIT);
  return (
    <form action={action} className="card grid max-w-3xl gap-3 sm:grid-cols-4 sm:items-end">
      {model && <input type="hidden" name="id" value={model.id} />}
      <label><span className="text-sm">{t("code")} *</span><input name="code" required defaultValue={model?.code} className="input uppercase" /></label>
      <label className="sm:col-span-2"><span className="text-sm">{t("name")} *</span><input name="name" required defaultValue={model?.name} className="input" /></label>
      <label><span className="text-sm">{t("standardBuildDays")} *</span><input name="standardBuildDays" type="number" min={1} max={365} required defaultValue={model?.standardBuildDays ?? 30} className="input" /></label>
      <p className="text-xs text-slate-500 sm:col-span-4">{t("standardBuildDaysHelp")}</p>
      <label className="sm:col-span-4"><span className="text-sm">{t("description")}</span><textarea name="description" rows={2} defaultValue={model?.description ?? ""} className="input" /></label>
      {model && <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="active" defaultChecked={model.active} />{t("active")}</label>}
      <div className="flex items-center gap-3 sm:col-span-4">
        <button className="btn-primary" disabled={pending}>{model ? tc("save") : t("new")}</button>
        <FormError r={state} ns="models" />
      </div>
    </form>
  );
}
