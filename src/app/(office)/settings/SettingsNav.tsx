import Link from "next/link";
import { getTranslations } from "next-intl/server";

export async function SettingsNav() {
  const t = await getTranslations("nav");
  return (
    <div className="mb-6 flex gap-4 border-b border-slate-200 pb-2 text-sm">
      <Link href="/settings/users" className="hover:text-blue-700">{t("users")}</Link>
      <Link href="/settings/people" className="hover:text-blue-700">{t("people")}</Link>
      <Link href="/settings/stages" className="hover:text-blue-700">{t("stages")}</Link>
      <Link href="/settings/backup" className="hover:text-blue-700">{t("backup")}</Link>
    </div>
  );
}
