import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { pageUser } from "@/server/auth/current";
import { listOrders } from "@/server/orders/orders.service";
import { getSettings } from "@/server/settings";
import { formatDate, formatMoney } from "@/lib/format";
import type { OrderStatus } from "@/generated/prisma/client";

const STATUSES: OrderStatus[] = ["OPEN", "COMPLETED", "CANCELLED"];

export default async function OrdersPage(props: PageProps<"/orders">) {
  const user = await pageUser("ADMIN");
  const sp = await props.searchParams;
  const search = typeof sp.q === "string" ? sp.q : "";
  const status = STATUSES.find((s) => s === sp.status);
  const t = await getTranslations("orders");
  const tc = await getTranslations("common");
  const [orders, settings] = await Promise.all([listOrders(user, { search, status }), getSettings()]);
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold">{t("title")}</h1>
        <form className="flex flex-wrap gap-2">
          <input name="q" defaultValue={search} placeholder={tc("search")} className="input mt-0 w-56" />
          <select name="status" defaultValue={status ?? ""} className="input mt-0 w-40">
            <option value="">{t("allStatuses")}</option>
            {STATUSES.map((s) => <option key={s} value={s}>{t(`statuses.${s}`)}</option>)}
          </select>
          <button className="btn">{tc("search")}</button>
        </form>
        <Link href="/orders/new" className="btn-primary ml-auto">{t("new")}</Link>
      </div>
      {orders.length === 0 ? <p className="text-slate-500">{t("none")}</p> : (
        <table className="table card">
          <thead><tr><th>{t("orderNo")}</th><th>{t("customer")}</th><th>{t("orderDate")}</th><th>{t("promisedDeliveryDate")}</th><th>{t("machines")}</th><th>{t("orderValue")}</th><th>{t("status")}</th></tr></thead>
          <tbody>
            {orders.map((o) => (
              <tr key={o.id}>
                <td><Link href={`/orders/${o.id}`} className="font-mono text-blue-700 hover:underline">{o.orderNo}</Link></td>
                <td>{o.customerName}</td><td>{formatDate(o.orderDate)}</td><td>{formatDate(o.promisedDeliveryDate)}</td>
                <td>{o.machineCount}</td><td>{formatMoney(o.orderValue, settings.currency)}</td>
                <td><span className="badge">{t(`statuses.${o.status}`)}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
