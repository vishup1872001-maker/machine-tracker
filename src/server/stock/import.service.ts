import { Readable } from "node:stream";
import ExcelJS from "exceljs";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/server/db";
import { audit } from "@/server/audit/audit";
import { requireRole } from "@/server/auth/guard";
import type { SessionUser } from "@/server/auth/session";
import { ValidationError } from "@/server/errors";
import { MaterialInput } from "@/server/materials/materials.service";
import { SupplierInput } from "@/server/suppliers/suppliers.service";
import { UNITS, isUnit } from "./units";

/** Spreadsheet import of the parts list and suppliers (design §14.5). */
export type ImportKind = "materials" | "suppliers";
export const MATERIAL_COLUMNS = ["part_no", "name", "category", "stock_unit", "purchase_unit", "purchase_factor", "bin_location", "min_stock", "preferred_supplier", "lead_time_days", "opening_stock", "notes"] as const;
export const SUPPLIER_COLUMNS = ["name", "contact_person", "phone", "email", "address", "lead_time_days", "notes"] as const;
export const MAX_ROWS = 5000;
export const MAX_BYTES = 5 * 1024 * 1024;

export type ParsedRow = { row: number; values: Record<string, string> };
export type ImportReport = { create: number; update: number; errors: { row: number; message: string }[] };

const Dec = Prisma.Decimal;
const columns = (k: ImportKind) => (k === "materials" ? MATERIAL_COLUMNS : SUPPLIER_COLUMNS);

export async function templateXlsx(kind: ImportKind): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(kind === "materials" ? "Materials" : "Suppliers");
  ws.addRow([...columns(kind)]);
  ws.addRow(kind === "materials"
    ? ["CAB-4C", "Control cable 4-core", "Electrical", "m", "roll", 100, "R2-B3", 50, "Gupta Cables", 7, 300, "1 roll = 100 m"]
    : ["Gupta Cables", "Mohan Gupta", "98100 11111", "sales@example.com", "Industrial Area", 7, ""]);
  ws.getRow(1).font = { bold: true };
  ws.columns.forEach((c) => { c.width = 18; });
  return Buffer.from(await wb.xlsx.writeBuffer());
}

const normHeader = (h: unknown) => String(h ?? "").trim().toLowerCase().replace(/[\s-]+/g, "_");

function cellText(v: ExcelJS.CellValue): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "object") {
    if ("richText" in v) return v.richText.map((r) => r.text).join("").trim();
    if ("result" in v) return cellText(v.result as ExcelJS.CellValue);
    if ("text" in v) return String(v.text).trim();
    if (v instanceof Date) return v.toISOString().slice(0, 10);
  }
  return String(v).trim();
}

export async function parseImport(kind: ImportKind, file: { name: string; bytes: Buffer }): Promise<ParsedRow[]> {
  const ext = file.name.toLowerCase().split(".").pop();
  if (ext !== "xlsx" && ext !== "csv") throw new ValidationError("import_file_type", "Upload an .xlsx or .csv file");
  if (file.bytes.length > MAX_BYTES) throw new ValidationError("import_too_large", "File is larger than 5 MB");
  const wb = new ExcelJS.Workbook();
  let ws: ExcelJS.Worksheet | undefined;
  try {
    if (ext === "xlsx") { await wb.xlsx.load(file.bytes as unknown as ArrayBuffer); ws = wb.worksheets[0]; }
    else ws = await wb.csv.read(Readable.from(file.bytes.toString("utf8")));
  } catch {
    throw new ValidationError("import_unreadable", "The file could not be read");
  }
  if (!ws) throw new ValidationError("import_unreadable", "The file has no sheet");
  const header = (ws.getRow(1).values as unknown[]).map(normHeader);
  const wanted = new Set<string>(columns(kind));
  const rows: ParsedRow[] = [];
  ws.eachRow({ includeEmpty: false }, (r, n) => {
    if (n === 1) return;
    const values: Record<string, string> = {};
    header.forEach((h, i) => { if (wanted.has(h)) values[h] = cellText(r.getCell(i).value); });
    if (Object.values(values).every((v) => v === "")) return;
    rows.push({ row: n, values });
  });
  if (rows.length > MAX_ROWS) throw new ValidationError("import_too_many_rows", `At most ${MAX_ROWS} rows per file`);
  return rows;
}

const firstIssue = (e: { issues: { path: PropertyKey[]; message: string }[] }) => {
  const i = e.issues[0];
  return `${String(i.path[0] ?? "")}: ${i.message}`.replace(/^: /, "");
};

type MaterialPlan = { row: number; data: ReturnType<typeof MaterialInput.parse>; existingId: string | null; opening: Prisma.Decimal | null };
type SupplierPlan = { row: number; data: ReturnType<typeof SupplierInput.parse>; existingId: string | null };

