import type { AttachmentOwner } from "@/generated/prisma/client";
import { currentUser } from "@/server/auth/current";
import { saveAttachment, MAX_BYTES } from "@/server/attachments/attachments.service";
import { handle } from "@/server/http";
import { ValidationError } from "@/server/errors";

const OWNER_TYPES: AttachmentOwner[] = ["ORDER", "MACHINE", "PO", "BOM_VERSION"];

export async function POST(req: Request): Promise<Response> {
  return handle(async () => {
    const len = Number(req.headers.get("content-length") ?? 0);
    if (len > MAX_BYTES + 512 * 1024) return Response.json({ error: "file_too_large" }, { status: 413 });
    const user = await currentUser();
    let form: FormData;
    try { form = await req.formData(); } catch { throw new ValidationError("file_too_large", "Upload could not be read (too large or interrupted)"); }
    const file = form.get("file");
    const ownerType = String(form.get("ownerType")) as AttachmentOwner;
    if (!(file instanceof File) || !OWNER_TYPES.includes(ownerType)) throw new ValidationError("validation");
    const a = await saveAttachment(user, {
      ownerType,
      ownerId: String(form.get("ownerId") ?? ""),
      file: { name: file.name, type: file.type, bytes: Buffer.from(await file.arrayBuffer()) },
    });
    return Response.json({ id: a.id, name: a.originalName }, { status: 201 });
  });
}
