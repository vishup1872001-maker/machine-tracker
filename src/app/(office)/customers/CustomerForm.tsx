"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { FormError, INIT } from "@/components/FormMessages";
import { saveCustomerAction } from "./actions";

type C = { id: string; name: string; company: string | null; phone: string | null; email: string | null; address: string | null; taxId: string | null; notes: string | null };

export function CustomerForm({ customer }: { customer?: C }) {
  const t = useTranslations("customers");
  const tc = useTranslations("common");
  const [state, action, pending] = useActionState(saveCustomerAction, INIT);
  const f = (k: keyof C) => (customer?.[k] as string | null) ?? "";
  return (
    <form action={action} className="card grid max-w-2xl gap-3 sm:grid-cols-2">
      {customer && <input type="hidden" name="id" value={customer.id} />}
      <label><span className="text-sm">{t("name")} *</span><input name="name" required defaultValue={f("name")} className="input" /></label>
      <label><span className="text-sm">{t("company")}</span><input name="company" defaultValue={f("company")} className="input" /></label>
      <label><span className="text-sm">{t("phone")}</span><input name="phone" type="tel" defaultValue={f("phone")} className="input" /></label>
      <label><span className="text-sm">{t("email")}</span><input name="email" type="email" defaultValue={f("email")} className="input" /></label>
      <label className="sm:col-span-2"><span className="text-sm">{t("address")}</span><textarea name="address" rows={2} defaultValue={f("address")} className="input" /></label>
      <label><span className="text-sm">{t("taxId")}</span><input name="taxId" defaultValue={f("taxId")} className="input" /></label>
      <label className="sm:col-span-2"><span className="text-sm">{t("notes")}</span><textarea name="notes" rows={3} defaultValue={f("notes")} className="input" /></label>
      <div className="flex items-center gap-3 sm:col-span-2">
        <button className="btn-primary" disabled={pending}>{tc("save")}</button>
        <FormError r={state} ns="customers" />
      </div>
    </form>
  );
}
