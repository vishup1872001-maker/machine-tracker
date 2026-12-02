import { prisma } from "@/server/db";
import { requireRole } from "@/server/auth/guard";
import type { SessionUser } from "@/server/auth/session";
import { NotFoundError } from "@/server/errors";
import { toDateOnly } from "@/server/dates";
import { nextActiveStage } from "./stages.service";

/** Machines not yet dispatched, in production order (stage, then target date). No money fields. */
export async function listFloorMachines(actor: SessionUser | null) {
  requireRole(actor, "ADMIN", "STORE", "SHOP_FLOOR");
  const stages = await prisma.stage.findMany({ orderBy: { sequence: "asc" } });
  const rows = await prisma.machine.findMany({
    where: { dispatchedAt: null, order: { status: { not: "CANCELLED" } } },
    include: { model: { select: { code: true } }, currentStage: true, order: { select: { orderNo: true, customer: { select: { name: true } } } } },
  });
  return rows
    .sort((a, b) => a.currentStage.sequence - b.currentStage.sequence || a.targetDispatchDate.getTime() - b.targetDispatchDate.getTime())
    .map((m) => ({
      id: m.id,
      serialNo: m.serialNo,
      modelCode: m.model.code,
      customerName: m.order.customer.name,
      orderNo: m.order.orderNo,
      stageId: m.currentStageId,
      stageName: m.currentStage.name,
      nextStage: (() => { const n = nextActiveStage(stages, m.currentStage); return n ? { id: n.id, name: n.name } : null; })(),
      targetDispatchDate: toDateOnly(m.targetDispatchDate),
    }));
}

export async function getFloorMachine(actor: SessionUser | null, id: string) {
  requireRole(actor, "ADMIN", "STORE", "SHOP_FLOOR");
  const m = await prisma.machine.findUnique({
    where: { id },
    include: {
      model: { select: { code: true, name: true } },
      currentStage: true,
      order: { select: { orderNo: true, customer: { select: { name: true } } } },
      stageEvents: { orderBy: { at: "desc" }, take: 30, include: { toStage: { select: { name: true } }, user: { select: { name: true } } } },
    },
  });
  if (!m) throw new NotFoundError();
  const stages = await prisma.stage.findMany({ orderBy: { sequence: "asc" } });
  const next = nextActiveStage(stages, m.currentStage);
  return {
    id: m.id,
    serialNo: m.serialNo,
    model: m.model,
    orderNo: m.order.orderNo,
    customerName: m.order.customer.name,
    currentStage: { id: m.currentStage.id, name: m.currentStage.name },
    nextStage: next ? { id: next.id, name: next.name } : null,
    targetDispatchDate: toDateOnly(m.targetDispatchDate),
    dispatchedAt: m.dispatchedAt?.toISOString() ?? null,
    history: m.stageEvents.map((e) => ({ at: e.at.toISOString(), stageName: e.toStage.name, userName: e.user.name, note: e.note })),
  };
}

export function findMachineBySerial(serial: string) {
  return prisma.machine.findFirst({ where: { serialNo: { equals: serial.trim(), mode: "insensitive" } }, select: { id: true, orderId: true } });
}

/** Machines that can receive parts: not dispatched, order not cancelled. */
export async function listOpenMachines(actor: SessionUser | null) {
  requireRole(actor, "ADMIN", "STORE", "SHOP_FLOOR");
  const rows = await prisma.machine.findMany({
    where: { dispatchedAt: null, order: { status: { not: "CANCELLED" } } },
    select: { id: true, serialNo: true, order: { select: { customer: { select: { name: true } } } } },
    orderBy: { serialNo: "asc" },
  });
  return rows.map((m) => ({ id: m.id, label: `${m.serialNo} — ${m.order.customer.name}` }));
}
