import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { pageUser } from "@/server/auth/current";
import { getCustomer } from "@/server/customers/customers.service";
import { NotFoundError } from "@/server/errors";
import Link from "next/link";
import { listOrders } from "@/server/orders/orders.service";
import { formatDate } from "@/lib/format";
import { CustomerForm } from "../CustomerForm";
import { archiveCustomerAction } from "../actions";

export default async function CustomerPage(props: PageProps<"/customers/[id]">) {
  const user = await pageUser("ADMIN");
  const { id } = await props.params;
  const t = await getTranslations("customers");
  const to = await getTranslations("orders");
  const c = await getCustomer(user, id).catch((e) => { if (e instanceof NotFoundError) notFound(); throw e; });
  const orders = await listOrders(user, { customerId: c.id });
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <h1 className="text-xl font-semibold">{c.name}</h1>
        {c.archived && <span className="badge">{t("archived")}</span>}
        <form action={archiveCustomerAction} className="ml-auto">
          <input type="hidden" name="id" value={c.id} />
          <input type="hidden" name="archived" value={String(!c.archived)} />
          <button className="btn">{c.archived ? t("unarchive") : t("archive")}</button>
        </form>
      </div>
      <CustomerForm customer={c} />
      <section>
        <div className="mb-2 flex items-center gap-3">
          <h2 className="text-lg font-semibold">{t("orders")}</h2>
          {!c.archived && <Link href={`/orders/new?customer=${c.id}`} className="btn ml-auto">{to("new")}</Link>}
        </div>
        {orders.length === 0 ? <p className="text-slate-500">{t("noOrders")}</p> : (
          <table className="table card">
            <thead><tr><th>{to("orderNo")}</th><th>{to("orderDate")}</th><th>{to("machines")}</th><th>{to("status")}</th></tr></thead>
            <tbody>{orders.map((o) => (
              <tr key={o.id}><td><Link href={`/orders/${o.id}`} className="font-mono text-blue-700 hover:underline">{o.orderNo}</Link></td><td>{formatDate(o.orderDate)}</td><td>{o.machineCount}</td><td>{to(`statuses.${o.status}`)}</td></tr>
            ))}</tbody>
          </table>
        )}
      </section>
    </div>
  );
}
