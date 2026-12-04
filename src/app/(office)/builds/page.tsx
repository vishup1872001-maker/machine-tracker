import { getTranslations } from "next-intl/server";
import { pageUser } from "@/server/auth/current";
import { listBuilds } from "@/server/builds/builds.service";
import { BuildList } from "@/components/builds/BuildList";

export default async function OfficeBuilds(props: PageProps<"/builds">) {
  const user = await pageUser("ADMIN");
  const sp = await props.searchParams;
  const status = sp.all === "1" ? undefined : ("OPEN" as const);
  const t = await getTranslations("builds");
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3"><h1 className="text-xl font-semibold">{t("title")}</h1>
        <a href={status ? "/builds?all=1" : "/builds"} className="ml-auto text-sm text-blue-700 underline">{status ? "All" : t("open")}</a></div>
      <BuildList builds={await listBuilds(user, { status })} base="/floor/builds" />
    </div>
  );
}
