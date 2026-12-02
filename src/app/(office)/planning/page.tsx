import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { pageUser } from "@/server/auth/current";
import { getPlan } from "@/server/planning/planning.service";
import type { PlanRow } from "@/server/planning/plan";
import { formatDate, formatQty } from "@/lib/format";

export default async function PlanningPage() {
  const user = await pageUser("ADMIN");
  const t = await getTranslations("planning");
  const plan = await getPlan(user);
  const Rows = ({ rows, kind }: { rows: PlanRow[]; kind: "build" | "buy" }) => (
    <table className="table card" data-testid={`${kind}-rows`}>
      <thead><tr><th>{t("part")}</th><th className="text-right">{t("need")}</th><th className="text-right">{t("have")}</th>{kind === "build" && <th className="text-right">{t("beingBuilt")}</th>}<th className="text-right">{t("qty")}</th><th>{t("by")}</th><th>{t("machines")}</th></tr></thead>
      <tbody>
        {rows.length === 0 && <tr><td colSpan={7} className="text-slate-500">{kind === "build" ? t("nothingBuild") : t("nothingBuy")}</td></tr>}
        {rows.map((r) => (
          <tr key={r.materialId}>
            <td><Link href={`/materials/${r.materialId}`} className="font-mono text-blue-700 hover:underline">{r.partNo}</Link> {r.name}</td>
            <td className="text-right tabular-nums">{formatQty(r.need)} {r.unit}</td>
            <td className="text-right tabular-nums">{formatQty(r.have)}</td>
            {kind === "build" && <td className="text-right tabular-nums">{formatQty(r.beingBuilt ?? "0")}</td>}
            <td className="text-right font-semibold tabular-nums">{formatQty(r.qty)} {r.unit}{r.purchaseQty && <span className="block text-xs font-normal text-slate-500">= {formatQty(r.purchaseQty)} {r.purchaseUnit}</span>}</td>
            <td className="whitespace-nowrap">{formatDate(r.by)} {r.urgent && <span className="badge-red">⚠ {t("urgent")}</span>}</td>
            <td className="text-xs">{r.machines.join(", ")}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold">{t("title")}</h1>
        <span className="text-sm text-slate-500">{t("asOf", { date: formatDate(plan.today) })}</span>
        <Link href="/builds" className="btn ml-auto">{t("builds")}</Link>
        <a href="/api/planning/xlsx" className="btn">⬇ {t("excel")}</a>
      </div>
      {plan.warnings.length > 0 && (
        <section className="card border-amber-300 bg-amber-50">
          <h2 className="mb-1 font-semibold">{t("warnings")}</h2>
          <ul className="list-disc pl-5 text-sm">{plan.warnings.map((w, i) => (
            <li key={i}>{t(`warn.${w.kind}`, { part: `${w.partNo ?? ""} ${w.name ?? ""}`.trim(), need: `${formatQty(w.need ?? "0")} ${w.unit ?? ""}`.trim(), machines: w.machines.join(", ") })}</li>
          ))}</ul>
        </section>
      )}
      <section><h2 className="mb-2 font-semibold">{t("build")}</h2><Rows rows={plan.build} kind="build" /></section>
      <section><h2 className="mb-2 font-semibold">{t("buy")}</h2><Rows rows={plan.buy} kind="buy" /></section>
    </div>
  );
}
