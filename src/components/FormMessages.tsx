"use client";

import { useTranslations } from "next-intl";
import type { ActionResult } from "@/server/action-result";

/** Shows a translated error for a failed action; looks up `<ns>.errors.<code>`, then `errors.<code>`. */
export function FormError({ r, ns }: { r: ActionResult<unknown>; ns?: string }) {
  const t = useTranslations();
  if (r.ok || r.code === "init") return null;
  const keys = [ns && `${ns}.errors.${r.code}`, `errors.${r.code}`].filter(Boolean) as string[];
  const key = keys.find((k) => t.has(k));
  const fieldList = r.fields ? Object.keys(r.fields).join(", ") : "";
  return (
    <p role="alert" className="text-sm text-red-700">
      {key ? t(key) : r.message && r.code !== "error" ? r.message : t("common.error")}
      {fieldList && ` (${fieldList})`}
    </p>
  );
}

export const INIT: ActionResult<never> = { ok: false, code: "init" };
