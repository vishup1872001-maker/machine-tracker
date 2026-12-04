import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { pageUser } from "@/server/auth/current";
import { logoutAction } from "@/app/login/actions";

export default async function OfficeLayout({ children }: { children: React.ReactNode }) {
  const user = await pageUser("ADMIN");
  const t = await getTranslations();
  const links = [
    ["/dashboard", t("nav.dashboard")],
    ["/orders", t("nav.orders")],
    ["/customers", t("nav.customers")],
    ["/models", t("nav.models")],
    ["/materials", t("nav.materials")],
    ["/suppliers", t("nav.suppliers")],
    ["/planning", t("nav.buying")],
    ["/builds", t("nav.builds")],
    ["/settings/users", t("nav.settings")],
  ] as const;
  return (
    <div className="flex min-h-full flex-col">
      <header className="border-b border-slate-200 bg-white">
        <nav className="mx-auto flex max-w-7xl flex-wrap items-center gap-4 px-4 py-3">
          <span className="font-semibold">{t("common.appName")}</span>
          {links.map(([href, label]) => (
            <Link key={href} href={href} className="text-slate-700 hover:text-blue-700">{label}</Link>
          ))}
          <span className="ml-auto text-sm text-slate-500">{user.name}</span>
          <form action={logoutAction}><button className="text-sm text-slate-600 underline">{t("common.logout")}</button></form>
        </nav>
      </header>
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6">{children}</main>
    </div>
  );
}
