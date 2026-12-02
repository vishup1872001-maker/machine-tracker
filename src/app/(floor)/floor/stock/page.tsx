import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { pageUser } from "@/server/auth/current";
import { listMaterials } from "@/server/materials/materials.service";
import { formatQty } from "@/lib/format";

export default async function FloorStockList(props: PageProps<"/floor/stock">) {
  const user = await pageUser("ADMIN", "STORE", "SHOP_FLOOR");
  const sp = await props.searchParams;
  const search = typeof sp.q === "string" ? sp.q : "";
  const lowOnly = sp.low === "1";
  const t = await getTranslations("stock");
  const rows = await listMaterials(user, { search, lowOnly });
  return (
    <div className="space-y-3">
      <Link href="/floor" className="text-blue-700">← {t("title")}</Link>
      <form className="space-y-2">
        <input name="q" defaultValue={search} placeholder={t("search")} className="input" />
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="low" value="1" defaultChecked={lowOnly} />{t("lowOnly")}</label>
        <button className="btn w-full">{t("filter")}</button>
      </form>
      {rows.length === 0 && <p className="text-slate-500">{t("empty")}</p>}
      <ul className="space-y-2">
        {rows.map((m) => (
          <li key={m.id}>
            <Link href={`/floor/stock/${m.id}`} className="card flex min-h-14 items-center gap-3">
              <span className="font-mono font-semibold">{m.partNo}</span>
              <span className="truncate text-sm text-slate-600">{m.name}</span>
              <span className={`ml-auto text-right text-sm tabular-nums ${m.low ? "font-semibold text-red-700" : ""}`}>{m.low && "⚠ "}{formatQty(m.onHand)} {m.stockUnit}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
