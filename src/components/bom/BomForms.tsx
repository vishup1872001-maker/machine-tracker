"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { FormError, INIT } from "@/components/FormMessages";
import { newDraftAction, setLineAction, noteAction, releaseAction } from "@/app/(office)/bom/actions";

export function NewDraftButton({ ownerType, ownerId }: { ownerType: "model" | "material"; ownerId: string }) {
  const t = useTranslations("bom");
  const [state, action, pending] = useActionState(newDraftAction, INIT);
  return (
    <form action={action} className="flex items-center gap-2">
      <input type="hidden" name="ownerType" value={ownerType} /><input type="hidden" name="ownerId" value={ownerId} />
      <button className="btn-primary" disabled={pending}>{t("newDraft")}</button>
      <FormError r={state} ns="bom" />
    </form>
  );
}

export function AddLineForm({ versionId, materials }: { versionId: string; materials: { id: string; label: string }[] }) {
  const t = useTranslations("bom");
  const [state, action, pending] = useActionState(setLineAction, INIT);
  const [materialId, setMaterialId] = useState("");
  const [qty, setQty] = useState("");
  return (
    <form action={action} data-testid="add-line" className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="versionId" value={versionId} />
      <label className="min-w-72 flex-1"><span className="text-sm">{t("part")}</span>
        <select name="materialId" required value={materialId} onChange={(e) => setMaterialId(e.target.value)} className="input">
          <option value="">{t("pickMaterial")}</option>
          {materials.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
        </select></label>
      <label className="w-32"><span className="text-sm">{t("qtyPer")}</span><input name="qty" inputMode="decimal" required value={qty} onChange={(e) => setQty(e.target.value)} className="input" /></label>
      <button className="btn-primary" disabled={pending}>{t("add")}</button>
      <div className="w-full"><FormError r={state} ns="bom" /></div>
    </form>
  );
}

export function NoteForm({ versionId, note }: { versionId: string; note: string | null }) {
  const t = useTranslations("bom");
  const [state, action, pending] = useActionState(noteAction, INIT);
  const [v, setV] = useState(note ?? "");
  return (
    <form action={action} className="flex items-end gap-2">
      <input type="hidden" name="versionId" value={versionId} />
      <label className="flex-1"><span className="text-sm">{t("changeNote")}</span><input name="note" value={v} onChange={(e) => setV(e.target.value)} className="input" /></label>
      <button className="btn" disabled={pending}>{t("saveNote")}</button>
      {state.ok && <span className="text-green-700">✓</span>}
    </form>
  );
}

export function ReleaseButton({ versionId, label }: { versionId: string; label: string }) {
  const [state, action, pending] = useActionState(releaseAction, INIT);
  return (
    <form action={action} className="flex items-center gap-3">
      <input type="hidden" name="versionId" value={versionId} />
      <button className="btn-primary" disabled={pending}>{label}</button>
      <FormError r={state} ns="bom" />
    </form>
  );
}
