import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { pageUser } from "@/server/auth/current";
import { getStockView } from "@/server/stock/stock-view";
import { listMovements } from "@/server/stock/stock.service";
import { listPeople } from "@/server/people/people.service";
import { NotFoundError } from "@/server/errors";
import { formatQty, formatTimestamp } from "@/lib/format";
import { StockActions } from "@/components/stock/StockActions";
import { ReverseForm } from "@/components/stock/ReverseForm";
import { MaterialForm } from "../MaterialForm";
import { BomPanel } from "@/components/bom/BomPanel";
import { BuildList } from "@/components/builds/BuildList";
import { listBuilds } from "@/server/builds/builds.service";
import { materialFormData } from "../formData";

const signed = (q: string) => (q.startsWith("-") ? `−${formatQty(q.slice(1))}` : `+${formatQty(q)}`);

export default async function MaterialPage(props: PageProps<"/materials/[id]">) {
  const user = await pageUser("ADMIN");
  const { id } = await props.params;
  const sp = await props.searchParams;
  const personId = typeof sp.person === "string" && sp.person ? sp.person : undefined;
  const t = await getTranslations("materials");
  const ts = await getTranslations("stock");
  const v = await getStockView(user, id).catch((e) => { if (e instanceof NotFoundError) notFound(); throw e; });
  const m = v.material;
  const [history, everyone] = await Promise.all([listMovements(id, { personId }), listPeople(user, {})]);
  const tz = process.env.FACTORY_TZ ?? "UTC";
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold"><span className="font-mono">{m.partNo}</span> — {m.name}</h1>
        <span className="badge">{ts("onHand")}: <span data-testid="on-hand">{v.onHandText}</span></span>
        {m.low && <span className="badge-red">⚠ {t("low")}</span>}
        {m.binLocation && <span className="text-sm text-slate-600">{ts("bin")}: {m.binLocation}</span>}
      </div>

      {m.kind === "MADE" && <BomPanel user={user} owner={{ materialId: m.id }} />}
      {m.kind === "MADE" && <BuildList builds={await listBuilds(user, { materialId: m.id, status: "OPEN" })} base="/floor/builds" />}
      <div className="max-w-xl">
        <StockActions key={m.id} materialId={m.id} stockUnit={m.stockUnit} purchaseUnit={m.purchaseUnit} machines={v.machines} returnMachines={v.returnMachines} people={v.people} suppliers={v.suppliers} />
      </div>

      <section className="card" data-testid="history">
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <h2 className="font-semibold">{ts("history")}</h2>
          <form className="ml-auto flex gap-2">
            <select name="person" defaultValue={personId ?? ""} className="input mt-0 w-48">
              <option value="">{ts("allPeople")}</option>
              {everyone.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <button className="btn">{ts("filter")}</button>
          </form>
        </div>
        <div className="overflow-x-auto"><table className="table">
          <tbody>
            {history.map((h) => (
              <tr key={h.id} className={h.reversed || h.isReversal ? "text-slate-400" : ""}>
                <td className="whitespace-nowrap">{formatTimestamp(h.at, tz)}</td>
                <td>{h.isReversal ? ts("reversal") : ts(`types.${h.type}`)}</td>
                <td className="text-right tabular-nums">{signed(h.qty)} {m.stockUnit}{h.enteredUnit && h.enteredUnit !== m.stockUnit && h.enteredQty && <span className="text-xs text-slate-500"> ({formatQty(h.enteredQty)} {h.enteredUnit})</span>}</td>
                <td>
                  {h.machineSerial && <Link href={`/floor/machines/${h.machineId}`} className="font-mono text-blue-700 hover:underline">{h.machineSerial}</Link>}
                  {h.supplierName && <span>{h.supplierName}</span>}
                  {h.reference && <span className="text-xs text-slate-500"> · {h.reference}</span>}
                </td>
                <td>{h.personName && <strong>{h.personName}</strong>}<span className="text-xs text-slate-500">{h.personName ? " · " : ""}{ts("enteredBy")} {h.userName}</span></td>
                <td className="text-xs text-slate-600">{h.reason}</td>
                <td>{h.reversed ? <span className="badge">{ts("reversed")}</span> : !h.isReversal && <ReverseForm materialId={m.id} movementId={h.id} />}</td>
              </tr>
            ))}
          </tbody>
        </table></div>
      </section>

      <details className="card"><summary className="cursor-pointer font-medium">{t("edit")}</summary><div className="mt-4"><MaterialForm material={m} {...await materialFormData(user)} /></div></details>
    </div>
  );
}
