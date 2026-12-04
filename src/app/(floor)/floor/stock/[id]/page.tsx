import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { pageUser } from "@/server/auth/current";
import { getStockView } from "@/server/stock/stock-view";
import { NotFoundError } from "@/server/errors";
import { formatTimestamp } from "@/lib/format";
import { StockActions } from "@/components/stock/StockActions";
import { StartBuildForm } from "@/components/builds/BuildForms";
import { BuildList } from "@/components/builds/BuildList";
import { listBuilds } from "@/server/builds/builds.service";

export default async function FloorStockPage(props: PageProps<"/floor/stock/[id]">) {
  const user = await pageUser("ADMIN", "STORE", "SHOP_FLOOR");
  const { id } = await props.params;
  const t = await getTranslations("stock");
  const v = await getStockView(user, id).catch((e) => { if (e instanceof NotFoundError) notFound(); throw e; });
  const m = v.material;
  return (
    <div className="space-y-4">
      <Link href="/floor/stock" className="text-blue-700">← {t("title")}</Link>
      <div className="card space-y-1">
        <div className="font-mono text-2xl font-bold">{m.partNo}</div>
        <div className="text-slate-700">{m.name}</div>
        {m.binLocation && <div className="text-sm text-slate-600">{t("bin")}: <strong>{m.binLocation}</strong></div>}
        <div className="pt-2 text-lg">{t("onHand")}: <strong data-testid="on-hand">{v.onHandText}</strong>{m.low && <span className="badge-red ml-2">⚠ {t("lowStock")}</span>}</div>
        <div className="text-xs text-slate-500">{t("lastCounted")}: {m.lastCountedAt ? formatTimestamp(m.lastCountedAt, process.env.FACTORY_TZ ?? "UTC") : t("never")}</div>
      </div>
      {m.kind === "MADE" && v.canMove && <StartBuildForm key={`b${m.id}`} materialId={m.id} people={v.people} />}
      {m.kind === "MADE" && <BuildList builds={await listBuilds(user, { status: "OPEN", materialId: m.id })} base="/floor/builds" />}
      {v.canMove
        ? <StockActions key={m.id} materialId={m.id} stockUnit={m.stockUnit} purchaseUnit={m.purchaseUnit} machines={v.machines} returnMachines={v.returnMachines} people={v.people} suppliers={v.suppliers} />
        : <p className="text-sm text-slate-500">{t("readOnly")}</p>}
    </div>
  );
}
