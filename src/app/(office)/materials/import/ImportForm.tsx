"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";

type Report = { create: number; update: number; errors: { row: number; message: string }[]; saved: boolean };

export function ImportForm() {
  const t = useTranslations("import");
  const router = useRouter();
  const [kind, setKind] = useState<"materials" | "suppliers">("materials");
  const [file, setFile] = useState<File | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function send(confirm: boolean) {
    if (!file) return;
    setBusy(true); setError(null);
    const body = new FormData();
    body.set("kind", kind); body.set("file", file);
    if (confirm) body.set("confirm", "1");
    try {
      const res = await fetch("/api/import", { method: "POST", body });
      const j = await res.json();
      if (!res.ok) { setError(t.has(`errors.${j.error}`) ? t(`errors.${j.error}`) : (j.message ?? j.error)); return; }
      setReport(j);
      if (j.saved) router.refresh();
    } finally { setBusy(false); }
  }

  return (
    <div className="space-y-4">
      <div className="card max-w-2xl space-y-3">
        <fieldset className="flex gap-4">
          <legend className="mb-1 text-sm font-medium">{t("kind")}</legend>
          {(["materials", "suppliers"] as const).map((k) => (
            <label key={k} className="flex items-center gap-1"><input type="radio" name="kind" checked={kind === k} onChange={() => { setKind(k); setReport(null); }} />{t(k)}</label>
          ))}
        </fieldset>
        <p className="text-sm text-slate-600">{t("help")}</p>
        <a href={`/api/import/template/${kind}`} className="btn">⬇ {t("template")}</a>
        <label className="block"><span className="text-sm">{t("file")}</span>
          <input type="file" accept=".xlsx,.csv" className="input" data-testid="import-file" onChange={(e) => { setFile(e.target.files?.[0] ?? null); setReport(null); }} /></label>
        <button type="button" className="btn-primary" disabled={!file || busy} onClick={() => send(false)}>{busy ? t("checking") : t("check")}</button>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      </div>

      {report && (
        <div className="card max-w-2xl space-y-3" data-testid="import-report">
          {report.saved ? <p role="status" className="font-medium text-green-700">{t("done", { create: report.create, update: report.update })}</p> : (
            <>
              <p className="text-sm">{t("willCreate")}: <strong>{report.create}</strong> · {t("willUpdate")}: <strong>{report.update}</strong></p>
              {report.errors.length === 0 ? (
                <>
                  <p className="text-green-700">{t("ok")}</p>
                  <button type="button" className="btn-primary" disabled={busy} onClick={() => send(true)}>{t("apply", { count: report.create + report.update })}</button>
                </>
              ) : (
                <table className="table">
                  <thead><tr><th>{t("row")}</th><th>{t("problem")}</th></tr></thead>
                  <tbody>{report.errors.map((e) => <tr key={`${e.row}-${e.message}`}><td>{e.row}</td><td className="text-red-700">{e.message}</td></tr>)}</tbody>
                </table>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
