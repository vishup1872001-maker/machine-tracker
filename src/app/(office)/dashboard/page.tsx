import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { pageUser } from "@/server/auth/current";
import { getDashboard } from "@/server/dashboard/dashboard.service";
import { todayInFactory } from "@/server/dates";
import { formatDate, formatQty } from "@/lib/format";
import { getBackupStatus } from "@/server/backup/status";

function Tile({ label, value, alert }: { label: string; value: number; alert?: boolean }) {
  return (
    <div className="card">
      <div className="text-sm text-slate-600">{label}</div>
      <div className={`mt-1 text-3xl font-semibold ${alert && value > 0 ? "text-red-700" : ""}`}>
        {alert && value > 0 && <span aria-hidden className="mr-1">⚠</span>}{value}
      </div>
    </div>
  );
}

export default async function DashboardPage() {
  const user = await pageUser("ADMIN");
  const t = await getTranslations("dashboard");
  const d = await getDashboard(user, todayInFactory());
  const backup = await getBackupStatus();
  const tb = await getTranslations("backup");
  const max = Math.max(1, ...d.perStage.map((s) => s.count));
  const total = d.perStage.reduce((a, s) => a + s.count, 0);
  return (
    <div className="space-y-6">
      {backup.configured && backup.stale && (
        <Link href="/settings/backup" role="alert" className="block rounded border border-red-200 bg-red-50 p-3 font-medium text-red-800">{tb("banner")}</Link>
      )}
      <h1 className="text-xl font-semibold">{t("title")}</h1>
      <div className="grid gap-4 sm:grid-cols-4">
        <Tile label={t("openOrders")} value={d.openOrders} />
        <Tile label={t("dueThisWeek")} value={d.dueThisWeek} />
        <Tile label={t("lateMachines")} value={d.late.length} alert />
        <Tile label={t("lowStockTile")} value={d.lowStockCount} alert />
      </div>

      <section className="card">
        <h2 className="mb-3 font-semibold">{t("pipeline")}</h2>
        {total === 0 ? <p className="text-slate-500">{t("empty")}</p> : (
          <ul className="space-y-1.5" aria-label={t("pipeline")}>
            {d.perStage.map((s) => (
              <li key={s.stageId} className="grid grid-cols-[11rem_1fr_3rem] items-center gap-3 text-sm" title={`${s.name}: ${t("machinesCount", { count: s.count })}`}>
                <span className="truncate text-slate-700">{s.name}</span>
                <span className="h-3 rounded-r bg-slate-100">
                  {s.count > 0 && <span className="block h-3 rounded-r bg-blue-700" style={{ width: `${(s.count / max) * 100}%` }} />}
                </span>
                <span className="text-right tabular-nums text-slate-900">{s.count}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card" data-testid="low-stock">
        <h2 className="mb-3 font-semibold">{t("lowStock")}</h2>
        {d.lowStock.length === 0 ? <p className="text-slate-500">{t("noneLow")}</p> : (
          <table className="table"><tbody>
            {d.lowStock.map((m) => (
              <tr key={m.materialId}>
                <td><Link href={`/materials/${m.materialId}`} className="font-mono text-blue-700 hover:underline">{m.partNo}</Link></td>
                <td>{m.name}</td>
                <td className="text-right tabular-nums"><span className="font-semibold text-red-700">{formatQty(m.onHand)}</span> / {formatQty(m.minStock)} {m.stockUnit}</td>
              </tr>
            ))}
          </tbody></table>
        )}
      </section>

      <section className="card">
        <h2 className="mb-3 font-semibold">{t("lateTitle")}</h2>
        {d.late.length === 0 ? <p className="text-slate-500">{t("noneLate")}</p> : (
          <table className="table">
            <tbody>
              {d.late.map((m) => (
                <tr key={m.machineId}>
                  <td><Link href={`/orders/${m.orderId}`} className="font-mono text-blue-700 hover:underline">{m.serialNo}</Link></td>
                  <td>{m.customerName}</td>
                  <td>{m.stageName}</td>
                  <td>{formatDate(m.targetDispatchDate)}</td>
                  <td><span className="badge-red">⚠ {m.daysLate}d</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
