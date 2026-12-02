"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { FormError, INIT } from "@/components/FormMessages";
import { updateOrderAction, setCancelledAction } from "../actions";

type O = { id: string; customerId: string; orderDate: string; promisedDeliveryDate: string; orderValue: string; advanceReceived: string; notes: string | null; status: string };

export function OrderEditForm({ order, customers }: { order: O; customers: { id: string; label: string }[] }) {
  const t = useTranslations("orders");
  const tc = useTranslations("common");
  const [state, action, pending] = useActionState(updateOrderAction, INIT);
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-2">
      <input type="hidden" name="id" value={order.id} />
      <label className="sm:col-span-2"><span className="text-sm">{t("customer")}</span>
        <select name="customerId" defaultValue={order.customerId} className="input">
          {customers.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
        </select>
      </label>
      <label><span className="text-sm">{t("orderDate")}</span><input type="date" name="orderDate" required defaultValue={order.orderDate} className="input" /></label>
      <label><span className="text-sm">{t("promisedDeliveryDate")}</span><input type="date" name="promisedDeliveryDate" required defaultValue={order.promisedDeliveryDate} className="input" /></label>
      <label><span className="text-sm">{t("orderValue")}</span><input name="orderValue" inputMode="decimal" required defaultValue={order.orderValue} className="input" /></label>
      <label><span className="text-sm">{t("advanceReceived")}</span><input name="advanceReceived" inputMode="decimal" defaultValue={order.advanceReceived} className="input" /></label>
      <label className="sm:col-span-2"><span className="text-sm">{t("notes")}</span><textarea name="notes" rows={3} defaultValue={order.notes ?? ""} className="input" /></label>
      <div className="flex items-center gap-3 sm:col-span-2">
        <button className="btn-primary" disabled={pending}>{tc("save")}</button>
        <FormError r={state} ns="orders" />
      </div>
    </form>
  );
}

export function CancelForm({ orderId, cancelled }: { orderId: string; cancelled: boolean }) {
  const t = useTranslations("orders");
  const [state, action, pending] = useActionState(setCancelledAction, INIT);
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="id" value={orderId} />
      <input type="hidden" name="cancelled" value={String(!cancelled)} />
      <label className="flex-1"><span className="text-sm">{t("reason")}</span><input name="reason" className="input" /></label>
      <button className="btn" disabled={pending}>{cancelled ? t("reopenOrder") : t("cancelOrder")}</button>
      <p className="w-full text-xs text-slate-500">{t("cancelHelp")}</p>
      <FormError r={state} ns="orders" />
    </form>
  );
}
