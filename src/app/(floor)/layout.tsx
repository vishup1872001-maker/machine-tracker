import { getTranslations } from "next-intl/server";
import { pageUser } from "@/server/auth/current";
import { logoutAction } from "@/app/login/actions";

export default async function FloorLayout({ children }: { children: React.ReactNode }) {
  const user = await pageUser("ADMIN", "STORE", "SHOP_FLOOR");
  const t = await getTranslations();
  return (
    <div className="flex min-h-full flex-col">
      <header className="flex items-center gap-3 bg-blue-800 px-4 py-3 text-white">
        <span className="text-lg font-semibold">{t("nav.floor")}</span>
        <span className="ml-auto text-sm opacity-80">{user.name}</span>
        <form action={logoutAction}><button className="text-sm underline">{t("common.logout")}</button></form>
      </header>
      <main className="mx-auto w-full max-w-xl flex-1 px-3 py-4">{children}</main>
    </div>
  );
}
