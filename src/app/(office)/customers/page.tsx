import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { pageUser } from "@/server/auth/current";
import { listCustomers } from "@/server/customers/customers.service";

export default async function CustomersPage(props: PageProps<"/customers">) {
  const user = await pageUser("ADMIN");
  const sp = await props.searchParams;
  const search = typeof sp.q === "string" ? sp.q : "";
  const includeArchived = sp.archived === "1";
  const t = await getTranslations();
  const customers = await listCustomers(user, { search, includeArchived });
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold">{t("customers.title")}</h1>
        <form className="flex gap-2">
          <input name="q" defaultValue={search} placeholder={t("common.search")} className="input mt-0 w-56" />
          <label className="flex items-center gap-1 text-sm"><input type="checkbox" name="archived" value="1" defaultChecked={includeArchived} />{t("customers.showArchived")}</label>
          <button className="btn">{t("common.search")}</button>
        </form>
        <Link href="/customers/new" className="btn-primary ml-auto">{t("customers.new")}</Link>
      </div>
      {customers.length === 0 ? <p className="text-slate-500">{t("customers.none")}</p> : (
        <table className="table card">
          <thead><tr><th>{t("customers.name")}</th><th>{t("customers.company")}</th><th>{t("customers.phone")}</th><th>{t("customers.orders")}</th></tr></thead>
          <tbody>
            {customers.map((c) => (
              <tr key={c.id} className={c.archived ? "opacity-50" : ""}>
                <td><Link href={`/customers/${c.id}`} className="text-blue-700 hover:underline">{c.name}</Link>{c.archived && <span className="badge ml-2">{t("customers.archived")}</span>}</td>
                <td>{c.company}</td><td>{c.phone}</td><td>{c._count.orders}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
