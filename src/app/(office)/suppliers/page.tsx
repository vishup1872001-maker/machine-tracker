import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { pageUser } from "@/server/auth/current";
import { listSuppliers } from "@/server/suppliers/suppliers.service";

export default async function SuppliersPage(props: PageProps<"/suppliers">) {
  const user = await pageUser("ADMIN");
  const sp = await props.searchParams;
  const search = typeof sp.q === "string" ? sp.q : "";
  const includeArchived = sp.archived === "1";
  const t = await getTranslations();
  const suppliers = await listSuppliers(user, { search, includeArchived });
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold">{t("suppliers.title")}</h1>
        <form className="flex gap-2">
          <input name="q" defaultValue={search} placeholder={t("common.search")} className="input mt-0 w-56" />
          <label className="flex items-center gap-1 text-sm"><input type="checkbox" name="archived" value="1" defaultChecked={includeArchived} />{t("suppliers.showArchived")}</label>
          <button className="btn">{t("common.search")}</button>
        </form>
        <Link href="/suppliers/new" className="btn-primary ml-auto">{t("suppliers.new")}</Link>
      </div>
      {suppliers.length === 0 ? <p className="text-slate-500">{t("suppliers.none")}</p> : (
        <table className="table card">
          <thead><tr><th>{t("suppliers.name")}</th><th>{t("suppliers.contactPerson")}</th><th>{t("suppliers.phone")}</th><th>{t("suppliers.leadTimeDays")}</th><th>{t("suppliers.materials")}</th></tr></thead>
          <tbody>{suppliers.map((s) => (
            <tr key={s.id} className={s.archived ? "opacity-50" : ""}>
              <td><Link href={`/suppliers/${s.id}`} className="text-blue-700 hover:underline">{s.name}</Link>{s.archived && <span className="badge ml-2">{t("suppliers.archived")}</span>}</td>
              <td>{s.contactPerson}</td><td>{s.phone}</td><td>{s.leadTimeDays ?? ""}</td><td>{s._count.materials}</td>
            </tr>
          ))}</tbody>
        </table>
      )}
    </div>
  );
}
