import ExcelJS from "exceljs";
import { currentUser } from "@/server/auth/current";
import { getPlan } from "@/server/planning/planning.service";
import { handle } from "@/server/http";

/** The buying plan as a spreadsheet, e.g. to send to suppliers. */
export async function GET(): Promise<Response> {
  return handle(async () => {
    const plan = await getPlan(await currentUser());
    const wb = new ExcelJS.Workbook();
    for (const [title, rows] of [["Build", plan.build], ["Buy", plan.buy]] as const) {
      const ws = wb.addWorksheet(title);
      ws.addRow(["part_no", "name", "needed", "in_stock", "quantity", "unit", "purchase_qty", "purchase_unit", "order_or_start_by", "urgent", "for_machines"]).font = { bold: true };
      for (const r of rows) ws.addRow([r.partNo, r.name, Number(r.need), Number(r.have), Number(r.qty), r.unit, r.purchaseQty ? Number(r.purchaseQty) : null, r.purchaseUnit ?? null, r.by, r.urgent ? "URGENT" : "", r.machines.join(", ")]);
      ws.columns.forEach((c) => { c.width = 16; });
    }
    const body = new Uint8Array(await wb.xlsx.writeBuffer());
    return new Response(body, {
      headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="buying-plan-${plan.today}.xlsx"` },
    });
  });
}
