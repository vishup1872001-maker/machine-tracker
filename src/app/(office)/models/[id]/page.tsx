import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { pageUser } from "@/server/auth/current";
import { getModel } from "@/server/models/models.service";
import { NotFoundError } from "@/server/errors";
import { ModelForm } from "../ModelForm";
import { BomPanel } from "@/components/bom/BomPanel";

export default async function ModelPage(props: PageProps<"/models/[id]">) {
  const user = await pageUser("ADMIN");
  const { id } = await props.params;
  const t = await getTranslations("models");
  const m = await getModel(user, id).catch((e) => { if (e instanceof NotFoundError) notFound(); throw e; });
  return (
    <div className="space-y-6">
      <h1 className="text-xl font-semibold">{t("edit")}: {m.code}</h1>
      <BomPanel user={user} owner={{ modelId: m.id }} />
      <details className="card"><summary className="cursor-pointer font-medium">{t("edit")}</summary><div className="mt-4"><ModelForm model={m} /></div></details>
    </div>
  );
}
