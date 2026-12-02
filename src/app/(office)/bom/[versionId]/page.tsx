import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { pageUser } from "@/server/auth/current";
import { getVersion } from "@/server/bom/bom.service";
import { listMaterials } from "@/server/materials/materials.service";
import { NotFoundError } from "@/server/errors";
import { formatQty } from "@/lib/format";
import { AddLineForm, NoteForm } from "@/components/bom/BomForms";
import { removeLineAction, deleteDraftAction } from "../actions";

export default async function BomVersionPage(props: PageProps<"/bom/[versionId]">) {
  const user = await pageUser("ADMIN");
  const { versionId } = await props.params;
  const t = await getTranslations("bom");
  const v = await getVersion(user, versionId).catch((e) => { if (e instanceof NotFoundError) notFound(); throw e; });
  const isDraft = v.status === "DRAFT";
  const back = v.owner.type === "model" ? `/models/${v.owner.id}` : `/materials/${v.owner.id}`;
  const choices = isDraft
    ? (await listMaterials(user, {})).filter((m) => m.status !== "OBSOLETE" && m.id !== v.owner.id && (v.owner.type === "model" || m.kind === "BOUGHT"))
        .map((m) => ({ id: m.id, label: `${m.partNo} — ${m.name} (${m.stockUnit})` }))
    : [];
  return (
    <div className="space-y-4">
      <Link href={back} className="text-blue-700">{t("back")}</Link>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold">{v.owner.code} — v{v.versionNo}</h1>
        <span className="badge">{t(`statuses.${v.status}`)}</span>
        {isDraft && <Link href={`/bom/${v.id}/release`} className="btn-primary ml-auto">{t("previewRelease")}</Link>}
      </div>
      {isDraft ? <NoteForm versionId={v.id} note={v.changeNote} /> : <p className="text-sm text-slate-600">{v.changeNote}</p>}
      <table className="table card" data-testid="bom-lines">
        <thead><tr><th>{t("part")}</th><th></th><th className="text-right">{t("qtyPer")}</th><th></th></tr></thead>
        <tbody>
          {v.lines.map((l) => (
            <tr key={l.materialId}>
              <td className="font-mono">{l.partNo}</td><td>{l.name}{l.kind === "MADE" && <span className="badge ml-2">in-house</span>}</td>
              <td className="text-right tabular-nums">{formatQty(l.qty)} {l.unit}</td>
              <td>{isDraft && (
                <form action={removeLineAction}><input type="hidden" name="versionId" value={v.id} /><input type="hidden" name="materialId" value={l.materialId} />
                  <button className="text-sm text-red-700 underline">{t("remove")}</button></form>)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {isDraft ? (
        <>
          <div className="card"><AddLineForm versionId={v.id} materials={choices} /></div>
          <form action={deleteDraftAction}><input type="hidden" name="versionId" value={v.id} /><button className="text-sm text-red-700 underline">{t("deleteDraft")}</button></form>
        </>
      ) : <p className="text-sm text-slate-500">{t("readOnly")}</p>}
    </div>
  );
}
