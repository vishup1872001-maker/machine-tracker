import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { pageUser } from "@/server/auth/current";
import { getFloorMachine } from "@/server/machines/floor.service";
import { listAttachments } from "@/server/attachments/attachments.service";
import { NotFoundError } from "@/server/errors";
import { formatDate, formatTimestamp, formatQty } from "@/lib/format";
import { PhotoUpload } from "@/components/PhotoUpload";
import { AttachmentList } from "@/components/AttachmentList";
import { MoveButton } from "./MoveButton";
import { AdminStageForm } from "./AdminStageForm";
import { listStages } from "@/server/machines/stages.service";
import { machineNeeds } from "@/server/planning/needs";

export default async function FloorMachinePage(props: PageProps<"/floor/machines/[id]">) {
  const user = await pageUser("ADMIN", "STORE", "SHOP_FLOOR");
  const { id } = await props.params;
  const t = await getTranslations("floor");
  const tm = await getTranslations("machine");
  const ta = await getTranslations("attachments");
  const m = await getFloorMachine(user, id).catch((e) => { if (e instanceof NotFoundError) notFound(); throw e; });
  const files = await listAttachments(user, "MACHINE", m.id);
  const needs = await machineNeeds(m.id);
  const tn = await getTranslations("needs");
  const ts = await getTranslations("stock");
  const canMove = user.role === "ADMIN" || user.role === "SHOP_FLOOR";
  return (
    <div className="space-y-4">
      <Link href="/floor" className="text-blue-700">{t("back")}</Link>
      <div className="card space-y-1">
        <div className="font-mono text-2xl font-bold">{m.serialNo}</div>
        <div className="text-sm text-slate-600">{t("model")}: {m.model.code} — {m.model.name}</div>
        <div className="text-sm text-slate-600">{t("customer")}: {m.customerName} · {t("order")}: {m.orderNo}</div>
        <div className="text-sm text-slate-600">{t("target")}: {formatDate(m.targetDispatchDate)}</div>
        <div className="pt-2 text-lg">{t("stage")}: <strong data-testid="current-stage">{m.currentStage.name}</strong></div>
      </div>
      {canMove && (m.nextStage
        ? <MoveButton key={m.id} machineId={m.id} fromStageId={m.currentStage.id} next={m.nextStage} />
        : <p className="text-slate-500">{tm("lastStage")}</p>)}
      {user.role === "ADMIN" && (
        <AdminStageForm key={m.currentStage.id} machineId={m.id} fromStageId={m.currentStage.id}
          stages={(await listStages()).filter((s) => s.active && s.id !== m.currentStage.id).map((s) => ({ id: s.id, name: s.name }))} />
      )}
      <section data-testid="parts-issued">
        <h2 className="mb-1 font-semibold">{tn("title")}</h2>
        <p className="mb-1 text-xs text-slate-500">{needs.hasBom ? tn("version", { no: needs.versionNo ?? 0 }) : tn("noBom")}</p>
        {needs.rows.length === 0 ? <p className="text-sm text-slate-500">{ts("noParts")}</p> : (
          <div className="overflow-x-auto"><table className="table rounded border border-slate-200 bg-white">
            <thead><tr><th>{ts("partsIssued")}</th>{needs.hasBom && <th className="text-right">{tn("needed")}</th>}<th className="text-right">{tn("issued")}</th>{needs.hasBom && <th className="text-right">{tn("still")}</th>}</tr></thead>
            <tbody>{needs.rows.map((r) => (
              <tr key={r.materialId}>
                <td><span className="font-mono">{r.partNo}</span> <span className="text-slate-600">{r.name}</span>{r.takenBy.length > 0 && <span className="text-xs text-slate-500"> · {r.takenBy.join(", ")}</span>}</td>
                {needs.hasBom && <td className="text-right tabular-nums">{formatQty(r.needed)} {r.unit}</td>}
                <td className="text-right tabular-nums">{formatQty(r.issued)} {r.unit}</td>
                {needs.hasBom && <td className="text-right tabular-nums">{Number(r.excess) > 0 ? <span className="font-semibold text-amber-700">↩ {tn("excess")} {formatQty(r.excess)} {r.unit}</span> : Number(r.stillNeeded) > 0 ? <strong>{formatQty(r.stillNeeded)} {r.unit}</strong> : tn("done")}</td>}
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </section>
      <section className="space-y-2">
        <h2 className="font-semibold">{ta("title")}</h2>
        <PhotoUpload ownerType="MACHINE" ownerId={m.id} big />
        <AttachmentList items={files} />
      </section>
      <section>
        <h2 className="mb-1 font-semibold">{tm("history")}</h2>
        <ol className="space-y-1 text-sm">
          {m.history.map((h, i) => (
            <li key={i} className="border-l-2 border-blue-200 pl-3">
              <strong>{h.stageName}</strong> · {formatTimestamp(h.at, process.env.FACTORY_TZ ?? "UTC")} · {h.userName}{h.note && <span className="block text-slate-600">“{h.note}”</span>}
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
