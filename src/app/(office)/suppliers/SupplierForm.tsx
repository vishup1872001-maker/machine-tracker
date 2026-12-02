"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { FormError, INIT } from "@/components/FormMessages";
import { saveSupplierAction, archiveSupplierAction } from "./actions";

type S = { id: string; name: string; contactPerson: string | null; phone: string | null; email: string | null; address: string | null; leadTimeDays: number | null; notes: string | null; archived: boolean };

export function SupplierForm({ supplier }: { supplier?: S }) {
  const t = useTranslations("suppliers");
  const tc = useTranslations("common");
  const [state, action, pending] = useActionState(saveSupplierAction, INIT);
  const v = (k: keyof S) => (supplier?.[k] ?? "") as string;
  return (
    <form action={action} className="card grid max-w-2xl gap-3 sm:grid-cols-2">
      {supplier && <input type="hidden" name="id" value={supplier.id} />}
      <label><span className="text-sm">{t("name")} *</span><input name="name" required defaultValue={v("name")} className="input" /></label>
      <label><span className="text-sm">{t("contactPerson")}</span><input name="contactPerson" defaultValue={v("contactPerson")} className="input" /></label>
      <label><span className="text-sm">{t("phone")}</span><input name="phone" type="tel" defaultValue={v("phone")} className="input" /></label>
      <label><span className="text-sm">{t("email")}</span><input name="email" type="email" defaultValue={v("email")} className="input" /></label>
      <label className="sm:col-span-2"><span className="text-sm">{t("address")}</span><textarea name="address" rows={2} defaultValue={v("address")} className="input" /></label>
      <label><span className="text-sm">{t("leadTimeDays")}</span><input name="leadTimeDays" type="number" min={0} max={365} defaultValue={supplier?.leadTimeDays ?? ""} className="input" /></label>
      <label className="sm:col-span-2"><span className="text-sm">{t("notes")}</span><textarea name="notes" rows={2} defaultValue={v("notes")} className="input" /></label>
      <div className="flex items-center gap-3 sm:col-span-2"><button className="btn-primary" disabled={pending}>{tc("save")}</button><FormError r={state} /></div>
    </form>
  );
}

export function ArchiveSupplierButton({ id, archived }: { id: string; archived: boolean }) {
  const t = useTranslations("suppliers");
  const [state, action, pending] = useActionState(archiveSupplierAction, INIT);
  return (
    <form action={action} className="flex items-center gap-2">
      <input type="hidden" name="id" value={id} /><input type="hidden" name="archived" value={String(!archived)} />
      <button className="btn" disabled={pending}>{archived ? t("unarchive") : t("archive")}</button>
      <FormError r={state} />
    </form>
  );
}
