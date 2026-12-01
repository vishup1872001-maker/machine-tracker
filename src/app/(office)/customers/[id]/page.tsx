import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { pageUser } from "@/server/auth/current";
import { getCustomer } from "@/server/customers/customers.service";
import { NotFoundError } from "@/server/errors";
import { CustomerForm } from "../CustomerForm";
import { archiveCustomerAction } from "../actions";

export default async function CustomerPage(props: PageProps<"/customers/[id]">) {
  const user = await pageUser("ADMIN");
  const { id } = await props.params;
  const t = await getTranslations("customers");
  const c = await getCustomer(user, id).catch((e) => { if (e instanceof NotFoundError) notFound(); throw e; });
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
      {/* Order history for this customer is added with orders (Task 7). */}
    </div>
  );
}
