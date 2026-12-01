"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { FormError, INIT } from "@/components/FormMessages";
import { createOrderAction } from "../actions";

type Opt = { id: string; label: string };

export function OrderForm({ customers, models, today, defaultCustomerId }: { customers: Opt[]; models: Opt[]; today: string; defaultCustomerId?: string }) {
  const t = useTranslations("orders");
  const tc = useTranslations("common");
  const [state, action, pending] = useActionState(createOrderAction, INIT);
  const [lines, setLines] = useState([0]);
  const [next, setNext] = useState(1);
  return (
    <form action={action} className="card grid max-w-3xl gap-4 sm:grid-cols-2">
      <label className="sm:col-span-2"><span className="text-sm">{t("customer")} *</span>
        <select name="customerId" required defaultValue={defaultCustomerId ?? ""} className="input">
          <option value="" disabled>{t("pickCustomer")}</option>
          {customers.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
        </select>
      </label>
      <label><span className="text-sm">{t("orderDate")} *</span><input type="date" name="orderDate" required defaultValue={today} className="input" /></label>
      <label><span className="text-sm">{t("promisedDeliveryDate")} *</span><input type="date" name="promisedDeliveryDate" required className="input" /></label>
      <label><span className="text-sm">{t("orderValue")} *</span><input name="orderValue" inputMode="decimal" required className="input" /></label>
      <label><span className="text-sm">{t("advanceReceived")}</span><input name="advanceReceived" inputMode="decimal" defaultValue="0" className="input" /></label>

      <fieldset className="space-y-2 sm:col-span-2">
        <legend className="text-sm font-medium">{t("lines")} *</legend>
        {lines.map((key, i) => (
          <div key={key} className="flex items-end gap-2">
            <label className="flex-1"><span className="sr-only">{t("model")}</span>
              <select name="modelId" required defaultValue="" className="input">
                <option value="" disabled>{t("pickModel")}</option>
                {models.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
              </select>
            </label>
            <label className="w-24"><span className="text-xs">{t("qty")}</span><input name="qty" type="number" min={1} max={50} defaultValue={1} required className="input" /></label>
            {lines.length > 1 && <button type="button" className="btn" onClick={() => setLines(lines.filter((_, j) => j !== i))}>{t("removeLine")}</button>}
          </div>
        ))}
        <button type="button" className="btn" onClick={() => { setLines([...lines, next]); setNext(next + 1); }}>+ {t("addLine")}</button>
      </fieldset>

      <label className="sm:col-span-2"><span className="text-sm">{t("notes")}</span><textarea name="notes" rows={3} className="input" /></label>
      <div className="flex items-center gap-3 sm:col-span-2">
        <button className="btn-primary" disabled={pending}>{tc("create")}</button>
        <FormError r={state} ns="orders" />
      </div>
    </form>
  );
}
