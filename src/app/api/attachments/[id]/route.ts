import { createReadStream } from "node:fs";
import { Readable } from "node:stream";
import { currentUser } from "@/server/auth/current";
import { readAttachment } from "@/server/attachments/attachments.service";
import { handle } from "@/server/http";

export async function GET(_req: Request, ctx: RouteContext<"/api/attachments/[id]">): Promise<Response> {
  return handle(async () => {
    const { id } = await ctx.params;
    const { meta, fullPath } = await readAttachment(await currentUser(), id);
    const body = Readable.toWeb(createReadStream(fullPath)) as ReadableStream;
    return new Response(body, {
      headers: {
        "Content-Type": meta.mimeType,
        "Content-Length": String(meta.sizeBytes),
        "Content-Disposition": `inline; filename="${meta.originalName.replace(/"/g, "")}"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, max-age=3600",
      },
    });
  });
}
