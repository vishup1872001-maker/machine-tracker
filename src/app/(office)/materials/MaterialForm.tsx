"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { FormError, INIT } from "@/components/FormMessages";
import { saveMaterialAction } from "./actions";

type M = { id: string; partNo: string; name: string; category: string | null; stockUnit: string; purchaseUnit: string | null; purchaseFactor: string | null; binLocation: string | null; minStock: string; preferredSupplierId: string | null; leadTimeDays: number | null; status: string; notes: string | null; kind: string; buildDays: number | null };
type UnitOpt = { code: string; whole: boolean };

export function MaterialForm({ material, units, suppliers, categories }: { material?: M; units: UnitOpt[]; suppliers: { id: string; name: string }[]; categories: string[] }) {
  const t = useTranslations("materials");
  const tc = useTranslations("common");
  const [state, action, pending] = useActionState(saveMaterialAction, INIT);
  // Controlled so the live hint updates and nothing is lost if the server rejects the form.
  const [stockUnit, setStockUnit] = useState(material?.stockUnit ?? "pcs");
  const [purchaseUnit, setPurchaseUnit] = useState(material?.purchaseUnit ?? "");
  const [factor, setFactor] = useState(material?.purchaseFactor ?? "");
  const [kind, setKind] = useState(material?.kind ?? "BOUGHT");
  const whole = units.find((u) => u.code === stockUnit)?.whole;
  const showWholeHint = whole && purchaseUnit && factor && !/^\d+$/.test(factor);
  return (
    <form action={action} className="card grid max-w-3xl gap-3 sm:grid-cols-3">
      {material && <input type="hidden" name="id" value={material.id} />}
      <label><span className="text-sm">{t("partNo")} *</span><input name="partNo" required defaultValue={material?.partNo} className="input font-mono uppercase" /></label>
      <label className="sm:col-span-2"><span className="text-sm">{t("name")} *</span><input name="name" required defaultValue={material?.name} className="input" /></label>
      <label><span className="text-sm">{t("category")}</span><input name="category" list="categories" defaultValue={material?.category ?? ""} className="input" />
        <datalist id="categories">{categories.map((c) => <option key={c} value={c} />)}</datalist></label>
      <label><span className="text-sm">{t("binLocation")}</span><input name="binLocation" defaultValue={material?.binLocation ?? ""} className="input" /></label>
      <label><span className="text-sm">{t("status")}</span>
        <select name="status" defaultValue={material?.status ?? "ACTIVE"} className="input">
          {(["ACTIVE", "PHASING_OUT", "OBSOLETE"] as const).map((s) => <option key={s} value={s}>{t(`statuses.${s}`)}</option>)}
        </select></label>
      <label><span className="text-sm">{t("kind")}</span>
        <select name="kind" value={kind} onChange={(e) => setKind(e.target.value)} className="input">
          <option value="BOUGHT">{t("kinds.BOUGHT")}</option><option value="MADE">{t("kinds.MADE")}</option>
        </select></label>
      {kind === "MADE"
        ? <label><span className="text-sm">{t("buildDays")} *</span><input name="buildDays" type="number" min={0} max={365} required defaultValue={material?.buildDays ?? ""} className="input" /></label>
        : <span />}
      <span />
      <label><span className="text-sm">{t("stockUnit")} *</span>
        <select name="stockUnit" value={stockUnit} onChange={(e) => setStockUnit(e.target.value)} className="input">
          {units.map((u) => <option key={u.code} value={u.code}>{u.code}</option>)}
        </select><span className="text-xs text-slate-500">{t("stockUnitHelp")}</span></label>
      <label><span className="text-sm">{t("purchaseUnit")}</span>
        <select name="purchaseUnit" value={purchaseUnit} onChange={(e) => setPurchaseUnit(e.target.value)} className="input">
          <option value="">—</option>
          {units.filter((u) => u.code !== stockUnit).map((u) => <option key={u.code} value={u.code}>{u.code}</option>)}
        </select></label>
      <label><span className="text-sm">{t("purchaseFactor")}</span>
        <div className="flex items-center gap-2">
          <span className="whitespace-nowrap text-sm">1 {purchaseUnit || "…"} =</span>
          <input name="purchaseFactor" inputMode="decimal" disabled={!purchaseUnit} value={factor} onChange={(e) => setFactor(e.target.value)} className="input mt-0" />
          <span className="text-sm">{stockUnit}</span>
        </div></label>
      {showWholeHint && <p className="text-xs text-amber-700 sm:col-span-3">{t("wholeHint", { unit: stockUnit })}</p>}
      <label><span className="text-sm">{t("minStock")} ({stockUnit})</span><input name="minStock" inputMode="decimal" defaultValue={material?.minStock ?? "0"} className="input" /></label>
      <label><span className="text-sm">{t("preferredSupplier")}</span>
        <select name="preferredSupplierId" defaultValue={material?.preferredSupplierId ?? ""} className="input">
          <option value="">{t("noneSupplier")}</option>
          {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select></label>
      <label><span className="text-sm">{t("leadTimeDays")}</span><input name="leadTimeDays" type="number" min={0} max={365} defaultValue={material?.leadTimeDays ?? ""} className="input" /></label>
      <label className="sm:col-span-3"><span className="text-sm">{t("notes")}</span><textarea name="notes" rows={2} defaultValue={material?.notes ?? ""} className="input" /></label>
      <div className="flex items-center gap-3 sm:col-span-3"><button className="btn-primary" disabled={pending}>{tc("save")}</button><FormError r={state} ns="materials" /></div>
    </form>
  );
}
