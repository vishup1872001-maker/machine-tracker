import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { pageUser } from "@/server/auth/current";
import { listBuilds } from "@/server/builds/builds.service";
import { BuildList } from "@/components/builds/BuildList";

export default async function FloorBuilds() {
  const user = await pageUser("ADMIN", "STORE", "SHOP_FLOOR");
  const t = await getTranslations("builds");
  return (
    <div className="space-y-3">
      <Link href="/floor" className="text-blue-700">←</Link>
      <h1 className="text-lg font-semibold">{t("open")}</h1>
      <BuildList builds={await listBuilds(user, { status: "OPEN" })} base="/floor/builds" />
    </div>
  );
}
