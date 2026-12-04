/**
 * Buying / building suggestions (design §15.4). Pure: plain data in, plain data out — no database.
 * Dates are "yyyy-mm-dd" calendar dates; quantities are decimal strings computed with Prisma.Decimal.
 */
import { Prisma } from "@/generated/prisma/client";
import { UNITS, isUnit } from "@/server/stock/units";

type Decimal = Prisma.Decimal;
const Dec = Prisma.Decimal;

export type PlanMaterial = {
  id: string; partNo: string; name: string; unit: string; kind: "BOUGHT" | "MADE";
  status: "ACTIVE" | "PHASING_OUT" | "OBSOLETE"; minStock: string; onHand: string;
  purchaseUnit: string | null; purchaseFactor: string | null; leadDays: number; buildDays: number | null;
  /** Current parts list of a MADE item (bought components only); null if it has none. */
  bom: { materialId: string; qty: string }[] | null;
};
export type PlanMachine = { id: string; serialNo: string; needDate: string; hasBom: boolean; lines: { materialId: string; qty: string }[] };
export type PlanInput = {
  today: string;
  machines: PlanMachine[];
  /** Net quantity already issued: machineId → materialId → qty. */
  issued: Record<string, Record<string, string>>;
  materials: Record<string, PlanMaterial>;
  /** Unfinished units in open builds, per MADE material. */
  openBuilds: Record<string, number>;
};
export type PlanRow = {
  materialId: string; partNo: string; name: string; unit: string;
  need: string; have: string; beingBuilt?: string; qty: string;
  purchaseQty?: string; purchaseUnit?: string; by: string; urgent: boolean; machines: string[];
};
export type PlanWarning = { kind: "phasing_out" | "no_bom" | "made_no_bom"; partNo?: string; name?: string; need?: string; unit?: string; machines: string[] };
export type Plan = { build: PlanRow[]; buy: PlanRow[]; warnings: PlanWarning[] };

type Demand = { date: string; qty: Decimal; serial: string };

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Covers demands in date order from `supply`; returns what is left uncovered and the stock left over. */
function net(demands: Demand[], supply: Decimal): { uncovered: Demand[]; leftover: Decimal } {
  let left = supply;
  const uncovered: Demand[] = [];
  for (const d of [...demands].sort((a, b) => a.date.localeCompare(b.date) || a.serial.localeCompare(b.serial))) {
    if (left.gte(d.qty)) { left = left.minus(d.qty); continue; }
    const short = d.qty.minus(left);
    left = new Dec(0);
    uncovered.push({ ...d, qty: short });
  }
  return { uncovered, leftover: left };
}

const sum = (ds: Demand[]) => ds.reduce((a, d) => a.plus(d.qty), new Dec(0));
const serials = (ds: Demand[]) => [...new Set(ds.map((d) => d.serial))].sort();

export function computePlan(input: PlanInput): Plan {
  const warnings: PlanWarning[] = [];
  const demands = new Map<string, Demand[]>();
  const push = (materialId: string, d: Demand) => { if (!demands.has(materialId)) demands.set(materialId, []); demands.get(materialId)!.push(d); };

  // 1. What each machine still needs from its parts list.
  const noBom = input.machines.filter((m) => !m.hasBom).map((m) => m.serialNo);
  if (noBom.length) warnings.push({ kind: "no_bom", machines: noBom.sort() });
  for (const m of input.machines) {
    if (!m.hasBom) continue;
    for (const l of m.lines) {
      const left = new Dec(l.qty).minus(input.issued[m.id]?.[l.materialId] ?? 0);
      if (left.gt(0)) push(l.materialId, { date: m.needDate, qty: left, serial: m.serialNo });
    }
  }

  const all = Object.values(input.materials);
  const build: PlanRow[] = [];
  const buy: PlanRow[] = [];

  // 2. In-house items first: stock and open builds cover the earliest needs; the rest are built and exploded.
  for (const m of all.filter((x) => x.kind === "MADE")) {
    const ds = demands.get(m.id) ?? [];
    const total = sum(ds);
    if (m.status !== "ACTIVE") {
      if (total.gt(0)) warnings.push({ kind: "phasing_out", partNo: m.partNo, name: m.name, need: total.toString(), unit: m.unit, machines: serials(ds) });
      continue;
    }
    const being = new Dec(input.openBuilds[m.id] ?? 0);
    const { uncovered, leftover } = net(ds, new Dec(m.onHand).plus(being));
    const topUp = Prisma.Decimal.max(0, new Dec(m.minStock).minus(leftover));
    const qty = sum(uncovered).plus(topUp);
    if (qty.lte(0)) continue;
    const days = m.buildDays ?? 0;
    const by = uncovered.length ? addDays(uncovered[0].date, -days) : input.today;
    build.push({ materialId: m.id, partNo: m.partNo, name: m.name, unit: m.unit, need: total.toString(), have: new Dec(m.onHand).toString(), beingBuilt: being.toString(), qty: qty.toString(), by, urgent: by <= input.today, machines: serials(uncovered) });
    if (!m.bom || m.bom.length === 0) { warnings.push({ kind: "made_no_bom", partNo: m.partNo, name: m.name, machines: serials(uncovered) }); continue; }
    const units: Demand[] = [...uncovered];
    if (topUp.gt(0)) units.push({ date: addDays(input.today, days), qty: topUp, serial: `min stock ${m.partNo}` });
    for (const u of units) {
      for (const c of m.bom) push(c.materialId, { date: addDays(u.date, -days), qty: new Dec(c.qty).mul(u.qty), serial: u.serial });
    }
  }

  // 3. Bought items: stock covers the earliest needs; buy the rest plus the minimum-stock top-up.
  for (const m of all.filter((x) => x.kind === "BOUGHT")) {
    const ds = demands.get(m.id) ?? [];
    const total = sum(ds);
    if (m.status !== "ACTIVE") {
      if (total.gt(0)) warnings.push({ kind: "phasing_out", partNo: m.partNo, name: m.name, need: total.toString(), unit: m.unit, machines: serials(ds) });
      continue;
    }
    const { uncovered, leftover } = net(ds, new Dec(m.onHand));
    const topUp = Prisma.Decimal.max(0, new Dec(m.minStock).minus(leftover));
    const qty = sum(uncovered).plus(topUp);
    if (qty.lte(0)) continue;
    const by = uncovered.length ? addDays(uncovered[0].date, -m.leadDays) : input.today;
    const row: PlanRow = { materialId: m.id, partNo: m.partNo, name: m.name, unit: m.unit, need: total.toString(), have: new Dec(m.onHand).toString(), qty: qty.toString(), by, urgent: by <= input.today, machines: serials(uncovered).filter((s) => !s.startsWith("min stock")) };
    if (m.purchaseUnit && m.purchaseFactor && new Dec(m.purchaseFactor).gt(0)) {
      const raw = qty.div(m.purchaseFactor);
      const whole = isUnit(m.purchaseUnit) && UNITS[m.purchaseUnit].whole;
      row.purchaseQty = (whole ? raw.ceil() : raw.toDecimalPlaces(3, Dec.ROUND_UP)).toString();
      row.purchaseUnit = m.purchaseUnit;
    }
    buy.push(row);
  }

  const order = (a: PlanRow, b: PlanRow) => Number(b.urgent) - Number(a.urgent) || a.by.localeCompare(b.by) || a.partNo.localeCompare(b.partNo);
  return { build: build.sort(order), buy: buy.sort(order), warnings };
}
