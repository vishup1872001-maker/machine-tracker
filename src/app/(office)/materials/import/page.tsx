import { getTranslations } from "next-intl/server";
import { pageUser } from "@/server/auth/current";
import { ImportForm } from "./ImportForm";

export default async function ImportPage() {
  await pageUser("ADMIN");
  const t = await getTranslations("import");
  return (<div><h1 className="mb-4 text-xl font-semibold">{t("title")}</h1><ImportForm /></div>);
}
