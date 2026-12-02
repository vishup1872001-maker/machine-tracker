import { currentUser } from "@/server/auth/current";
import { requireRole } from "@/server/auth/guard";
import { templateXlsx, type ImportKind } from "@/server/stock/import.service";
import { handle } from "@/server/http";
import { NotFoundError } from "@/server/errors";

export async function GET(_req: Request, ctx: RouteContext<"/api/import/template/[kind]">): Promise<Response> {
  return handle(async () => {
    requireRole(await currentUser(), "ADMIN");
    const { kind } = await ctx.params;
    if (kind !== "materials" && kind !== "suppliers") throw new NotFoundError();
    const body = new Uint8Array(await templateXlsx(kind as ImportKind));
    return new Response(body, {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${kind}-template.xlsx"`,
      },
    });
  });
}
