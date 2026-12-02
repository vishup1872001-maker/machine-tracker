import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { pageUser } from "@/server/auth/current";
import { getBuild } from "@/server/builds/builds.service";
import { listOpenMachines } from "@/server/machines/floor.service";
import { listPeople } from "@/server/people/people.service";
import { NotFoundError } from "@/server/errors";
import { formatQty, formatTimestamp } from "@/lib/format";
import { FinishBuildForm, ReturnLeftoverForm, CancelBuildForm } from "@/components/builds/BuildForms";

export default async function BuildPage(props: PageProps<"/floor/builds/[id]">) {
  const user = await pageUser("ADMIN", "STORE", "SHOP_FLOOR");
  const { id } = await props.params;
  const t = await getTranslations("builds");
  const b = await getBuild(user, id).catch((e) => { if (e instanceof NotFoundError) notFound(); throw e; });
  const canAct = user.role === "ADMIN" || user.role === "STORE";
  const [machines, people] = canAct ? await Promise.all([listOpenMachines(user), listPeople(user, { activeOnly: true })]) : [[], []];
  const peopleOpts = people.map((p) => ({ id: p.id, label: p.team ? `${p.name} (${p.team})` : p.name }));
  return (
    <div className="space-y-4">
      <Link href="/floor/builds" className="text-blue-700">← {t("open")}</Link>
      <div className="card space-y-1">
        <h1 className="text-2xl font-bold">{b.jobNo} · {b.partNo}</h1>
        <div className="text-slate-700">{b.name} · v{b.versionNo}</div>
        <div className="text-sm text-slate-600">{b.personName} · {formatTimestamp(b.startedAt, process.env.FACTORY_TZ ?? "UTC")} · <span className="badge">{t(`statuses.${b.status}`)}</span></div>
        <div className="pt-1 text-lg font-semibold" data-testid="build-progress">{t("progress", { done: b.finishedQty, qty: b.qty })}</div>
      </div>
      <section className="card">
        <h2 className="mb-1 font-semibold">{t("components")}</h2>
        <table className="table"><thead><tr><th>{t("part")}</th><th className="text-right">{t("planned")}</th><th className="text-right">{t("issued")}</th></tr></thead>
          <tbody>{b.components.map((c) => <tr key={c.materialId}><td><span className="font-mono">{c.partNo}</span> {c.name}</td><td className="text-right">{formatQty(c.planned)} {c.unit}</td><td className="text-right">{formatQty(c.issued)} {c.unit}</td></tr>)}</tbody></table>
      </section>
      {canAct && b.status === "OPEN" && <FinishBuildForm key={b.id} buildJobId={b.id} remaining={b.qty - b.finishedQty} machines={machines} people={peopleOpts} />}
      {canAct && <ReturnLeftoverForm buildJobId={b.id} components={b.components.map((c) => ({ id: c.materialId, label: `${c.partNo} — ${c.name} (${c.unit})` }))} people={peopleOpts} />}
      {user.role === "ADMIN" && b.status === "OPEN" && <CancelBuildForm buildJobId={b.id} />}
    </div>
  );
}
