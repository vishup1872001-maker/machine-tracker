import { getTranslations } from "next-intl/server";
import { pageUser } from "@/server/auth/current";
import { CustomerForm } from "../CustomerForm";

export default async function NewCustomerPage() {
  await pageUser("ADMIN");
  const t = await getTranslations("customers");
  return (<div><h1 className="mb-4 text-xl font-semibold">{t("new")}</h1><CustomerForm /></div>);
}
