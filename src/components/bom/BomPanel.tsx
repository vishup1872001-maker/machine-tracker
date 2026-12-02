import Link from "next/link";
import { getTranslations } from "next-intl/server";
import type { SessionUser } from "@/server/auth/session";
import { listVersions, getVersion, type BomOwner } from "@/server/bom/bom.service";
import { formatQty, formatTimestamp } from "@/lib/format";
import { NewDraftButton } from "./BomForms";

/** Versions and current lines of a model's or in-house item's parts list (design §15.1). */
export async function BomPanel({ user, owner }: { user: SessionUser; owner: BomOwner }) {
  const t = await getTranslations("bom");
  const versions = await listVersions(user, owner);
  const current = versions.find((v) => v.status === "CURRENT");
  const draft = versions.find((v) => v.status === "DRAFT");
  const lines = current ? (await getVersion(user, current.id)).lines : [];
  const tz = process.env.FACTORY_TZ ?? "UTC";
  return (
    <section className="card space-y-3" data-testid="bom-panel">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-lg font-semibold">{t("title")}{current && ` — v${current.versionNo}`}</h2>
        <div className="ml-auto">
          {draft
            ? <Link href={`/bom/${draft.id}`} className="btn-primary">{t("editDraft", { no: draft.versionNo })}</Link>
            : <NewDraftButton ownerType={"modelId" in owner ? "model" : "material"} ownerId={"modelId" in owner ? owner.modelId : owner.materialId} />}
        </div>
      </div>
      {!current ? <p className="text-slate-500">{t("noList")}</p> : (
        <table className="table"><tbody>
          {lines.map((l) => <tr key={l.materialId}><td className="font-mono">{l.partNo}</td><td>{l.name}</td><td className="text-right tabular-nums">{formatQty(l.qty)} {l.unit}</td></tr>)}
        </tbody></table>
      )}
      {versions.length > 0 && (
        <details><summary className="cursor-pointer text-sm text-slate-600">{t("versions")}</summary>
          <table className="table mt-2"><tbody>
            {versions.map((v) => (
              <tr key={v.id}>
                <td><Link href={`/bom/${v.id}`} className="text-blue-700 hover:underline">v{v.versionNo}</Link></td>
                <td><span className={v.status === "CURRENT" ? "inline-block rounded-full bg-green-100 px-2 py-0.5 text-xs font-semibold text-green-800" : "badge"}>{t(`statuses.${v.status}`)}</span></td>
                <td className="text-sm">{v.changeNote}</td>
                <td className="text-xs text-slate-500">{v.releasedAt && t("released", { date: formatTimestamp(v.releasedAt, tz), name: v.releasedBy ?? "" })}</td>
                <td className="text-xs text-slate-500">{v.machineCount > 0 && `${t("machines")}: ${v.machineCount}`}</td>
              </tr>
            ))}
          </tbody></table>
        </details>
      )}
    </section>
  );
}
