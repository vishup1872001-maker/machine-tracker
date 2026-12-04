"use client";

import { useActionState, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { FormError } from "@/components/FormMessages";
import { startBuildAction, finishBuildAction, returnBuildAction, cancelBuildAction, type BuildResult } from "@/app/(floor)/floor/builds/actions";

type Opt = { id: string; label: string };
const INIT: BuildResult = { ok: false, code: "init" };

function useField(state: BuildResult, initial = "") {
  const [v, setV] = useState(initial);
  useEffect(() => { if (state.ok) setV(initial); }, [state, initial]);
  return [v, (e: { target: { value: string } }) => setV(e.target.value)] as const;
}
const Done = ({ state }: { state: BuildResult }) => (state.ok && state.data ? <p role="status" className="font-medium text-green-700">{state.data.done}</p> : null);
function Pick({ name, label, value, onChange, options, placeholder }: { name: string; label: string; value: string; onChange: (e: { target: { value: string } }) => void; options: Opt[]; placeholder: string }) {
  return (
    <label className="block"><span className="text-sm">{label}</span>
      <select name={name} value={value} onChange={onChange} className="input"><option value="">{placeholder}</option>{options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}</select>
    </label>
  );
}

export function StartBuildForm({ materialId, people }: { materialId: string; people: Opt[] }) {
  const t = useTranslations("builds");
  const [state, action, pending] = useActionState(startBuildAction, INIT);
  const [qty, setQty] = useField(state, "1");
  const [personId, setPersonId] = useField(state);
  return (
    <form action={action} data-testid="start-build" className="card space-y-2">
      <h2 className="font-semibold">{t("start")}</h2>
      <input type="hidden" name="materialId" value={materialId} />
      <label className="block"><span className="text-sm">{t("qty")}</span><input name="qty" type="number" min={1} max={100} required value={qty} onChange={setQty} className="input text-lg" /></label>
      <Pick name="personId" label={t("startedBy")} value={personId} onChange={setPersonId} options={people} placeholder={t("pickPerson")} />
      <button className="btn-primary w-full min-h-14 text-lg" disabled={pending}>{t("start")}</button>
      <FormError r={state} ns="builds.startForm" />
    </form>
  );
}

export function FinishBuildForm({ buildJobId, remaining, machines, people }: { buildJobId: string; remaining: number; machines: Opt[]; people: Opt[] }) {
  const t = useTranslations("builds");
  const [state, action, pending] = useActionState(finishBuildAction, INIT);
  const [qty, setQty] = useField(state, String(remaining));
  const [machineId, setMachineId] = useField(state);
  const [personId, setPersonId] = useField(state);
  return (
    <form action={action} data-testid="finish-build" className="card space-y-2">
      <h2 className="font-semibold">{t("finish")}</h2>
      <input type="hidden" name="buildJobId" value={buildJobId} />
      <label className="block"><span className="text-sm">{t("finishQty")}</span><input name="qty" type="number" min={1} max={remaining} required value={qty} onChange={setQty} className="input text-lg" /></label>
      <Pick name="machineId" label={t("toMachine")} value={machineId} onChange={setMachineId} options={machines} placeholder={t("noMachine")} />
      {machineId && <Pick name="personId" label={t("takenBy")} value={personId} onChange={setPersonId} options={people} placeholder={t("pickPerson")} />}
      <button className="btn-primary w-full min-h-14 text-lg" disabled={pending}>{t("finish")}</button>
      <Done state={state} /><FormError r={state} ns="builds.finishForm" />
    </form>
  );
}

export function ReturnLeftoverForm({ buildJobId, components, people }: { buildJobId: string; components: Opt[]; people: Opt[] }) {
  const t = useTranslations("builds");
  const [state, action, pending] = useActionState(returnBuildAction, INIT);
  const [materialId, setMaterialId] = useField(state);
  const [qty, setQty] = useField(state);
  const [personId, setPersonId] = useField(state);
  return (
    <form action={action} className="card space-y-2">
      <h2 className="font-semibold">{t("returnLeftover")}</h2>
      <input type="hidden" name="buildJobId" value={buildJobId} />
      <Pick name="materialId" label={t("part")} value={materialId} onChange={setMaterialId} options={components} placeholder={t("pickPart")} />
      <label className="block"><span className="text-sm">{t("qty")}</span><input name="qty" inputMode="decimal" required value={qty} onChange={setQty} className="input" /></label>
      <Pick name="personId" label={t("takenBy")} value={personId} onChange={setPersonId} options={people} placeholder={t("pickPerson")} />
      <button className="btn w-full" disabled={pending}>{t("return")}</button>
      <Done state={state} /><FormError r={state} ns="builds.returnForm" />
    </form>
  );
}

export function CancelBuildForm({ buildJobId }: { buildJobId: string }) {
  const t = useTranslations("builds");
  const [state, action, pending] = useActionState(cancelBuildAction, INIT);
  const [reason, setReason] = useField(state);
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="buildJobId" value={buildJobId} />
      <label className="flex-1"><span className="text-sm">{t("reason")}</span><input name="reason" value={reason} onChange={setReason} className="input" /></label>
      <button className="btn" disabled={pending}>{t("cancel")}</button>
      <Done state={state} /><FormError r={state} ns="builds.cancelForm" />
    </form>
  );
}
