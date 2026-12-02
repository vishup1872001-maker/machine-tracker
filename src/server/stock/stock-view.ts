import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/server/db";
import type { SessionUser } from "@/server/auth/session";
import { getMaterial } from "@/server/materials/materials.service";
import { listOpenMachines } from "@/server/machines/floor.service";
import { listPeople } from "@/server/people/people.service";
import { listSuppliers } from "@/server/suppliers/suppliers.service";
import { formatQty } from "@/lib/format";

const Dec = Prisma.Decimal;

/** "287.5 m (= 2.875 roll)" — on hand in the stock unit, plus the purchase-unit equivalent if there is one. */
export function onHandText(onHand: string, stockUnit: string, purchaseUnit: string | null, purchaseFactor: string | null): string {
  const base = `${formatQty(onHand)} ${stockUnit}`;
  if (!purchaseUnit || !purchaseFactor || new Dec(purchaseFactor).isZero()) return base;
  const inPurchase = new Dec(onHand).div(purchaseFactor).toDecimalPlaces(3, Dec.ROUND_HALF_UP);
  return `${base} (= ${formatQty(inPurchase.toString())} ${purchaseUnit})`;
}

/** Everything the material screens (phone and office) need. */
export async function getStockView(user: SessionUser, materialId: string) {
  const material = await getMaterial(user, materialId);
  const [machines, people, suppliers, held] = await Promise.all([
    listOpenMachines(user),
    listPeople(user, { activeOnly: true }),
    listSuppliers(user, {}),
    prisma.stockMovement.groupBy({ by: ["machineId"], where: { materialId, type: { in: ["ISSUE", "RETURN"] }, machineId: { not: null } }, _sum: { qty: true } }),
  ]);
  const holding = new Map(held.filter((h) => new Dec(h._sum.qty ?? 0).lt(0)).map((h) => [h.machineId!, new Dec(h._sum.qty ?? 0).neg().toString()]));
  return {
    material,
    onHandText: onHandText(material.onHand, material.stockUnit, material.purchaseUnit, material.purchaseFactor),
    canMove: user.role === "ADMIN" || user.role === "STORE",
    machines,
    returnMachines: machines.filter((m) => holding.has(m.id)).map((m) => ({ ...m, label: `${m.label} (${formatQty(holding.get(m.id)!)} ${material.stockUnit})` })),
    people: people.map((p) => ({ id: p.id, label: p.team ? `${p.name} (${p.team})` : p.name })),
    suppliers: suppliers.map((s) => ({ id: s.id, label: s.name })),
  };
}
