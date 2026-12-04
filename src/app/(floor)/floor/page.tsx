import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { pageUser } from "@/server/auth/current";
import { listFloorMachines } from "@/server/machines/floor.service";
import { formatDate } from "@/lib/format";

export default async function FloorHome() {
  const user = await pageUser("ADMIN", "STORE", "SHOP_FLOOR");
  const t = await getTranslations("floor");
  const ts = await getTranslations("stock");
  const tb = await getTranslations("builds");
  const machines = await listFloorMachines(user);
  const groups = new Map<string, typeof machines>();
  for (const m of machines) groups.set(m.stageName, [...(groups.get(m.stageName) ?? []), m]);
  return (
    <div className="space-y-4">
      <Link href="/floor/scan" className="btn-primary w-full min-h-14 text-lg">📷 {t("scan")}</Link>
      {(user.role === "STORE" || user.role === "ADMIN") && (
        <div className="grid grid-cols-3 gap-2">
          <Link href="/floor/stock" className="btn min-h-12">📦 {ts("title")}</Link>
          <Link href="/floor/stock?low=1" className="btn min-h-12">⚠ {ts("lowStock")}</Link>
          <Link href="/floor/builds" className="btn min-h-12">🔧 {tb("open")}</Link>
        </div>
      )}
      <h1 className="text-lg font-semibold">{t("title")}</h1>
      {machines.length === 0 && <p className="text-slate-500">{t("empty")}</p>}
      {[...groups].map(([stage, list]) => (
        <section key={stage}>
          <h2 className="mb-1 text-sm font-semibold uppercase tracking-wide text-slate-500">{stage} · {list.length}</h2>
          <ul className="space-y-2">
            {list.map((m) => (
              <li key={m.id}>
                <Link href={`/floor/machines/${m.id}`} className="card flex min-h-14 items-center gap-3 active:bg-slate-50">
                  <span className="font-mono text-lg font-semibold">{m.serialNo}</span>
                  <span className="truncate text-sm text-slate-600">{m.customerName}</span>
                  <span className="ml-auto text-right text-xs text-slate-500">{t("target")}<br />{formatDate(m.targetDispatchDate)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
