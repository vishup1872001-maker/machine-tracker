import { describe, it, expect, beforeEach, beforeAll } from "vitest";
import { mkdtempSync, existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { saveAttachment, listAttachments, readAttachment, MAX_BYTES } from "@/server/attachments/attachments.service";
import { resetDb } from "../helpers/db";
import { makeUser, makeOrderWithMachines } from "../helpers/factories";

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(1000, 1)]);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(100, 1)]);
const PDF = Buffer.concat([Buffer.from("%PDF-1.7\n"), Buffer.alloc(100, 1)]);
const EXE = Buffer.concat([Buffer.from("MZ"), Buffer.alloc(100, 1)]);

let dir: string;
beforeAll(() => {
  dir = mkdtempSync(path.join(tmpdir(), "mt-att-"));
  process.env.ATTACHMENTS_DIR = dir;
});

describe("attachments", () => {
  beforeEach(resetDb);

  it("saves jpeg and lists it; file stored under yyyy/mm with a random name", async () => {
    const { machineIds: [id] } = await makeOrderWithMachines();
    const floor = await makeUser("SHOP_FLOOR");
    const a = await saveAttachment(floor, { ownerType: "MACHINE", ownerId: id, file: { name: "weld.jpg", type: "image/jpeg", bytes: JPEG } });
    expect(a.filePath).toMatch(/^\d{4}\/\d{2}\/[0-9a-f-]{36}\.jpg$/);
    expect(existsSync(path.join(dir, a.filePath))).toBe(true);
    const list = await listAttachments(floor, "MACHINE", id);
    expect(list.map((x) => x.originalName)).toEqual(["weld.jpg"]);
    const r = await readAttachment(floor, a.id);
    expect(r.meta.mimeType).toBe("image/jpeg");
    expect(readFileSync(r.fullPath).equals(JPEG)).toBe(true);
  });

  it("accepts png and pdf", async () => {
    const { admin, order } = await makeOrderWithMachines();
    await expect(saveAttachment(admin, { ownerType: "ORDER", ownerId: order.id, file: { name: "a.png", type: "image/png", bytes: PNG } })).resolves.toBeTruthy();
    await expect(saveAttachment(admin, { ownerType: "ORDER", ownerId: order.id, file: { name: "a.pdf", type: "application/pdf", bytes: PDF } })).resolves.toBeTruthy();
  });

  it("rejects 11 MB file with file_too_large", async () => {
    const { admin, order } = await makeOrderWithMachines();
    const big = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(11 * 1024 * 1024)]);
    expect(MAX_BYTES).toBe(10 * 1024 * 1024);
    await expect(saveAttachment(admin, { ownerType: "ORDER", ownerId: order.id, file: { name: "big.jpg", type: "image/jpeg", bytes: big } })).rejects.toMatchObject({ code: "file_too_large" });
  });

  it("rejects .exe disguised as image/jpeg (magic-byte check) and unknown types", async () => {
    const { admin, order } = await makeOrderWithMachines();
    await expect(saveAttachment(admin, { ownerType: "ORDER", ownerId: order.id, file: { name: "x.jpg", type: "image/jpeg", bytes: EXE } })).rejects.toMatchObject({ code: "file_type" });
    await expect(saveAttachment(admin, { ownerType: "ORDER", ownerId: order.id, file: { name: "x.zip", type: "application/zip", bytes: EXE } })).rejects.toMatchObject({ code: "file_type" });
    await expect(saveAttachment(admin, { ownerType: "ORDER", ownerId: order.id, file: { name: "e.jpg", type: "image/jpeg", bytes: Buffer.alloc(0) } })).rejects.toMatchObject({ code: "file_type" });
  });

  it("shop floor cannot attach to ORDER (403) nor read order attachments", async () => {
    const { admin, order } = await makeOrderWithMachines();
    const floor = await makeUser("SHOP_FLOOR");
    await expect(saveAttachment(floor, { ownerType: "ORDER", ownerId: order.id, file: { name: "a.jpg", type: "image/jpeg", bytes: JPEG } })).rejects.toMatchObject({ status: 403 });
    const a = await saveAttachment(admin, { ownerType: "ORDER", ownerId: order.id, file: { name: "invoice.pdf", type: "application/pdf", bytes: PDF } });
    await expect(readAttachment(floor, a.id)).rejects.toMatchObject({ status: 403 });
    await expect(listAttachments(floor, "ORDER", order.id)).rejects.toMatchObject({ status: 403 });
  });

  it('path traversal in name "../../x.jpg" has no effect on stored path; owner must exist', async () => {
    const { admin, machineIds: [id] } = await makeOrderWithMachines();
    const a = await saveAttachment(admin, { ownerType: "MACHINE", ownerId: id, file: { name: "../../x.jpg", type: "image/jpeg", bytes: JPEG } });
    expect(a.filePath).not.toContain("..");
    expect(a.originalName).toBe("x.jpg");
    await expect(saveAttachment(admin, { ownerType: "MACHINE", ownerId: "nope", file: { name: "a.jpg", type: "image/jpeg", bytes: JPEG } })).rejects.toMatchObject({ status: 404 });
  });
});
