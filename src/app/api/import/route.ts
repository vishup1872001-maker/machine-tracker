import { currentUser } from "@/server/auth/current";
import { requireRole } from "@/server/auth/guard";
import { parseImport, checkImport, applyImport, MAX_BYTES, type ImportKind } from "@/server/stock/import.service";
import { handle } from "@/server/http";
import { ValidationError } from "@/server/errors";

/** POST kind + file (+ confirm=1 to save). Returns the check report. */
export async function POST(req: Request): Promise<Response> {
  return handle(async () => {
    const user = requireRole(await currentUser(), "ADMIN");
    if (Number(req.headers.get("content-length") ?? 0) > MAX_BYTES + 256 * 1024) throw new ValidationError("import_too_large");
    const form = await req.formData();
    const kind = String(form.get("kind")) as ImportKind;
    const file = form.get("file");
    if ((kind !== "materials" && kind !== "suppliers") || !(file instanceof File)) throw new ValidationError("validation");
    const rows = await parseImport(kind, { name: file.name, bytes: Buffer.from(await file.arrayBuffer()) });
    const report = form.get("confirm") === "1" ? await applyImport(user, kind, rows) : await checkImport(user, kind, rows);
    return Response.json({ ...report, saved: form.get("confirm") === "1" });
  });
}
