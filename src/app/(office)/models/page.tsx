import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { pageUser } from "@/server/auth/current";
import { listModels } from "@/server/models/models.service";
import { ModelForm } from "./ModelForm";

export default async function ModelsPage() {
  const user = await pageUser("ADMIN");
  const t = await getTranslations();
  const models = await listModels(user, {});
  return (
    <div className="space-y-6">
      <h1 className="text-xl font-semibold">{t("models.title")}</h1>
      <ModelForm />
      {models.length === 0 ? <p className="text-slate-500">{t("models.none")}</p> : (
        <table className="table card">
          <thead><tr><th>{t("models.code")}</th><th>{t("models.name")}</th><th>{t("models.standardBuildDays")}</th><th>{t("models.machines")}</th><th></th></tr></thead>
          <tbody>
            {models.map((m) => (
              <tr key={m.id} className={m.active ? "" : "opacity-50"}>
                <td><Link href={`/models/${m.id}`} className="font-mono text-blue-700 hover:underline">{m.code}</Link></td>
                <td>{m.name}</td><td>{m.standardBuildDays}</td><td>{m._count.machines}</td>
                <td>{!m.active && <span className="badge">{t("common.inactive")}</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
