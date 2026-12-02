"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import type { ActionResult } from "@/server/action-result";
import { createUserAction, resetSecretAction } from "./actions";

function ErrorText({ r }: { r: ActionResult }) {
  const t = useTranslations();
  if (r.ok || r.code === "init") return null;
  const key = `users.errors.${r.code}`;
  return <p role="alert" className="text-sm text-red-700">{t.has(key) ? t(key) : t.has(`errors.${r.code}`) ? t(`errors.${r.code}`) : t("common.error")}</p>;
}

const INIT: ActionResult = { ok: false, code: "init" };

export function CreateUserForm() {
  const t = useTranslations();
  const [state, action, pending] = useActionState(createUserAction, INIT);
  return (
    <form action={action} className="card grid gap-3 sm:grid-cols-5 sm:items-end" key={state.ok ? Date.now() : "form"}>
      <label><span className="text-sm">{t("users.name")}</span><input name="name" required className="input" /></label>
      <label><span className="text-sm">{t("users.username")}</span><input name="username" required autoCapitalize="none" className="input" /></label>
      <label><span className="text-sm">{t("users.role")}</span>
        <select name="role" className="input" defaultValue="SHOP_FLOOR">
          {(["SHOP_FLOOR", "STORE", "ADMIN"] as const).map((r) => <option key={r} value={r}>{t(`roles.${r}`)}</option>)}
        </select>
      </label>
      <label><span className="text-sm">{t("users.secret")}</span><input name="secret" type="password" required className="input" /></label>
      <button className="btn-primary" disabled={pending}>{t("users.add")}</button>
      <div className="sm:col-span-5"><ErrorText r={state} /></div>
    </form>
  );
}

export function ResetSecretForm({ id }: { id: string }) {
  const t = useTranslations();
  const [state, action, pending] = useActionState(resetSecretAction, INIT);
  return (
    <form action={action} className="flex items-center gap-2">
      <input type="hidden" name="id" value={id} />
      <input name="secret" type="password" required placeholder={t("users.resetSecret")} className="input mt-0 w-44" />
      <button className="btn" disabled={pending}>{t("common.save")}</button>
      {state.ok && <span className="text-sm text-green-700">✓</span>}
      <ErrorText r={state} />
    </form>
  );
}
