"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { FormError, INIT } from "@/components/FormMessages";
import { addPersonAction, savePersonAction } from "./actions";

export function AddPersonForm() {
  const t = useTranslations("people");
  const [state, action, pending] = useActionState(addPersonAction, INIT);
  return (
    <form action={action} className="card flex flex-wrap items-end gap-3" key={state.ok ? Date.now() : "add"}>
      <label><span className="text-sm">{t("name")}</span><input name="name" required className="input" /></label>
      <label><span className="text-sm">{t("team")}</span><input name="team" className="input" /></label>
      <button className="btn-primary" disabled={pending}>{t("add")}</button>
      <FormError r={state} />
    </form>
  );
}

export function PersonRow({ p }: { p: { id: string; name: string; team: string | null; active: boolean; userId: string | null } }) {
  const t = useTranslations("people");
  const [state, action, pending] = useActionState(savePersonAction, INIT);
  return (
    <form action={action} className={`flex flex-wrap items-center gap-2 border-b border-slate-100 py-2 ${p.active ? "" : "opacity-60"}`}>
      <input type="hidden" name="id" value={p.id} />
      <input name="name" defaultValue={p.name} required className="input mt-0 w-56" aria-label={t("name")} />
      <input name="team" defaultValue={p.team ?? ""} className="input mt-0 w-40" aria-label={t("team")} />
      <label className="flex items-center gap-1 text-sm"><input type="checkbox" name="active" defaultChecked={p.active} />{t("active")}</label>
      {p.userId && <span className="badge">{t("hasLogin")}</span>}
      <button className="btn" disabled={pending}>{t("save")}</button>
      {state.ok && <span className="text-sm text-green-700">✓</span>}
      <FormError r={state} />
    </form>
  );
}
