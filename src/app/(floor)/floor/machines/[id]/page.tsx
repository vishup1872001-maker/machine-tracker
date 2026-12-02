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
import { issuedToMachine } from "@/server/stock/stock.service";

export default async function FloorMachinePage(props: PageProps<"/floor/machines/[id]">) {
  const user = await pageUser("ADMIN", "STORE", "SHOP_FLOOR");
  const { id } = await props.params;
  const t = await getTranslations("floor");
  const tm = await getTranslations("machine");
  const ta = await getTranslations("attachments");
  const m = await getFloorMachine(user, id).catch((e) => { if (e instanceof NotFoundError) notFound(); throw e; });
  const files = await listAttachments(user, "MACHINE", m.id);
  const parts = await issuedToMachine(m.id);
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
        <h2 className="mb-1 font-semibold">{ts("partsIssued")}</h2>
        {parts.length === 0 ? <p className="text-sm text-slate-500">{ts("noParts")}</p> : (
          <ul className="divide-y divide-slate-100 rounded border border-slate-200 bg-white text-sm">
            {parts.map((p) => (
              <li key={p.materialId} className="flex gap-2 px-3 py-2">
                <span className="font-mono">{p.partNo}</span><span className="truncate text-slate-600">{p.name}</span>
                <span className="ml-auto whitespace-nowrap tabular-nums">{formatQty(p.qty)} {p.stockUnit}{p.takenBy.length > 0 && ` · ${p.takenBy.join(", ")}`}</span>
              </li>
            ))}
          </ul>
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
