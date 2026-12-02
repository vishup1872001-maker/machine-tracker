import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { pageUser } from "@/server/auth/current";
import { getOrder } from "@/server/orders/orders.service";
import { NotFoundError } from "@/server/errors";
import { machineQrPayload, qrSvg } from "@/server/labels/qr";
import { PrintButton } from "./PrintButton";

export default async function LabelsPage(props: PageProps<"/orders/[id]/labels">) {
  const user = await pageUser("ADMIN");
  const { id } = await props.params;
  const t = await getTranslations("labels");
  const o = await getOrder(user, id).catch((e) => { if (e instanceof NotFoundError) notFound(); throw e; });
  const labels = await Promise.all(o.machines.map(async (m) => ({ ...m, svg: await qrSvg(machineQrPayload(m.serialNo)) })));
  return (
    <div>
      <div className="mb-4 flex items-center gap-3 print:hidden">
        <h1 className="text-xl font-semibold">{t("title", { orderNo: o.orderNo })}</h1>
        <PrintButton label={t("print")} />
        <p className="text-sm text-slate-500">{t("help")}</p>
      </div>
      <div className="labels-sheet grid grid-cols-2 gap-0 bg-white">
        {labels.map((l) => (
          <div key={l.id} className="label flex items-center gap-3 border border-dashed border-slate-300 p-3">
            <div className="w-32 shrink-0" dangerouslySetInnerHTML={{ __html: l.svg }} />
            <div className="min-w-0">
              <div className="font-mono text-xl font-bold">{l.serialNo}</div>
              <div className="text-sm">{l.model.code} — {l.model.name}</div>
              <div className="truncate text-sm text-slate-600">{o.customer.name}</div>
              <div className="text-xs text-slate-500">{o.orderNo}</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
