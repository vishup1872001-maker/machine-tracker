import { getTranslations } from "next-intl/server";
import { pageUser } from "@/server/auth/current";
import { listStages } from "@/server/machines/stages.service";
import { SettingsNav } from "../SettingsNav";
import { StagesForm } from "./StagesForm";

export default async function StagesPage(props: PageProps<"/settings/stages">) {
  await pageUser("ADMIN");
  const saved = (await props.searchParams).saved === "1";
  const t = await getTranslations("stages");
  const stages = await listStages();
  return (
    <div>
      <SettingsNav />
      <h1 className="mb-1 text-xl font-semibold">{t("title")}</h1>
      <p className="mb-4 max-w-2xl text-sm text-slate-600">{t("help")}</p>
      <StagesForm stages={stages} saved={saved} key={stages.map((s) => `${s.id}${s.sequence}${s.name}${s.active}`).join()} />
    </div>
  );
}
