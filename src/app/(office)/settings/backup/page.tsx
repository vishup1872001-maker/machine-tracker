import { getTranslations } from "next-intl/server";
import { pageUser } from "@/server/auth/current";
import { getBackupStatus } from "@/server/backup/status";
import { formatDate } from "@/lib/format";
import { SettingsNav } from "../SettingsNav";

const mb = (n?: number) => (n === undefined ? "" : `${(n / 1024 / 1024).toFixed(1)} MB`);
const when = (iso?: string) => (iso ? `${formatDate(iso)} ${new Date(iso).toLocaleTimeString("en-GB", { timeZone: process.env.FACTORY_TZ, hour: "2-digit", minute: "2-digit" })}` : "—");

export default async function BackupPage() {
  await pageUser("ADMIN");
  const t = await getTranslations("backup");
  const s = await getBackupStatus();
  return (
    <div>
      <SettingsNav />
      <h1 className="mb-1 text-xl font-semibold">{t("title")}</h1>
      <p className="mb-4 text-sm text-slate-600">{t("help")}</p>
      {!s.configured ? <p className="rounded bg-amber-50 p-3 text-amber-800">{t("notConfigured")}</p>
        : !s.last ? <p className="rounded bg-red-50 p-3 text-red-800">{t("never")}</p>
        : (
          <dl className="card grid max-w-xl grid-cols-2 gap-2 text-sm">
            <dt className="text-slate-500">{t("lastRun")}</dt><dd>{when(s.last.at)}</dd>
            <dt className="text-slate-500">{t("result")}</dt><dd>{s.last.ok ? <span className="badge">✓ {t("ok")}</span> : <span className="badge-red">✗ {t("failed")}: {s.last.error}</span>}</dd>
            <dt className="text-slate-500">{t("lastSuccess")}</dt><dd className={s.stale ? "font-semibold text-red-700" : ""}>{when(s.last.lastSuccessAt)}</dd>
            <dt className="text-slate-500">{t("dbSize")}</dt><dd>{mb(s.last.dbBytes)}</dd>
            <dt className="text-slate-500">{t("filesSize")}</dt><dd>{mb(s.last.filesBytes)}</dd>
            <dt className="text-slate-500">{t("offsite")}</dt><dd>{s.last.offsiteOk === false ? <span className="badge-red">✗ {t("failed")}</span> : (s.last as { offsiteConfigured?: boolean }).offsiteConfigured ? `✓ ${t("ok")}` : t("offsiteOff")}</dd>
          </dl>
        )}
    </div>
  );
}
