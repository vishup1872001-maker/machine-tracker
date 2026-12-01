import { getTranslations } from "next-intl/server";
import { pageUser } from "@/server/auth/current";
import { listUsers } from "@/server/auth/users";
import { SettingsNav } from "../SettingsNav";
import { CreateUserForm, ResetSecretForm } from "./UserForms";
import { toggleUserAction } from "./actions";

export default async function UsersPage() {
  const user = await pageUser("ADMIN");
  const t = await getTranslations();
  const users = await listUsers(user);
  const now = Date.now();
  return (
    <div>
      <SettingsNav />
      <h1 className="mb-4 text-xl font-semibold">{t("users.title")}</h1>
      <CreateUserForm />
      <table className="table mt-6 card">
        <thead><tr><th>{t("users.name")}</th><th>{t("users.username")}</th><th>{t("users.role")}</th><th></th><th>{t("common.actions")}</th></tr></thead>
        <tbody>
          {users.map((u) => (
            <tr key={u.id} className={u.active ? "" : "opacity-50"}>
              <td>{u.name}</td>
              <td>{u.username}</td>
              <td>{t(`roles.${u.role}`)}</td>
              <td>
                {!u.active && <span className="badge">{t("common.inactive")}</span>}
                {u.lockedUntil && u.lockedUntil.getTime() > now && <span className="badge-red">{t("users.locked")}</span>}
              </td>
              <td className="flex flex-wrap gap-2">
                <ResetSecretForm id={u.id} />
                {u.id !== user.id && (
                  <form action={toggleUserAction}>
                    <input type="hidden" name="id" value={u.id} />
                    <input type="hidden" name="active" value={String(!u.active)} />
                    <button className="btn">{u.active ? t("users.deactivate") : t("users.activate")}</button>
                  </form>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
