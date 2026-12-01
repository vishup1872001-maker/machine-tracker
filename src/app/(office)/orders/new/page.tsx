import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { pageUser } from "@/server/auth/current";
import { listCustomers } from "@/server/customers/customers.service";
import { listModels } from "@/server/models/models.service";
import { todayInFactory, toDateOnly } from "@/server/dates";
import { OrderForm } from "./OrderForm";

export default async function NewOrderPage(props: PageProps<"/orders/new">) {
  const user = await pageUser("ADMIN");
  const sp = await props.searchParams;
  const t = await getTranslations("orders");
  const [customers, models] = await Promise.all([listCustomers(user, {}), listModels(user, { activeOnly: true })]);
  return (
    <div>
      <h1 className="mb-4 text-xl font-semibold">{t("new")}</h1>
      {customers.length === 0 && <p className="mb-3 text-amber-700"><Link href="/customers/new" className="underline">{t("noCustomers")}</Link></p>}
      {models.length === 0 && <p className="mb-3 text-amber-700"><Link href="/models" className="underline">{t("noModels")}</Link></p>}
      <OrderForm
        customers={customers.map((c) => ({ id: c.id, label: c.company ? `${c.name} — ${c.company}` : c.name }))}
        models={models.map((m) => ({ id: m.id, label: `${m.code} — ${m.name}` }))}
        today={toDateOnly(todayInFactory())}
        defaultCustomerId={typeof sp.customer === "string" ? sp.customer : undefined}
      />
    </div>
  );
}
