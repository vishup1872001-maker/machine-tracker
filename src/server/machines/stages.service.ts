import { z } from "zod";
import type { Stage } from "@/generated/prisma/client";
import { prisma } from "@/server/db";
import { audit } from "@/server/audit/audit";
import { AuthError, requireRole } from "@/server/auth/guard";
import type { SessionUser } from "@/server/auth/session";
import { ConflictError, NotFoundError, ValidationError } from "@/server/errors";

export type MoveInput = { machineId: string; expectedFromStageId: string; toStageId: string; note?: string };

export function listStages() {
  return prisma.stage.findMany({ orderBy: { sequence: "asc" } });
}

/** The next active stage after `current`, or null at the end of the line. */
export function nextActiveStage(stages: Stage[], current: Stage): Stage | null {
  return stages.filter((s) => s.active && s.sequence > current.sequence).sort((a, b) => a.sequence - b.sequence)[0] ?? null;
}

/**
 * Moves one machine to another stage.
 * - `expectedFromStageId` must match the machine's current stage, otherwise 409 "already_moved"
 *   (two phones / double tap). The machine row is locked for the duration.
 * - Forward one active stage: ADMIN or SHOP_FLOOR. Anything else (skip, go back): ADMIN with a note.
 */
export async function moveStage(actor: SessionUser | null, input: MoveInput) {
  const user = requireRole(actor, "ADMIN", "SHOP_FLOOR");
  const note = input.note?.trim() || null;

  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "machines" WHERE id = ${input.machineId} FOR UPDATE`;
    const machine = await tx.machine.findUnique({ where: { id: input.machineId }, include: { currentStage: true } });
    if (!machine) throw new NotFoundError();
    const parentOrder = await tx.order.findUniqueOrThrow({ where: { id: machine.orderId }, select: { status: true } });
    if (parentOrder.status === "CANCELLED") throw new ValidationError("order_cancelled", "This order is cancelled");
    if (machine.currentStageId !== input.expectedFromStageId) {
      throw new ConflictError("already_moved", "This machine was already moved");
    }

    const stages = await tx.stage.findMany({ orderBy: { sequence: "asc" } });
    const to = stages.find((s) => s.id === input.toStageId);
    if (!to) throw new ValidationError("stage_not_found");
    if (!to.active) throw new ValidationError("stage_inactive", "That stage is switched off");
    if (to.id === machine.currentStageId) throw new ValidationError("same_stage", "The machine is already at that stage");

    const isNext = nextActiveStage(stages, machine.currentStage)?.id === to.id;
    if (!isNext) {
      if (user.role !== "ADMIN") throw new AuthError(403);
      if (!note) throw new ValidationError("note_required", "Say why when skipping or going back");
    }

    const dispatched = stages.find((s) => s.kind === "DISPATCHED")!;
    const delivered = stages.find((s) => s.kind === "DELIVERED")!;
    const now = new Date();
    const pastDispatch = to.sequence >= dispatched.sequence;
    const pastDelivery = to.sequence >= delivered.sequence;

    const updated = await tx.machine.update({
      where: { id: machine.id },
      data: {
        currentStageId: to.id,
        dispatchedAt: pastDispatch ? (machine.dispatchedAt ?? now) : null,
        deliveredAt: pastDelivery ? (machine.deliveredAt ?? now) : null,
      },
    });
    await tx.stageEvent.create({ data: { machineId: machine.id, fromStageId: machine.currentStageId, toStageId: to.id, userId: user.id, note } });
    await audit(tx, {
      userId: user.id, action: "move_stage", entity: "machine", entityId: machine.id,
      before: { stage: machine.currentStage.name }, after: { stage: to.name, note },
    });

    // Order completes when every machine is delivered; reopens if one is moved back.
    // Lock the order row so simultaneous moves of sibling machines decide the status one at a time
    // (otherwise each sees the other as "not delivered" and the order stays OPEN).
    await tx.$queryRaw`SELECT id FROM "orders" WHERE id = ${machine.orderId} FOR UPDATE`;
    const order = await tx.order.findUniqueOrThrow({ where: { id: machine.orderId } });
    if (order.status !== "CANCELLED") {
      const notDelivered = await tx.machine.count({ where: { orderId: order.id, deliveredAt: null } });
      const status = notDelivered === 0 ? "COMPLETED" : "OPEN";
      if (status !== order.status) await tx.order.update({ where: { id: order.id }, data: { status } });
    }
    return updated;
  });
}

const StageRow = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(1).max(60),
  sequence: z.coerce.number().int().min(1).max(100000),
  active: z.boolean(),
});
export type StageRowInput = z.input<typeof StageRow>;

/** Rename, reorder, switch on/off and add stages. Stages are never deleted (history refers to them). */
export async function updateStages(actor: SessionUser | null, rows: StageRowInput[]) {
  const admin = requireRole(actor, "ADMIN");
  const data = z.array(StageRow).min(2).parse(rows);

  const names = data.map((r) => r.name.toLowerCase());
  if (new Set(names).size !== names.length) throw new ValidationError("duplicate_name", "Two stages have the same name");
  const seqs = data.map((r) => r.sequence);
  if (new Set(seqs).size !== seqs.length) throw new ValidationError("duplicate_sequence", "Two stages have the same position");

  return prisma.$transaction(async (tx) => {
    const existing = await tx.stage.findMany();
    const byId = new Map(existing.map((s) => [s.id, s]));
    for (const s of existing) {
      if (!data.some((r) => r.id === s.id)) throw new ValidationError("stage_missing", `Stage "${s.name}" cannot be removed; switch it off instead`);
    }
    const kindOf = (r: (typeof data)[number]) => (r.id ? byId.get(r.id)?.kind : "NORMAL");
    for (const r of data) {
      if (r.id && !byId.has(r.id)) throw new ValidationError("stage_not_found");
      if (kindOf(r) !== "NORMAL" && !r.active) throw new ValidationError("protected_stage", "Dispatched and Delivered cannot be switched off");
    }
    const seqOfKind = (k: string) => data.find((r) => kindOf(r) === k)!.sequence;
    if (seqOfKind("DISPATCHED") >= seqOfKind("DELIVERED")) throw new ValidationError("dispatch_order", "Dispatched must come before Delivered");
    if (!data.some((r) => r.active && r.sequence < seqOfKind("DISPATCHED"))) throw new ValidationError("no_start_stage", "At least one active stage must come before Dispatched");

    // Two passes so the unique (sequence) and (name) indexes never collide mid-update.
    for (const s of existing) await tx.stage.update({ where: { id: s.id }, data: { sequence: -s.sequence - 1_000_000, name: `__tmp_${s.id}` } });
    for (const r of data) {
      if (r.id) await tx.stage.update({ where: { id: r.id }, data: { name: r.name, sequence: r.sequence, active: r.active } });
      else await tx.stage.create({ data: { name: r.name, sequence: r.sequence, active: r.active, kind: "NORMAL" } });
    }
    await audit(tx, { userId: admin.id, action: "update", entity: "stages", entityId: "all", before: existing.map(({ name, sequence, active }) => ({ name, sequence, active })), after: data });
    return tx.stage.findMany({ orderBy: { sequence: "asc" } });
  });
}
