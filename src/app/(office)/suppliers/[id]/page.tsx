import { notFound } from "next/navigation";
import { pageUser } from "@/server/auth/current";
import { getSupplier } from "@/server/suppliers/suppliers.service";
import { NotFoundError } from "@/server/errors";
import { SupplierForm, ArchiveSupplierButton } from "../SupplierForm";

export default async function SupplierPage(props: PageProps<"/suppliers/[id]">) {
  const user = await pageUser("ADMIN");
  const { id } = await props.params;
  const s = await getSupplier(user, id).catch((e) => { if (e instanceof NotFoundError) notFound(); throw e; });
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3"><h1 className="text-xl font-semibold">{s.name}</h1><div className="ml-auto"><ArchiveSupplierButton id={s.id} archived={s.archived} /></div></div>
      <SupplierForm supplier={s} />
    </div>
  );
}
