import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { pageUser } from "@/server/auth/current";
import { listMaterials, listCategories } from "@/server/materials/materials.service";
import { formatQty } from "@/lib/format";

export default async function MaterialsPage(props: PageProps<"/materials">) {
  const user = await pageUser("ADMIN");
  const sp = await props.searchParams;
  const search = typeof sp.q === "string" ? sp.q : "";
  const category = typeof sp.category === "string" && sp.category ? sp.category : undefined;
  const lowOnly = sp.low === "1";
  const includeObsolete = sp.obsolete === "1";
  const t = await getTranslations();
  const [rows, categories] = await Promise.all([listMaterials(user, { search, category, lowOnly, includeObsolete }), listCategories()]);
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold">{t("materials.title")}</h1>
        <form className="flex flex-wrap items-center gap-2">
          <input name="q" defaultValue={search} placeholder={t("common.search")} className="input mt-0 w-48" />
          <select name="category" defaultValue={category ?? ""} className="input mt-0 w-44">
            <option value="">{t("materials.allCategories")}</option>
            {categories.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <label className="flex items-center gap-1 text-sm"><input type="checkbox" name="low" value="1" defaultChecked={lowOnly} />{t("materials.lowOnly")}</label>
          <label className="flex items-center gap-1 text-sm"><input type="checkbox" name="obsolete" value="1" defaultChecked={includeObsolete} />{t("materials.showObsolete")}</label>
          <button className="btn">{t("common.search")}</button>
        </form>
        <div className="ml-auto flex gap-2">
          <Link href="/materials/import" className="btn">{t("materials.import")}</Link>
          <Link href="/materials/labels" className="btn">{t("materials.labels")}</Link>
          <Link href="/materials/new" className="btn-primary">{t("materials.new")}</Link>
        </div>
      </div>
      {rows.length === 0 ? <p className="text-slate-500">{t("materials.none")}</p> : (
        <table className="table card">
          <thead><tr><th>{t("materials.partNo")}</th><th>{t("materials.name")}</th><th>{t("materials.category")}</th><th className="text-right">{t("materials.onHand")}</th><th className="text-right">{t("materials.minStock")}</th><th>{t("materials.binLocation")}</th><th></th></tr></thead>
          <tbody>{rows.map((m) => (
            <tr key={m.id} className={m.status === "OBSOLETE" ? "opacity-50" : ""}>
              <td><Link href={`/materials/${m.id}`} className="font-mono text-blue-700 hover:underline">{m.partNo}</Link></td>
              <td>{m.name}</td><td>{m.category}</td>
              <td className="text-right tabular-nums">{formatQty(m.onHand)} {m.stockUnit}</td>
              <td className="text-right tabular-nums">{formatQty(m.minStock)}</td>
              <td>{m.binLocation}</td>
              <td>{m.low && <span className="badge-red">⚠ {t("materials.low")}</span>}{m.status !== "ACTIVE" && <span className="badge ml-1">{t(`materials.statuses.${m.status}`)}</span>}</td>
            </tr>
          ))}</tbody>
        </table>
      )}
    </div>
  );
}
