import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { pageUser } from "@/server/auth/current";
import { getOrder } from "@/server/orders/orders.service";
import { getSettings } from "@/server/settings";
import { NotFoundError } from "@/server/errors";
import { formatDate, formatMoney } from "@/lib/format";
import { updateTargetDateAction } from "../actions";
import { listAttachments } from "@/server/attachments/attachments.service";
import { AttachmentList } from "@/components/AttachmentList";
import { PhotoUpload } from "@/components/PhotoUpload";
import { listCustomers } from "@/server/customers/customers.service";
import { OrderEditForms } from "./OrderEditFormsServer";
import { isLate } from "@/server/machines/late";
import { parseDateOnly, todayInFactory } from "@/server/dates";

export default async function OrderPage(props: PageProps<"/orders/[id]">) {
  const user = await pageUser("ADMIN");
  const { id } = await props.params;
  const t = await getTranslations("orders");
  const tc = await getTranslations("common");
  const [o, settings] = await Promise.all([
    getOrder(user, id).catch((e) => { if (e instanceof NotFoundError) notFound(); throw e; }),
    getSettings(),
  ]);
  const today = todayInFactory();
  const ta = await getTranslations("attachments");
  const files = await listAttachments(user, "ORDER", o.id);
  const balance = o.orderValue !== undefined && o.advanceReceived !== undefined ? String(Number(o.orderValue) - Number(o.advanceReceived)) : undefined;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="font-mono text-xl font-semibold">{o.orderNo}</h1>
        <span className="badge">{t(`statuses.${o.status}`)}</span>
        <Link href={`/orders/${o.id}/labels`} className="btn ml-auto">{t("labels")}</Link>
      </div>
      <dl className="card grid gap-3 sm:grid-cols-3">
        <div><dt className="text-xs text-slate-500">{t("customer")}</dt><dd><Link href={`/customers/${o.customer.id}`} className="text-blue-700 hover:underline">{o.customer.name}</Link>{o.customer.company && ` — ${o.customer.company}`}</dd></div>
        <div><dt className="text-xs text-slate-500">{t("orderDate")}</dt><dd>{formatDate(o.orderDate)}</dd></div>
        <div><dt className="text-xs text-slate-500">{t("promisedDeliveryDate")}</dt><dd>{formatDate(o.promisedDeliveryDate)}</dd></div>
        <div><dt className="text-xs text-slate-500">{t("orderValue")}</dt><dd>{formatMoney(o.orderValue, settings.currency)}</dd></div>
        <div><dt className="text-xs text-slate-500">{t("advanceReceived")}</dt><dd>{formatMoney(o.advanceReceived, settings.currency)}</dd></div>
        <div><dt className="text-xs text-slate-500">{t("balance")}</dt><dd>{formatMoney(balance, settings.currency)}</dd></div>
        {o.notes && <div className="sm:col-span-3"><dt className="text-xs text-slate-500">{t("notes")}</dt><dd className="whitespace-pre-wrap">{o.notes}</dd></div>}
      </dl>
      <OrderEditForms order={o} customers={await listCustomers(user, {})} />
      <table className="table card">
        <thead><tr><th>{t("serialNo")}</th><th>{t("model")}</th><th>{t("stage")}</th><th>{t("targetDispatchDate")}</th></tr></thead>
        <tbody>
          {o.machines.map((m) => (
            <tr key={m.id}>
              <td><Link href={`/floor/machines/${m.id}`} className="font-mono text-blue-700 hover:underline">{m.serialNo}</Link></td>
              <td>{m.model.code}</td>
              <td>{m.currentStage.name}{isLate({ targetDispatchDate: parseDateOnly(m.targetDispatchDate), dispatchedAt: m.dispatchedAt ? new Date(m.dispatchedAt) : null }, today) && <span className="badge-red ml-2">{t("late")}</span>}</td>
              <td>
                <form action={updateTargetDateAction} className="flex items-center gap-2">
                  <input type="hidden" name="machineId" value={m.id} />
                  <input type="hidden" name="orderId" value={o.id} />
                  <input type="date" name="date" defaultValue={m.targetDispatchDate} className="input mt-0 w-40" />
                  <button className="btn">{tc("save")}</button>
                </form>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <section className="space-y-3">
        <div className="flex items-center gap-3"><h2 className="text-lg font-semibold">{ta("title")}</h2><div className="ml-auto"><PhotoUpload ownerType="ORDER" ownerId={o.id} /></div></div>
        <AttachmentList items={files} />
      </section>
    </div>
  );
}
