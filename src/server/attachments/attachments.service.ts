import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { AttachmentOwner, Role } from "@/generated/prisma/client";
import { prisma } from "@/server/db";
import { audit } from "@/server/audit/audit";
import { AuthError, requireRole } from "@/server/auth/guard";
import type { SessionUser } from "@/server/auth/session";
import { NotFoundError, ValidationError } from "@/server/errors";

export const MAX_BYTES = 10 * 1024 * 1024;

/** Allowed types, identified by their first bytes (the browser-supplied type is not trusted). */
const TYPES: { mime: string; ext: string; match: (b: Buffer) => boolean }[] = [
  { mime: "image/jpeg", ext: "jpg", match: (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { mime: "image/png", ext: "png", match: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { mime: "image/webp", ext: "webp", match: (b) => b.subarray(0, 4).toString("ascii") === "RIFF" && b.subarray(8, 12).toString("ascii") === "WEBP" },
  { mime: "application/pdf", ext: "pdf", match: (b) => b.subarray(0, 5).toString("ascii") === "%PDF-" },
];

/** Which owners each role may attach to and read. */
const OWNERS: Record<Role, AttachmentOwner[]> = {
  ADMIN: ["ORDER", "MACHINE", "PO", "BOM_VERSION"],
  OFFICE: ["ORDER", "MACHINE", "PO", "BOM_VERSION"],
  STORE: ["MACHINE", "PO"],
  SHOP_FLOOR: ["MACHINE"],
};

const root = () => path.resolve(/*turbopackIgnore: true*/ process.env.ATTACHMENTS_DIR ?? "./data/attachments");

function assertOwnerAllowed(user: SessionUser, ownerType: AttachmentOwner) {
  if (!OWNERS[user.role].includes(ownerType)) throw new AuthError(403);
}

async function assertOwnerExists(ownerType: AttachmentOwner, ownerId: string) {
  const exists =
    ownerType === "ORDER" ? await prisma.order.count({ where: { id: ownerId } })
    : ownerType === "MACHINE" ? await prisma.machine.count({ where: { id: ownerId } })
    : 1; // PO / BOM_VERSION tables arrive in later phases
  if (!exists) throw new NotFoundError();
}

/** Keeps only the last path segment and harmless characters, for display/download names. */
export function cleanName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "file";
  return base.replace(/[^\w.\- ()]/g, "_").slice(0, 120) || "file";
}

export async function saveAttachment(
  actor: SessionUser | null,
  input: { ownerType: AttachmentOwner; ownerId: string; file: { name: string; type: string; bytes: Buffer } },
) {
  const user = requireRole(actor, "ADMIN", "STORE", "SHOP_FLOOR");
  assertOwnerAllowed(user, input.ownerType);
  const { bytes } = input.file;
  if (bytes.length > MAX_BYTES) throw new ValidationError("file_too_large", "File is larger than 10 MB");
  const kind = TYPES.find((t) => t.match(bytes));
  if (!kind) throw new ValidationError("file_type", "Only photos (JPEG, PNG, WebP) and PDF files can be attached");
  await assertOwnerExists(input.ownerType, input.ownerId);

  const now = new Date();
  const rel = path.posix.join(String(now.getUTCFullYear()), String(now.getUTCMonth() + 1).padStart(2, "0"), `${randomUUID()}.${kind.ext}`);
  const full = path.join(/*turbopackIgnore: true*/ root(), rel);
  await mkdir(path.dirname(full), { recursive: true });
  await writeFile(full, bytes, { flag: "wx" });

  return prisma.$transaction(async (tx) => {
    const a = await tx.attachment.create({
      data: { ownerType: input.ownerType, ownerId: input.ownerId, filePath: rel, originalName: cleanName(input.file.name), mimeType: kind.mime, sizeBytes: bytes.length, uploadedBy: user.id },
    });
    await audit(tx, { userId: user.id, action: "create", entity: "attachment", entityId: a.id, after: { ownerType: a.ownerType, ownerId: a.ownerId, name: a.originalName } });
    return a;
  });
}

export async function listAttachments(actor: SessionUser | null, ownerType: AttachmentOwner, ownerId: string) {
  const user = requireRole(actor, "ADMIN", "STORE", "SHOP_FLOOR");
  assertOwnerAllowed(user, ownerType);
  return prisma.attachment.findMany({
    where: { ownerType, ownerId },
    orderBy: { at: "desc" },
    include: { uploader: { select: { name: true } } },
  });
}

/** Returns metadata plus the absolute path on disk (the route streams it). */
export async function readAttachment(actor: SessionUser | null, id: string) {
  const user = requireRole(actor, "ADMIN", "STORE", "SHOP_FLOOR");
  const meta = await prisma.attachment.findUnique({ where: { id } });
  if (!meta) throw new NotFoundError();
  assertOwnerAllowed(user, meta.ownerType);
  const fullPath = path.join(/*turbopackIgnore: true*/ root(), meta.filePath);
  if (!fullPath.startsWith(root() + path.sep)) throw new NotFoundError();
  return { meta, fullPath };
}
