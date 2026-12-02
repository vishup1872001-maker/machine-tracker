import { getTranslations } from "next-intl/server";
import { pageUser } from "@/server/auth/current";
import { listMaterials } from "@/server/materials/materials.service";
import { binQrPayload, qrSvg } from "@/server/labels/qr";
import { PrintButton } from "../../orders/[id]/labels/PrintButton";

export default async function BinLabelsPage(props: PageProps<"/materials/labels">) {
  const user = await pageUser("ADMIN");
  const sp = await props.searchParams;
  const category = typeof sp.category === "string" && sp.category ? sp.category : undefined;
  const t = await getTranslations("labels");
  const rows = await listMaterials(user, { category });
  const labels = await Promise.all(rows.map(async (m) => ({ ...m, svg: await qrSvg(binQrPayload(m.partNo)) })));
  return (
    <div>
      <div className="mb-4 flex items-center gap-3 print:hidden">
        <h1 className="text-xl font-semibold">{t("binTitle")}</h1>
        <PrintButton label={t("print")} />
        <p className="text-sm text-slate-500">{t("binHelp")}</p>
      </div>
      <div className="labels-sheet grid grid-cols-2 bg-white">
        {labels.map((l) => (
          <div key={l.id} className="label flex items-center gap-3 border border-dashed border-slate-300 p-3">
            <div className="w-32 shrink-0" dangerouslySetInnerHTML={{ __html: l.svg }} />
            <div className="min-w-0">
              <div className="font-mono text-xl font-bold">{l.partNo}</div>
              <div className="truncate text-sm">{l.name}</div>
              <div className="text-sm text-slate-600">{l.binLocation} · {l.stockUnit}</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
