import { Prisma } from "@/generated/prisma/client";
import { ValidationError } from "@/server/errors";

type Decimal = Prisma.Decimal;
const Dec = Prisma.Decimal;

/** Fixed unit list (design §14.1). Whole units never take fractions. */
export const UNITS = {
  pcs: { whole: true }, set: { whole: true }, nos: { whole: true }, sheet: { whole: true }, length: { whole: true },
  roll: { whole: true }, drum: { whole: true }, box: { whole: true }, pair: { whole: true },
  m: { whole: false }, kg: { whole: false }, L: { whole: false }, m2: { whole: false },
} as const satisfies Record<string, { whole: boolean }>;

export type UnitCode = keyof typeof UNITS;
export const UNIT_CODES = Object.keys(UNITS) as UnitCode[];

export function isUnit(s: string): s is UnitCode {
  return Object.prototype.hasOwnProperty.call(UNITS, s);
}

export type UnitSpec = { stockUnit: UnitCode; purchaseUnit: UnitCode | null; purchaseFactor: Decimal | null };

/** > 0, at most 3 decimals, whole for whole units. */
export function assertQtyForUnit(q: Decimal, unit: UnitCode): void {
  if (!q.isFinite() || q.lte(0) || q.decimalPlaces() > 3 || (UNITS[unit].whole && !q.isInteger())) {
    throw new ValidationError("bad_quantity", UNITS[unit].whole ? `Enter a whole number of ${unit}` : `Enter a quantity like 12.5 ${unit}`);
  }
}

/** Converts a quantity typed in `enteredUnit` into the material's stock unit (design §14.1). */
export function toStockQty(entered: Decimal, enteredUnit: UnitCode, m: UnitSpec): Decimal {
  if (enteredUnit === m.stockUnit) return entered;
  if (enteredUnit !== m.purchaseUnit || !m.purchaseFactor) {
    throw new ValidationError("wrong_unit", `This material is counted in ${m.stockUnit}${m.purchaseUnit ? ` or bought in ${m.purchaseUnit}` : ""}`);
  }
  const q = entered.mul(m.purchaseFactor).toDecimalPlaces(3, Dec.ROUND_HALF_UP);
  if (UNITS[m.stockUnit].whole && !q.isInteger()) {
    throw new ValidationError("not_whole", `${entered} ${enteredUnit} doesn't make whole ${m.stockUnit} — receive in ${m.stockUnit}`);
  }
  return q;
}

/** Commas allowed only as thousands separators — Western (100,000) or Indian (1,00,000) — so "12,5" is never read as 125. */
const GROUPED = /^-?([1-9]\d{0,2}(,\d{3})+|[1-9]\d?(,\d{2})*,\d{3})(\.\d+)?$/;

/** "1,250.5" → 1250.5. Text, blank or a decimal comma ("12,5") → bad_quantity. */
export function parseQty(s: string): Decimal {
  const raw = String(s ?? "").trim();
  if (raw.includes(",") && !GROUPED.test(raw)) throw new ValidationError("bad_quantity", "Use a dot for decimals, e.g. 12.5");
  const t = raw.replace(/,/g, "");
  if (!/^-?\d+(\.\d+)?$/.test(t)) throw new ValidationError("bad_quantity", "Enter a number");
  return new Dec(t);
}
