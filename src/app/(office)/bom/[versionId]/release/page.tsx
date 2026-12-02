import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { pageUser } from "@/server/auth/current";
import { getVersion } from "@/server/bom/bom.service";
import { previewRelease } from "@/server/bom/release.service";
import { NotFoundError } from "@/server/errors";
import { formatDate, formatQty } from "@/lib/format";
import { ReleaseButton } from "@/components/bom/BomForms";

export default async function ReleasePreviewPage(props: PageProps<"/bom/[versionId]/release">) {
  const user = await pageUser("ADMIN");
  const { versionId } = await props.params;
  const t = await getTranslations("release");
  const v = await getVersion(user, versionId).catch((e) => { if (e instanceof NotFoundError) notFound(); throw e; });
  const p = await previewRelease(user, versionId);
  const switching = p.switching.notStarted + p.switching.inProgress.length;
  return (
    <div className="space-y-4">
      <Link href={`/bom/${v.id}`} className="text-blue-700">← v{v.versionNo}</Link>
      <h1 className="text-xl font-semibold">{t("title", { owner: v.owner.code, no: v.versionNo })}</h1>
      {v.owner.type === "model" ? (
        <div className="card" data-testid="switching">
          <strong>{t("switching")}: {switching}</strong> ({p.switching.notStarted} {t("notStarted")}, {p.switching.inProgress.length} {t("inProgress")}) · {t("staying")}: {p.staying}
        </div>
      ) : (
        <div className="card text-sm">{t("framesInStock", { n: formatQty(p.framesInStock ?? "0") })} {t("openBuilds", { n: p.openBuilds ?? 0 })}</div>
      )}
      <section className="card" data-testid="added">
        <h2 className="mb-2 font-semibold">{t("added")}</h2>
        {p.added.length === 0 ? <p className="text-slate-500">{t("none")}</p> : (
          <table className="table"><tbody>{p.added.map((a) => (
            <tr key={a.materialId}><td className="font-mono">{a.partNo}</td><td>{a.name}</td>
              <td>{formatQty(a.qty)} {a.unit} {t("perUnit")}</td><td>{formatQty(a.total)} {a.unit} {t("total")}</td>
              <td>{a.by && <>{t("orderBy")} {formatDate(a.by)} {a.urgent && <span className="badge-red">⚠ {t("urgent")}</span>}</>}
              {a.willReactivate && <span className="badge">{t("reactivate")}</span>}</td></tr>
          ))}</tbody></table>
        )}
      </section>
      <section className="card">
        <h2 className="mb-2 font-semibold">{t("removed")}</h2>
        {p.removed.length === 0 ? <p className="text-slate-500">{t("none")}</p> : (
          <table className="table"><tbody>{p.removed.map((r) => (
            <tr key={r.materialId}><td className="font-mono">{r.partNo}</td><td>{r.name}</td><td>{formatQty(r.onHand)} {r.unit} {t("onHand")}</td><td>{r.willPhaseOut && <span className="badge">{t("phaseOut")}</span>}</td></tr>
          ))}</tbody></table>
        )}
      </section>
      {p.switching.inProgress.length > 0 && (
        <section className="card">
          <h2 className="mb-2 font-semibold">{t("rework")}</h2>
          {p.switching.inProgress.map((m) => (
            <div key={m.machineId} className="border-b border-slate-100 py-2 text-sm">
              <strong className="font-mono">{m.serialNo}</strong>
              {m.returnToStore.map((r) => <span key={`r${r.materialId}`} className="ml-3">↩ {t("returnToStore")}: {formatQty(r.qty)} {r.unit} {r.partNo}</span>)}
              {m.toFit.map((r) => <span key={`f${r.materialId}`} className="ml-3">➕ {t("toFit")}: {formatQty(r.qty)} {r.unit} {r.partNo}</span>)}
            </div>
          ))}
        </section>
      )}
      <ReleaseButton versionId={v.id} label={t("release", { no: v.versionNo })} />
    </div>
  );
}
