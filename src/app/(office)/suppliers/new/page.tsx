import { getTranslations } from "next-intl/server";
import { pageUser } from "@/server/auth/current";
import { SupplierForm } from "../SupplierForm";

export default async function NewSupplierPage() {
  await pageUser("ADMIN");
  const t = await getTranslations("suppliers");
  return (<div><h1 className="mb-4 text-xl font-semibold">{t("new")}</h1><SupplierForm /></div>);
}
