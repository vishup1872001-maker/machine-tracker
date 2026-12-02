import { Prisma, type MovementType } from "@/generated/prisma/client";
import { prisma } from "@/server/db";
import { audit } from "@/server/audit/audit";
import { requireRole } from "@/server/auth/guard";
import type { SessionUser } from "@/server/auth/session";
import { NotFoundError, ValidationError } from "@/server/errors";
import { UNITS, assertQtyForUnit, isUnit, parseQty, toStockQty, type UnitCode } from "./units";
import { formatQty } from "@/lib/format";

type Tx = Prisma.TransactionClient;
type Decimal = Prisma.Decimal;
const Dec = Prisma.Decimal;

/** Stock on hand of one material (stock unit) = sum of its movements. */
export async function onHand(materialId: string, tx: Tx = prisma): Promise<Decimal> {
  const r = await tx.stockMovement.aggregate({ where: { materialId }, _sum: { qty: true } });
  return new Dec(r._sum.qty ?? 0);
}

/**
 * Every stock change runs here: one transaction, the material row locked first, so two phones can never
 * both take the last units (design §14.3 "No negative stock").
 */
async function withMaterialLock<T>(materialId: string, fn: (tx: Tx, m: { id: string; stockUnit: UnitCode; purchaseUnit: UnitCode | null; purchaseFactor: Decimal | null; status: string; partNo: string }) => Promise<T>): Promise<T> {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "materials" WHERE id = ${materialId} FOR UPDATE`;
    const m = await tx.material.findUnique({ where: { id: materialId } });
    if (!m) throw new NotFoundError();
    if (!isUnit(m.stockUnit)) throw new Error(`Material ${m.partNo} has unknown unit ${m.stockUnit}`);
    return fn(tx, {
      id: m.id, partNo: m.partNo, status: m.status, stockUnit: m.stockUnit,
      purchaseUnit: m.purchaseUnit && isUnit(m.purchaseUnit) ? m.purchaseUnit : null, purchaseFactor: m.purchaseFactor,
    });
  });
}

export function insufficient(have: Decimal, unit: string): ValidationError {
  return new ValidationError("insufficient_stock", `Only ${formatQty(have.toString())} ${unit} in stock — receive it first, or count the bin`);
}

export async function assertPerson(tx: Tx, personId: string | undefined | null, required: boolean): Promise<string | null> {
  if (!personId) {
    if (required) throw new ValidationError("person_required", "Choose who took it");
    return null;
  }
  const p = await tx.person.findUnique({ where: { id: personId } });
  if (!p) throw new ValidationError("person_required", "Choose who took it");
  if (!p.active) throw new ValidationError("person_inactive", "That person is switched off");
  return p.id;
}

function machineRequired(): ValidationError {
  return new ValidationError("machine_required", "Choose the machine");
}

export async function assertMachineOpen(tx: Tx, machineId: string) {
  if (!machineId) throw machineRequired();
  const mc = await tx.machine.findUnique({ where: { id: machineId }, include: { order: { select: { status: true } } } });
  if (!mc) throw machineRequired();
  if (mc.order.status === "CANCELLED") throw new ValidationError("order_cancelled", "This order is cancelled");
  if (mc.dispatchedAt) throw new ValidationError("machine_dispatched", "This machine has already been dispatched");
}

export async function record(tx: Tx, user: SessionUser, data: Omit<Prisma.StockMovementUncheckedCreateInput, "userId">) {
  const mv = await tx.stockMovement.create({ data: { ...data, userId: user.id } });
  await audit(tx, { userId: user.id, action: "create", entity: "stock_movement", entityId: mv.id, after: mv });
  return mv;
}

const reasonOf = (s?: string | null) => (s ?? "").trim() || null;

export async function receiveStock(actor: SessionUser | null, input: { materialId: string; qty: string; unit: string; supplierId?: string | null; reference?: string | null; note?: string | null }) {
  const user = requireRole(actor, "ADMIN", "STORE");
  return withMaterialLock(input.materialId, async (tx, m) => {
    if (m.status === "OBSOLETE") throw new ValidationError("material_inactive", "This material is obsolete");
    if (!isUnit(input.unit)) throw new ValidationError("wrong_unit");
    const entered = parseQty(input.qty);
    assertQtyForUnit(entered, input.unit);
    const qty = toStockQty(entered, input.unit, m);
    assertQtyForUnit(qty, m.stockUnit);
    if (input.supplierId && !(await tx.supplier.findUnique({ where: { id: input.supplierId } }))) {
      throw new ValidationError("supplier_not_found", "That supplier no longer exists — pick another");
    }
    return record(tx, user, {
      materialId: m.id, type: "RECEIPT", qty, enteredQty: entered, enteredUnit: input.unit,
      supplierId: input.supplierId || null, reference: reasonOf(input.reference), reason: reasonOf(input.note),
    });
  });
}

export async function issueStock(actor: SessionUser | null, input: { materialId: string; machineId: string; personId: string; qty: string; note?: string | null }) {
  const user = requireRole(actor, "ADMIN", "STORE");
  return withMaterialLock(input.materialId, async (tx, m) => {
    if (m.status === "OBSOLETE") throw new ValidationError("material_inactive", "This material is obsolete");
    const qty = parseQty(input.qty);
    assertQtyForUnit(qty, m.stockUnit);
    const personId = await assertPerson(tx, input.personId, true);
    await assertMachineOpen(tx, input.machineId);
    const have = await onHand(m.id, tx);
    if (have.lt(qty)) throw insufficient(have, m.stockUnit);
    return record(tx, user, { materialId: m.id, type: "ISSUE", qty: qty.neg(), machineId: input.machineId, personId, reason: reasonOf(input.note) });
  });
}

async function netIssued(tx: Tx, materialId: string, machineId: string): Promise<Decimal> {
  const r = await tx.stockMovement.aggregate({ where: { materialId, machineId, type: { in: ["ISSUE", "RETURN"] } }, _sum: { qty: true } });
  return new Dec(r._sum.qty ?? 0).neg();
}

export async function returnStock(actor: SessionUser | null, input: { materialId: string; machineId: string; personId: string; qty: string; note?: string | null }) {
  const user = requireRole(actor, "ADMIN", "STORE");
  return withMaterialLock(input.materialId, async (tx, m) => {
    const qty = parseQty(input.qty);
    assertQtyForUnit(qty, m.stockUnit);
    if (!input.machineId || !(await tx.machine.findUnique({ where: { id: input.machineId }, select: { id: true } }))) throw machineRequired();
    const personId = await assertPerson(tx, input.personId, true);
    const issued = await netIssued(tx, m.id, input.machineId);
    if (issued.lt(qty)) throw new ValidationError("return_exceeds_issued", `Only ${formatQty(issued.toString())} ${m.stockUnit} was issued to this machine`);
    return record(tx, user, { materialId: m.id, type: "RETURN", qty, machineId: input.machineId, personId, reason: reasonOf(input.note) });
  });
}

export async function countStock(actor: SessionUser | null, input: { materialId: string; counted: string; reason?: string | null }): Promise<{ difference: string }> {
  const user = requireRole(actor, "ADMIN", "STORE");
  return withMaterialLock(input.materialId, async (tx, m) => {
    const counted = parseQty(input.counted);
    if (counted.lt(0) || counted.decimalPlaces() > 3 || (UNITS[m.stockUnit].whole && !counted.isInteger())) {
      throw new ValidationError("bad_quantity", "Enter the counted quantity");
    }
    const diff = counted.minus(await onHand(m.id, tx));
    const reason = reasonOf(input.reason);
    if (!diff.isZero() && !reason) throw new ValidationError("reason_required", "Say why the count is different");
    await record(tx, user, { materialId: m.id, type: "ADJUST", qty: diff, reason: diff.isZero() ? "count confirmed" : reason });
    return { difference: diff.toString() };
  });
}

export async function scrapStock(actor: SessionUser | null, input: { materialId: string; qty: string; reason: string; personId?: string | null }) {
  const user = requireRole(actor, "ADMIN", "STORE");
  return withMaterialLock(input.materialId, async (tx, m) => {
    const qty = parseQty(input.qty);
    assertQtyForUnit(qty, m.stockUnit);
    const reason = reasonOf(input.reason);
    if (!reason) throw new ValidationError("reason_required", "Say why it is scrapped");
    const personId = await assertPerson(tx, input.personId, false);
    const have = await onHand(m.id, tx);
    if (have.lt(qty)) throw insufficient(have, m.stockUnit);
    return record(tx, user, { materialId: m.id, type: "SCRAP", qty: qty.neg(), personId, reason });
  });
}

/** Admin-only undo: writes the opposite movement (once), never deletes. */
export async function reverseMovement(actor: SessionUser | null, input: { movementId: string; reason: string }) {
  const user = requireRole(actor, "ADMIN");
  const reason = reasonOf(input.reason);
  if (!reason) throw new ValidationError("reason_required", "Say why it is reversed");
  const original = await prisma.stockMovement.findUnique({ where: { id: input.movementId } });
  if (!original) throw new NotFoundError();
  if (original.reversalOfId) throw new ValidationError("cannot_reverse_reversal", "A reversal can't be reversed");
  if (original.buildJobId) throw new ValidationError("build_movement", "Build entries can't be reversed — return leftovers to the build, or cancel it");
  return withMaterialLock(original.materialId, async (tx, m) => {
    if (await tx.stockMovement.findUnique({ where: { reversalOfId: original.id } })) throw new ValidationError("already_reversed", "Already reversed");
    const qty = new Dec(original.qty).neg();
    // Undoing an issue takes it back from the machine: only possible for what the machine still holds.
    if (original.type === "ISSUE" && original.machineId) {
      const held = await netIssued(tx, m.id, original.machineId);
      if (held.lt(qty)) {
        const returned = qty.minus(held);
        throw new ValidationError("reverse_return_first", `${formatQty(returned.toString())} ${m.stockUnit} of this was already returned — reverse the return first`);
      }
    }
    const have = await onHand(m.id, tx);
    if (have.plus(qty).lt(0)) throw insufficient(have, m.stockUnit);
    return record(tx, user, {
      materialId: m.id, type: original.type, qty, machineId: original.machineId, personId: original.personId,
      supplierId: original.supplierId, reference: original.reference, reason: `Reversal: ${reason}`, reversalOfId: original.id,
    });
  });
}

/** Net material issued to a machine (issues − returns), non-zero rows only. */
export async function issuedToMachine(machineId: string) {
  const sums = await prisma.stockMovement.groupBy({
    by: ["materialId"], where: { machineId, type: { in: ["ISSUE", "RETURN"] } }, _sum: { qty: true },
  });
  const nonZero = sums.filter((s) => !new Dec(s._sum.qty ?? 0).isZero());
  if (nonZero.length === 0) return [];
  const mats = await prisma.material.findMany({ where: { id: { in: nonZero.map((s) => s.materialId) } } });
  const people = await prisma.stockMovement.findMany({
    where: { machineId, type: "ISSUE", reversalOfId: null, materialId: { in: nonZero.map((s) => s.materialId) } },
    select: { materialId: true, person: { select: { name: true } } }, orderBy: { at: "asc" },
  });
  return nonZero
    .map((s) => {
      const mat = mats.find((x) => x.id === s.materialId)!;
      const takenBy = [...new Set(people.filter((p) => p.materialId === s.materialId && p.person).map((p) => p.person!.name))];
      return { materialId: mat.id, partNo: mat.partNo, name: mat.name, stockUnit: mat.stockUnit, qty: new Dec(s._sum.qty ?? 0).neg().toString(), takenBy };
    })
    .sort((a, b) => a.partNo.localeCompare(b.partNo));
}

export type MovementRow = {
  id: string; at: string; type: MovementType; qty: string; enteredQty: string | null; enteredUnit: string | null;
  reference: string | null; reason: string | null; personName: string | null; userName: string; machineId: string | null;
  machineSerial: string | null; supplierName: string | null; isReversal: boolean; reversed: boolean;
};

export async function listMovements(materialId: string, opts: { take?: number; personId?: string }): Promise<MovementRow[]> {
  const rows = await prisma.stockMovement.findMany({
    where: { materialId, ...(opts.personId ? { personId: opts.personId } : {}) },
    orderBy: { at: "desc" },
    take: opts.take ?? 200,
    include: {
      person: { select: { name: true } }, user: { select: { name: true } }, machine: { select: { serialNo: true } },
      supplier: { select: { name: true } }, reversedBy: { select: { id: true } },
    },
  });
  return rows.map((r) => ({
    id: r.id, at: r.at.toISOString(), type: r.type, qty: new Dec(r.qty).toString(),
    enteredQty: r.enteredQty?.toString() ?? null, enteredUnit: r.enteredUnit, reference: r.reference, reason: r.reason,
    personName: r.person?.name ?? null, userName: r.user.name, machineId: r.machineId, machineSerial: r.machine?.serialNo ?? null,
    supplierName: r.supplier?.name ?? null, isReversal: r.reversalOfId !== null, reversed: r.reversedBy !== null,
  }));
}


/** Locks several material rows in a fixed (id) order, so concurrent multi-material changes can't deadlock. */
export async function lockMaterials(tx: Tx, ids: string[]): Promise<void> {
  for (const id of [...new Set(ids)].sort()) await tx.$queryRaw`SELECT id FROM "materials" WHERE id = ${id} FOR UPDATE`;
}
