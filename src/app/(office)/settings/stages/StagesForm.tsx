"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { FormError, INIT } from "@/components/FormMessages";
import { saveStagesAction } from "./actions";

type Row = { id: string; name: string; sequence: number; active: boolean; kind: string };

export function StagesForm({ stages, saved }: { stages: Row[]; saved?: boolean }) {
  const t = useTranslations("stages");
  const tc = useTranslations("common");
  const [state, action, pending] = useActionState(saveStagesAction, INIT);
  const [extra, setExtra] = useState(0);
  const maxSeq = Math.max(...stages.map((s) => s.sequence));
  return (
    <form action={action} className="card max-w-2xl space-y-3">
      <table className="table">
        <thead><tr><th>{t("position")}</th><th>{t("name")}</th><th>{t("active")}</th><th></th></tr></thead>
        <tbody>
          {stages.map((s) => (
            <tr key={s.id}>
              <td><input type="hidden" name="id" value={s.id} /><input name="sequence" type="number" defaultValue={s.sequence} className="input mt-0 w-24" /></td>
              <td><input name="name" defaultValue={s.name} className="input mt-0" /></td>
              <td><input type="checkbox" name="active" value={s.id} defaultChecked={s.active} disabled={s.kind !== "NORMAL"} />{s.kind !== "NORMAL" && <input type="hidden" name="active" value={s.id} />}</td>
              <td>{s.kind !== "NORMAL" && <span className="badge">{t("fixed")}</span>}</td>
            </tr>
          ))}
          {Array.from({ length: extra }, (_, i) => (
            <tr key={`new-${i}`}>
              <td><input type="hidden" name="id" value="" /><input name="sequence" type="number" defaultValue={maxSeq + 10 * (i + 1)} className="input mt-0 w-24" /></td>
              <td><input name="name" className="input mt-0" /></td>
              <td><input type="checkbox" name="active" value={`new-${stages.length + i}`} defaultChecked /></td>
              <td></td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="flex items-center gap-3">
        <button type="button" className="btn" onClick={() => setExtra(extra + 1)}>+ {t("add")}</button>
        <button className="btn-primary" disabled={pending}>{tc("save")}</button>
        {saved && !state.ok && state.code === "init" && <span className="text-sm text-green-700">{t("saved")}</span>}
        <FormError r={state} ns="stages" />
      </div>
    </form>
  );
}
