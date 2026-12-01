import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { currentUser, homeFor } from "@/server/auth/current";
import { LoginForm } from "./LoginForm";

export default async function LoginPage() {
  const user = await currentUser();
  if (user) redirect(homeFor(user.role));
  const t = await getTranslations();
  return (
    <main className="mx-auto mt-16 max-w-sm px-4">
      <h1 className="mb-1 text-2xl font-semibold">{t("common.appName")}</h1>
      <p className="mb-6 text-gray-600">{t("login.title")}</p>
      <LoginForm />
    </main>
  );
}
