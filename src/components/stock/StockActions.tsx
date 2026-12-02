"use client";

import { useActionState, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { FormError } from "@/components/FormMessages";
import { receiveAction, issueAction, returnAction, countAction, scrapAction, type StockResult } from "@/app/(floor)/floor/stock/actions";

type Opt = { id: string; label: string };
type Props = {
  materialId: string; stockUnit: string; purchaseUnit: string | null;
  machines: Opt[]; returnMachines: Opt[]; people: Opt[]; suppliers: Opt[];
};
type Tab = "receive" | "issue" | "return" | "count" | "scrap";
const INIT: StockResult = { ok: false, code: "init" };

/** Controlled field that clears after a successful action (React resets uncontrolled fields on every action). */
function useField(state: StockResult, initial = "") {
  const [v, setV] = useState(initial);
  useEffect(() => { if (state.ok) setV(initial); }, [state, initial]);
  return [v, (e: { target: { value: string } }) => setV(e.target.value)] as const;
}

function Done({ state }: { state: StockResult }) {
  return state.ok && state.data ? <p role="status" className="font-medium text-green-700">{state.data.done}</p> : null;
}

function Select({ name, label, value, onChange, options, placeholder, required }: { name: string; label: string; value: string; onChange: (e: { target: { value: string } }) => void; options: Opt[]; placeholder: string; required?: boolean }) {
  return (
    <label className="block"><span className="text-sm">{label}</span>
      <select name={name} value={value} onChange={onChange} required={required} className="input">
        <option value="">{placeholder}</option>
        {options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
      </select>
    </label>
  );
}

function ReceiveForm(p: Props) {
  const t = useTranslations("stock");
  const [state, action, pending] = useActionState(receiveAction, INIT);
  const [qty, setQty] = useField(state);
  const [unit, setUnit] = useState(p.stockUnit);
  const [supplierId, setSupplierId] = useField(state);
  const [reference, setReference] = useField(state);
  return (
    <form action={action} data-testid="receive-form" className="space-y-2">
      <input type="hidden" name="materialId" value={p.materialId} />
      <div className="flex gap-2">
        <label className="flex-1"><span className="text-sm">{t("qty")}</span><input name="qty" inputMode="decimal" required value={qty} onChange={setQty} className="input text-lg" /></label>
        <label className="w-32"><span className="text-sm">{t("unit")}</span>
          <select name="unit" value={unit} onChange={(e) => setUnit(e.target.value)} className="input">
            <option value={p.stockUnit}>{p.stockUnit}</option>
            {p.purchaseUnit && <option value={p.purchaseUnit}>{p.purchaseUnit}</option>}
          </select></label>
      </div>
      <Select name="supplierId" label={t("supplier")} value={supplierId} onChange={setSupplierId} options={p.suppliers} placeholder={t("noSupplier")} />
      <label className="block"><span className="text-sm">{t("reference")}</span><input name="reference" value={reference} onChange={setReference} className="input" /></label>
      <button className="btn-primary w-full min-h-14 text-lg" disabled={pending}>{t("receive")}</button>
      <Done state={state} /><FormError r={state} ns="stock.receiveForm" />
    </form>
  );
}

function MoveForm(p: Props & { kind: "issue" | "return" }) {
  const t = useTranslations("stock");
  const [state, action, pending] = useActionState(p.kind === "issue" ? issueAction : returnAction, INIT);
  const [qty, setQty] = useField(state);
  const [machineId, setMachineId] = useField(state);
  const [personId, setPersonId] = useField(state);
  const machines = p.kind === "issue" ? p.machines : p.returnMachines;
  if (p.kind === "return" && machines.length === 0) return <p className="text-slate-500">{t("noReturnable")}</p>;
  if (p.kind === "issue" && machines.length === 0) return <p className="text-slate-500">{t("noMachines")}</p>;
  return (
    <form action={action} data-testid={`${p.kind}-form`} className="space-y-2">
      <input type="hidden" name="materialId" value={p.materialId} />
      <label className="block"><span className="text-sm">{t("qty")} ({p.stockUnit})</span><input name="qty" inputMode="decimal" required value={qty} onChange={setQty} className="input text-lg" /></label>
      <Select name="machineId" label={t("machine")} value={machineId} onChange={setMachineId} options={machines} placeholder={t("pickMachine")} required />
      <Select name="personId" label={p.kind === "issue" ? t("takenBy") : t("returnedBy")} value={personId} onChange={setPersonId} options={p.people} placeholder={t("pickPerson")} />
      <button className="btn-primary w-full min-h-14 text-lg" disabled={pending}>{p.kind === "issue" ? t("issue") : t("return")}</button>
      <Done state={state} /><FormError r={state} ns={p.kind === "issue" ? "stock.issueForm" : "stock.returnForm"} />
    </form>
  );
}

function CountForm(p: Props) {
  const t = useTranslations("stock");
  const [state, action, pending] = useActionState(countAction, INIT);
  const [counted, setCounted] = useField(state);
  const [reason, setReason] = useField(state);
  return (
    <form action={action} data-testid="count-form" className="space-y-2">
      <input type="hidden" name="materialId" value={p.materialId} />
      <label className="block"><span className="text-sm">{t("counted")} ({p.stockUnit})</span><input name="counted" inputMode="decimal" required value={counted} onChange={setCounted} className="input text-lg" /></label>
      <label className="block"><span className="text-sm">{t("reason")}</span><input name="reason" value={reason} onChange={setReason} className="input" /></label>
      <button className="btn-primary w-full min-h-14 text-lg" disabled={pending}>{t("saveCount")}</button>
      <Done state={state} /><FormError r={state} ns="stock.countForm" />
    </form>
  );
}

function ScrapForm(p: Props) {
  const t = useTranslations("stock");
  const [state, action, pending] = useActionState(scrapAction, INIT);
  const [qty, setQty] = useField(state);
  const [reason, setReason] = useField(state);
  const [personId, setPersonId] = useField(state);
  return (
    <form action={action} data-testid="scrap-form" className="space-y-2">
      <input type="hidden" name="materialId" value={p.materialId} />
      <label className="block"><span className="text-sm">{t("qty")} ({p.stockUnit})</span><input name="qty" inputMode="decimal" required value={qty} onChange={setQty} className="input text-lg" /></label>
      <label className="block"><span className="text-sm">{t("reason")}</span><input name="reason" value={reason} onChange={setReason} className="input" /></label>
      <Select name="personId" label={t("reportedBy")} value={personId} onChange={setPersonId} options={p.people} placeholder={t("pickPerson")} />
      <button className="btn-primary w-full min-h-14 text-lg" disabled={pending}>{t("scrap")}</button>
      <Done state={state} /><FormError r={state} ns="stock.scrapForm" />
    </form>
  );
}

export function StockActions(p: Props) {
  const t = useTranslations("stock");
  const [tab, setTab] = useState<Tab | null>(null);
  const tabs: Tab[] = ["receive", "issue", "return", "count", "scrap"];
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-5 gap-1">
        {tabs.map((k) => (
          <button key={k} type="button" onClick={() => setTab(k)} aria-pressed={tab === k}
            className={`min-h-12 rounded-md border px-1 text-sm font-semibold ${tab === k ? "border-blue-700 bg-blue-700 text-white" : "border-slate-300 bg-white"}`}>
            {t(k)}
          </button>
        ))}
      </div>
      {tab && (
        <div className="card">
          {tab === "receive" && <ReceiveForm {...p} />}
          {tab === "issue" && <MoveForm {...p} kind="issue" />}
          {tab === "return" && <MoveForm {...p} kind="return" />}
          {tab === "count" && <CountForm {...p} />}
          {tab === "scrap" && <ScrapForm {...p} />}
        </div>
      )}
    </div>
  );
}
