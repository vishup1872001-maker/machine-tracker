import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { pageUser } from "@/server/auth/current";
import { Scanner } from "./Scanner";

export default async function ScanPage(props: PageProps<"/floor/scan">) {
  await pageUser("ADMIN", "STORE", "SHOP_FLOOR");
  const t = await getTranslations("floor");
  const sp = await props.searchParams;
  const notFound = sp.notfound;
  const notFoundBin = sp.notfoundbin;
  return (
    <div className="space-y-4">
      <Link href="/floor" className="text-blue-700">{t("back")}</Link>
      <h1 className="text-lg font-semibold">{t("scanTitle")}</h1>
      {typeof notFound === "string" && <p role="alert" className="rounded bg-red-50 p-3 text-red-800">{t("notFound", { serial: notFound })}</p>}
      {typeof notFoundBin === "string" && <p role="alert" className="rounded bg-red-50 p-3 text-red-800">{t("notFoundBin", { partNo: notFoundBin })}</p>}
      <p className="text-sm text-slate-600">{t("scanHelp")}</p>
      <Scanner />
      <form action="/floor/go" className="flex gap-2">
        <label className="flex-1"><span className="text-sm">{t("manual")}</span>
          <input name="serial" required autoCapitalize="characters" className="input font-mono" placeholder="M200-0001" /></label>
        <button className="btn-primary self-end">{t("open")}</button>
      </form>
    </div>
  );
}
