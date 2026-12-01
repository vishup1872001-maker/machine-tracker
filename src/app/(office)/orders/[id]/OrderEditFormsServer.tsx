import { getTranslations } from "next-intl/server";
import type { OrderWithMachines } from "@/server/orders/orders.service";
import { OrderEditForm, CancelForm } from "./OrderEditForms";

/** Collapsed admin panel on the order page: edit details, cancel or reopen. */
export async function OrderEditForms({ order, customers }: { order: OrderWithMachines; customers: { id: string; name: string; company: string | null; archived: boolean }[] }) {
  const t = await getTranslations("orders");
  const options = customers
    .filter((c) => !c.archived || c.id === order.customer.id)
    .map((c) => ({ id: c.id, label: c.company ? `${c.name} — ${c.company}` : c.name }));
  if (!options.some((c) => c.id === order.customer.id)) options.unshift({ id: order.customer.id, label: order.customer.name });
  return (
    <details className="card">
      <summary className="cursor-pointer font-medium">{t("edit")}</summary>
      <div className="mt-4 space-y-6">
        <OrderEditForm
          customers={options}
          order={{
            id: order.id, customerId: order.customer.id, orderDate: order.orderDate, promisedDeliveryDate: order.promisedDeliveryDate,
            orderValue: order.orderValue ?? "0", advanceReceived: order.advanceReceived ?? "0", notes: order.notes, status: order.status,
          }}
        />
        <CancelForm orderId={order.id} cancelled={order.status === "CANCELLED"} />
      </div>
    </details>
  );
}
