import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { formatTimestamp } from "@/lib/format";

type B = { id: string; jobNo: string; partNo: string; name: string; qty: number; finishedQty: number; status: string; personName: string; startedAt: string };

export async function BuildList({ builds, base }: { builds: B[]; base: string }) {
  const t = await getTranslations("builds");
  if (builds.length === 0) return <p className="text-slate-500">{t("none")}</p>;
  return (
    <ul className="space-y-2">
      {builds.map((b) => (
        <li key={b.id}><Link href={`${base}/${b.id}`} className="card flex min-h-14 flex-wrap items-center gap-3">
          <span className="font-mono font-semibold">{b.jobNo}</span><span>{b.partNo} · {b.name}</span>
          <span className="text-sm text-slate-600">{t("progress", { done: b.finishedQty, qty: b.qty })} · {b.personName}</span>
          <span className="ml-auto text-xs text-slate-500">{formatTimestamp(b.startedAt, process.env.FACTORY_TZ ?? "UTC")} · {t(`statuses.${b.status}`)}</span>
        </Link></li>
      ))}
    </ul>
  );
}
