import { describe, it, expect, beforeEach } from "vitest";
import ExcelJS from "exceljs";
import { prisma } from "@/server/db";
import { templateXlsx, parseImport, checkImport, applyImport, MATERIAL_COLUMNS, SUPPLIER_COLUMNS } from "@/server/stock/import.service";
import { onHand } from "@/server/stock/stock.service";
import { resetDb } from "../helpers/db";
import { makeUser, makeSupplier } from "../helpers/factories";

async function xlsx(rows: (string | number | null)[][]): Promise<{ name: string; bytes: Buffer }> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Sheet1");
  rows.forEach((r) => ws.addRow(r));
  return { name: "list.xlsx", bytes: Buffer.from(await wb.xlsx.writeBuffer()) };
}
const H = [...MATERIAL_COLUMNS];
const row = (o: Partial<Record<(typeof MATERIAL_COLUMNS)[number], string | number>>) => H.map((h) => o[h] ?? null);

describe("templates", () => {
  it("material and supplier templates have the exact headers", async () => {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await templateXlsx("materials") as unknown as ArrayBuffer);
    expect((wb.worksheets[0].getRow(1).values as string[]).slice(1)).toEqual([
      "part_no", "name", "category", "stock_unit", "purchase_unit", "purchase_factor", "bin_location", "min_stock", "preferred_supplier", "lead_time_days", "opening_stock", "notes",
    ]);
    const ws = new ExcelJS.Workbook();
    await ws.xlsx.load(await templateXlsx("suppliers") as unknown as ArrayBuffer);
    expect((ws.worksheets[0].getRow(1).values as string[]).slice(1)).toEqual([...SUPPLIER_COLUMNS]);
  });
});

