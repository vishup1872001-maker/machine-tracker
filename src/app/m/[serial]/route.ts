import { redirect } from "next/navigation";
import { currentUser } from "@/server/auth/current";
import { findMachineBySerial } from "@/server/machines/floor.service";

/** Target of the QR sticker: opens the right screen for whoever scanned it. */
export async function GET(_req: Request, ctx: RouteContext<"/m/[serial]">) {
  const { serial } = await ctx.params;
  const user = await currentUser();
  if (!user) redirect("/login");
  const m = await findMachineBySerial(decodeURIComponent(serial));
  if (!m) redirect(`/floor/scan?notfound=${encodeURIComponent(serial)}`);
  redirect(user.role === "ADMIN" ? `/orders/${m.orderId}` : `/floor/machines/${m.id}`);
}
