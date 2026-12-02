import { getTranslations } from "next-intl/server";
import { pageUser } from "@/server/auth/current";
import { MaterialForm } from "../MaterialForm";
import { materialFormData } from "../formData";

export default async function NewMaterialPage() {
  const user = await pageUser("ADMIN");
  const t = await getTranslations("materials");
  return (<div><h1 className="mb-4 text-xl font-semibold">{t("new")}</h1><MaterialForm {...await materialFormData(user)} /></div>);
}