async function planMaterials(rows: ParsedRow[]): Promise<{ plans: MaterialPlan[]; errors: ImportReport["errors"] }> {
  const errors: ImportReport["errors"] = [];
  const plans: MaterialPlan[] = [];
  const existing = new Map((await prisma.material.findMany({ select: { id: true, partNo: true, stockUnit: true, status: true, _count: { select: { movements: true } } } })).map((m) => [m.partNo, m]));
  const suppliers = new Map((await prisma.supplier.findMany({ where: { archived: false }, select: { id: true, name: true } })).map((s) => [s.name.trim().toLowerCase(), s.id]));
  const seen = new Map<string, number>();
  for (const { row, values: v } of rows) {
    const key = (v.part_no ?? "").trim().toUpperCase();
    if (key && seen.has(key)) { errors.push({ row, message: `Part no. ${key} appears twice in the file (rows ${seen.get(key)} and ${row})` }); continue; }
    if (key) seen.set(key, row);
    let supplierId: string | null = null;
    if (v.preferred_supplier) {
      supplierId = suppliers.get(v.preferred_supplier.trim().toLowerCase()) ?? null;
      if (!supplierId) { errors.push({ row, message: `Supplier "${v.preferred_supplier}" not found — import suppliers first` }); continue; }
    }
    const old = existing.get(key);
    const parsed = MaterialInput.safeParse({
      partNo: v.part_no ?? "", name: v.name ?? "", category: v.category, stockUnit: v.stock_unit ?? "", purchaseUnit: v.purchase_unit,
      purchaseFactor: v.purchase_factor, binLocation: v.bin_location, minStock: v.min_stock || "0", preferredSupplierId: supplierId ?? "",
      leadTimeDays: v.lead_time_days, notes: v.notes, status: old?.status ?? "ACTIVE",
    });
    if (!parsed.success) { errors.push({ row, message: firstIssue(parsed.error) }); continue; }
    if (old && old.stockUnit !== parsed.data.stockUnit && old._count.movements > 0) {
      errors.push({ row, message: `stock_unit: can't change ${old.stockUnit} → ${parsed.data.stockUnit} once stock has moved` }); continue;
    }
    let opening: Prisma.Decimal | null = null;
    if (!old && v.opening_stock) {
      const t = v.opening_stock.replace(/,/g, "");
      const unit = parsed.data.stockUnit;
      if (!/^\d+(\.\d{1,3})?$/.test(t) || (isUnit(unit) && UNITS[unit].whole && !new Dec(t).isInteger())) {
        errors.push({ row, message: `opening_stock: must be a non-negative amount in ${unit}` }); continue;
      }
      opening = new Dec(t).gt(0) ? new Dec(t) : null;
    }
    plans.push({ row, data: parsed.data, existingId: old?.id ?? null, opening });
  }
  return { plans, errors };
}

async function planSuppliers(rows: ParsedRow[]): Promise<{ plans: SupplierPlan[]; errors: ImportReport["errors"] }> {
  const errors: ImportReport["errors"] = [];
  const plans: SupplierPlan[] = [];
  const existing = new Map((await prisma.supplier.findMany({ select: { id: true, name: true } })).map((s) => [s.name.trim().toLowerCase(), s.id]));
  const seen = new Map<string, number>();
  for (const { row, values: v } of rows) {
    const key = (v.name ?? "").trim().toLowerCase();
    if (key && seen.has(key)) { errors.push({ row, message: `Supplier ${v.name} appears twice in the file (rows ${seen.get(key)} and ${row})` }); continue; }
    if (key) seen.set(key, row);
    const parsed = SupplierInput.safeParse({
      name: v.name ?? "", contactPerson: v.contact_person, phone: v.phone, email: v.email, address: v.address, leadTimeDays: v.lead_time_days ?? "", notes: v.notes,
    });
    if (!parsed.success) { errors.push({ row, message: firstIssue(parsed.error) }); continue; }
    plans.push({ row, data: parsed.data, existingId: existing.get(key) ?? null });
  }
  return { plans, errors };
}

export async function checkImport(actor: SessionUser | null, kind: ImportKind, rows: ParsedRow[]): Promise<ImportReport> {
  requireRole(actor, "ADMIN");
  const { plans, errors } = kind === "materials" ? await planMaterials(rows) : await planSuppliers(rows);
  return {
    create: plans.filter((p) => !p.existingId).length,
    update: plans.filter((p) => p.existingId).length,
    errors: errors.sort((a, b) => a.row - b.row),
  };
}

/** All or nothing: any error → nothing saved. Updates change details only, never stock. */
export async function applyImport(actor: SessionUser | null, kind: ImportKind, rows: ParsedRow[]): Promise<ImportReport> {
  const admin = requireRole(actor, "ADMIN");
  const report = await checkImport(admin, kind, rows);
  if (report.errors.length > 0) throw new ValidationError("import_has_errors", "Fix the errors in the file first — nothing was imported");
  await prisma.$transaction(async (tx) => {
    if (kind === "materials") {
      const { plans } = await planMaterials(rows);
      for (const p of plans) {
        const d = p.data;
        const data = {
          partNo: d.partNo, name: d.name, category: d.category, stockUnit: d.stockUnit, purchaseUnit: d.purchaseUnit, purchaseFactor: d.purchaseFactor,
          binLocation: d.binLocation, minStock: d.minStock, preferredSupplierId: d.preferredSupplierId, leadTimeDays: d.leadTimeDays, notes: d.notes,
        };
        const m = p.existingId ? await tx.material.update({ where: { id: p.existingId }, data }) : await tx.material.create({ data });
        await audit(tx, { userId: admin.id, action: p.existingId ? "update" : "create", entity: "material", entityId: m.id, after: { ...m, source: "import" } });
        if (p.opening) {
          const mv = await tx.stockMovement.create({ data: { materialId: m.id, type: "ADJUST", qty: p.opening, reason: "Opening stock", userId: admin.id } });
          await audit(tx, { userId: admin.id, action: "create", entity: "stock_movement", entityId: mv.id, after: mv });
        }
      }
    } else {
      const { plans } = await planSuppliers(rows);
      for (const p of plans) {
        const s = p.existingId ? await tx.supplier.update({ where: { id: p.existingId }, data: p.data }) : await tx.supplier.create({ data: p.data });
        await audit(tx, { userId: admin.id, action: p.existingId ? "update" : "create", entity: "supplier", entityId: s.id, after: { ...s, source: "import" } });
      }
    }
  }, { timeout: 120_000 });
  return report;
}