describe("materials import", () => {
  beforeEach(resetDb);

  it("checks then applies a valid file, with opening stock", async () => {
    const admin = await makeUser("ADMIN");
    await makeSupplier("Gupta Cables");
    const file = await xlsx([H,
      row({ part_no: "cab-4c", name: "Control cable 4-core", stock_unit: "m", purchase_unit: "roll", purchase_factor: 100, min_stock: 50, preferred_supplier: "gupta cables", opening_stock: 300 }),
      row({ part_no: "BRG-6205", name: "Bearing 6205", stock_unit: "pcs", min_stock: 10, opening_stock: 4 }),
      row({ part_no: "OIL-68", name: "Hydraulic oil 68", stock_unit: "L", purchase_unit: "drum", purchase_factor: 210 }),
      [null, null, null, null, null, null, null, null, null, null, null, null],
    ]);
    const rows = await parseImport("materials", file);
    expect(await checkImport(admin, "materials", rows)).toEqual({ create: 3, update: 0, errors: [] });
    await applyImport(admin, "materials", rows);
    const cable = await prisma.material.findUniqueOrThrow({ where: { partNo: "CAB-4C" }, include: { preferredSupplier: true } });
    expect(cable.preferredSupplier?.name).toBe("Gupta Cables");
    expect((await onHand(cable.id)).toString()).toBe("300");
    expect(await prisma.stockMovement.count({ where: { reason: "Opening stock" } })).toBe(2);
  });

  it("re-importing updates details but never stock", async () => {
    const admin = await makeUser("ADMIN");
    const first = await xlsx([H, row({ part_no: "BRG-6205", name: "Bearing 6205", stock_unit: "pcs", opening_stock: 4 })]);
    await applyImport(admin, "materials", await parseImport("materials", first));
    const again = await xlsx([H, row({ part_no: "BRG-6205", name: "Bearing 6205 2RS", stock_unit: "pcs", opening_stock: 99 })]);
    const rows = await parseImport("materials", again);
    expect(await checkImport(admin, "materials", rows)).toMatchObject({ create: 0, update: 1 });
    await applyImport(admin, "materials", rows);
    const m = await prisma.material.findUniqueOrThrow({ where: { partNo: "BRG-6205" } });
    expect(m.name).toBe("Bearing 6205 2RS");
    expect((await onHand(m.id)).toString()).toBe("4");
  });

  it("a bad file lists every problem with its row number and saves nothing", async () => {
    const admin = await makeUser("ADMIN");
    const file = await xlsx([H,
      row({ part_no: "A-1", name: "ok", stock_unit: "pcs" }),
      row({ part_no: "A-1", name: "duplicate", stock_unit: "pcs" }),
      row({ part_no: "B-1", name: "bad unit", stock_unit: "kgs" }),
      row({ part_no: "C-1", name: "negative min", stock_unit: "pcs", min_stock: -1 }),
      row({ part_no: "D-1", name: "no factor", stock_unit: "m", purchase_unit: "roll" }),
      row({ part_no: "E-1", name: "text min", stock_unit: "pcs", min_stock: "abc" }),
      row({ name: "no part no", stock_unit: "pcs" }),
    ]);
    const rows = await parseImport("materials", file);
    const report = await checkImport(admin, "materials", rows);
    expect(report.errors.map((e) => e.row)).toEqual([3, 4, 5, 6, 7, 8]);
    expect(report.errors[0].message).toMatch(/twice/i);
    expect(report.errors[1].message).toMatch(/unit/i);
    await expect(applyImport(admin, "materials", rows)).rejects.toMatchObject({ code: "import_has_errors" });
    expect(await prisma.material.count()).toBe(0);
  });

  it("CSV with friendly headers (Part No, Stock Unit) works; unknown supplier is an error", async () => {
    const admin = await makeUser("ADMIN");
    const csv = "Part No,Name,Stock Unit,Min Stock,Preferred Supplier\nBLT-M10,Bolt M10,pcs,100,\nNUT-M10,Nut M10,pcs,100,Nobody Ltd\n";
    const rows = await parseImport("materials", { name: "parts.csv", bytes: Buffer.from(csv) });
    const report = await checkImport(admin, "materials", rows);
    expect(report.create).toBe(1);
    expect(report.errors).toEqual([{ row: 3, message: expect.stringMatching(/supplier/i) }]);
  });

  it("whole-number opening stock is enforced", async () => {
    const admin = await makeUser("ADMIN");
    const rows = await parseImport("materials", await xlsx([H, row({ part_no: "X", name: "x", stock_unit: "pcs", opening_stock: 2.5 })]));
    expect((await checkImport(admin, "materials", rows)).errors).toHaveLength(1);
  });

  it("suppliers import; only admin can import", async () => {
    const admin = await makeUser("ADMIN");
    const file = await xlsx([[...SUPPLIER_COLUMNS], ["Sharma Bearings", "Mohan", "98100 11111", "", "", 7, ""], ["Gupta Cables", "", "", "", "", "", ""]]);
    const rows = await parseImport("suppliers", file);
    expect(await checkImport(admin, "suppliers", rows)).toEqual({ create: 2, update: 0, errors: [] });
    await applyImport(admin, "suppliers", rows);
    expect(await prisma.supplier.count()).toBe(2);
    await expect(applyImport(await makeUser("STORE"), "suppliers", rows)).rejects.toMatchObject({ status: 403 });
  });

  it("rejects other file types and too many rows", async () => {
    await expect(parseImport("materials", { name: "x.pdf", bytes: Buffer.from("%PDF") })).rejects.toMatchObject({ code: "import_file_type" });
    const big = await xlsx([H, ...Array.from({ length: 5001 }, (_, i) => row({ part_no: `P${i}`, name: "x", stock_unit: "pcs" }))]);
    await expect(parseImport("materials", big)).rejects.toMatchObject({ code: "import_too_many_rows" });
  });

  it("re-importing a sheet with fewer columns leaves the missing details unchanged", async () => {
    const admin = await makeUser("ADMIN");
    await makeSupplier("Gupta Cables");
    await applyImport(admin, "materials", await parseImport("materials", await xlsx([H,
      row({ part_no: "CAB-4C", name: "Cable", category: "Electrical", stock_unit: "m", purchase_unit: "roll", purchase_factor: 100, bin_location: "R2-B3", preferred_supplier: "Gupta Cables", notes: "keep me" }),
    ])));
    const partial = await parseImport("materials", { name: "p.csv", bytes: Buffer.from("part_no,name,stock_unit,min_stock\nCAB-4C,Cable 4-core,m,60\n") });
    expect(await checkImport(admin, "materials", partial)).toMatchObject({ update: 1, errors: [] });
    await applyImport(admin, "materials", partial);
    const m = await prisma.material.findUniqueOrThrow({ where: { partNo: "CAB-4C" }, include: { preferredSupplier: true } });
    expect(m).toMatchObject({ name: "Cable 4-core", category: "Electrical", purchaseUnit: "roll", binLocation: "R2-B3", notes: "keep me" });
    expect(m.purchaseFactor?.toString()).toBe("100");
    expect(m.minStock.toString()).toBe("60");
    expect(m.preferredSupplier?.name).toBe("Gupta Cables");
  });

  it("unknown headers and missing required columns are file-level errors", async () => {
    const admin = await makeUser("ADMIN");
    const rows = await parseImport("materials", { name: "p.csv", bytes: Buffer.from("part_no,name,Bin\nX-1,Thing,R1\n") });
    const r = await checkImport(admin, "materials", rows);
    expect(r.errors).toEqual(expect.arrayContaining([
      { row: 1, message: expect.stringMatching(/stock_unit.*missing/i) },
      { row: 1, message: expect.stringMatching(/"Bin".*not a known column/i) },
    ]));
  });

  it("CSV keeps values as typed: part no. 00123 stays 00123, 1E5 stays text", async () => {
    const admin = await makeUser("ADMIN");
    const rows = await parseImport("materials", { name: "p.csv", bytes: Buffer.from("part_no,name,stock_unit\n00123,Leading zero,pcs\n1E5,Odd code,pcs\n") });
    expect(rows.map((r) => r.values.part_no)).toEqual(["00123", "1E5"]);
    await applyImport(admin, "materials", rows);
    expect(await prisma.material.findUnique({ where: { partNo: "00123" } })).not.toBeNull();
  });

  it("a row with several problems lists them all, using the sheet's column names", async () => {
    const admin = await makeUser("ADMIN");
    const rows = await parseImport("materials", await xlsx([H, row({ part_no: "Z-1", name: "", stock_unit: "kgs", min_stock: -1 })]));
    const [e] = (await checkImport(admin, "materials", rows)).errors;
    expect(e.row).toBe(2);
    expect(e.message).toMatch(/name/);
    expect(e.message).toMatch(/stock_unit/);
    expect(e.message).toMatch(/min_stock/);
    expect(e.message).not.toMatch(/minStock|stockUnit/);
  });
});
