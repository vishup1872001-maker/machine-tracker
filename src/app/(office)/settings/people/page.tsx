import { getTranslations } from "next-intl/server";
import { pageUser } from "@/server/auth/current";
import { listPeople } from "@/server/people/people.service";
import { SettingsNav } from "../SettingsNav";
import { AddPersonForm, PersonRow } from "./PeopleForms";

export default async function PeoplePage() {
  const user = await pageUser("ADMIN");
  const t = await getTranslations("people");
  const people = await listPeople(user, {});
  return (
    <div>
      <SettingsNav />
      <h1 className="mb-1 text-xl font-semibold">{t("title")}</h1>
      <p className="mb-4 max-w-2xl text-sm text-slate-600">{t("help")}</p>
      <AddPersonForm />
      <div className="card mt-4">{people.map((p) => <PersonRow key={p.id} p={p} />)}</div>
    </div>
  );
}
