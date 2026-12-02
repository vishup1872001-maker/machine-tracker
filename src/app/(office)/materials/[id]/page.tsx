import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { pageUser } from "@/server/auth/current";
import { getMaterial } from "@/server/materials/materials.service";
import { NotFoundError } from "@/server/errors";
import { formatQty } from "@/lib/format";
import { MaterialForm } from "../MaterialForm";
import { materialFormData } from "../formData";

export default async function MaterialPage(props: PageProps<"/materials/[id]">) {
  const user = await pageUser("ADMIN");
  const { id } = await props.params;
  const t = await getTranslations("materials");
  const m = await getMaterial(user, id).catch((e) => { if (e instanceof NotFoundError) notFound(); throw e; });
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold"><span className="font-mono">{m.partNo}</span> — {m.name}</h1>
        <span className="badge">{t("onHand")}: {formatQty(m.onHand)} {m.stockUnit}</span>
        {m.low && <span className="badge-red">⚠ {t("low")}</span>}
      </div>
      {/* Stock actions and history are added in Task 5. */}
      <details className="card"><summary className="cursor-pointer font-medium">{t("edit")}</summary><div className="mt-4"><MaterialForm material={m} {...await materialFormData(user)} /></div></details>
    </div>
  );
}
