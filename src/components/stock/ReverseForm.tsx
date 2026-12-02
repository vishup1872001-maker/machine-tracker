"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { FormError } from "@/components/FormMessages";
import { reverseAction, type StockResult } from "@/app/(floor)/floor/stock/actions";

const INIT: StockResult = { ok: false, code: "init" };

export function ReverseForm({ materialId, movementId }: { materialId: string; movementId: string }) {
  const t = useTranslations("stock");
  const [state, action, pending] = useActionState(reverseAction, INIT);
  const [reason, setReason] = useState("");
  return (
    <form action={action} className="flex flex-wrap items-center gap-1">
      <input type="hidden" name="materialId" value={materialId} />
      <input type="hidden" name="movementId" value={movementId} />
      <input name="reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t("reason")} className="input mt-0 w-36 py-1 text-xs" />
      <button className="btn min-h-8 px-2 py-1 text-xs" disabled={pending}>{t("reverse")}</button>
      <FormError r={state} ns="stock.reverseForm" />
    </form>
  );
}
