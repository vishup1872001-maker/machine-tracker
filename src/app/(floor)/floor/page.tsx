import { getTranslations } from "next-intl/server";

// Filled in by Task 11 (machines on floor, scan).
export default async function FloorHome() {
  const t = await getTranslations("nav");
  return <h1 className="text-xl font-semibold">{t("floor")}</h1>;
}
