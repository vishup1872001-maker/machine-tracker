"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { loginAction, type LoginState } from "./actions";

export function LoginForm() {
  const t = useTranslations("login");
  const [state, action, pending] = useActionState<LoginState, FormData>(loginAction, {});
  return (
    <form action={action} className="space-y-4">
      <label className="block">
        <span className="text-sm font-medium">{t("username")}</span>
        <input name="username" defaultValue={state.username} key={state.username ?? ""} autoComplete="username" autoCapitalize="none" required className="input" />
      </label>
      <label className="block">
        <span className="text-sm font-medium">{t("secret")}</span>
        <input name="secret" type="password" autoComplete="current-password" required className="input" />
      </label>
      {state.error && <p role="alert" className="text-sm text-red-700">{t(state.error)}</p>}
      <button type="submit" disabled={pending} className="btn-primary w-full">{t("submit")}</button>
    </form>
  );
}
