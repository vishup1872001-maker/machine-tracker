import { redirect } from "next/navigation";
import { currentUser } from "@/server/auth/current";
import { findMaterialByPartNo } from "@/server/materials/materials.service";

/** Target of a bin's QR sticker: opens that material for whoever scanned it. */
export async function GET(_req: Request, ctx: RouteContext<"/b/[partNo]">) {
  const { partNo } = await ctx.params;
  const user = await currentUser();
  if (!user) redirect("/login");
  let code = partNo;
  try { code = decodeURIComponent(partNo); } catch { /* keep as is */ }
  const m = await findMaterialByPartNo(code);
  if (!m) redirect(`/floor/scan?notfoundbin=${encodeURIComponent(code)}`);
  redirect(user.role === "ADMIN" ? `/materials/${m.id}` : `/floor/stock/${m.id}`);
}
