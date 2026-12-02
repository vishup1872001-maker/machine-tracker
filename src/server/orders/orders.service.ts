import { z } from "zod";
import type { OrderStatus, Prisma, Role } from "@/generated/prisma/client";
import { prisma } from "@/server/db";
import { audit } from "@/server/audit/audit";
import { requireRole } from "@/server/auth/guard";
import type { SessionUser } from "@/server/auth/session";
import { NotFoundError, ValidationError } from "@/server/errors";
import { nextOrderNo, nextSerialNo } from "@/server/numbering/numbering";
import { redactOrder } from "@/server/permissions/redact";
import { parseDateOnly, toDateOnly } from "@/server/dates";

const dateOnly = z.string().transform((s, ctx) => {
  try { return parseDateOnly(s); } catch { ctx.addIssue({ code: "custom", message: "Invalid date" }); return z.NEVER; }
});
const money = z.string().trim().regex(/^\d{1,12}(\.\d{1,2})?$/, "Enter an amount like 250000 or 250000.50");

export const OrderInput = z
  .object({
    customerId: z.string().min(1),
    orderDate: dateOnly,
    promisedDeliveryDate: dateOnly,
    orderValue: money,
    advanceReceived: money.optional().default("0"),
    notes: z.string().trim().max(5000).optional().transform((v) => (v ? v : null)),
    lines: z.array(z.object({ modelId: z.string().min(1), qty: z.coerce.number().int().min(1).max(50) })).min(1).max(20),
  })
  .refine((o) => o.promisedDeliveryDate >= o.orderDate, { path: ["promisedDeliveryDate"], message: "Promised date is before order date" });
export type OrderInput = z.input<typeof OrderInput>;

const machineInclude = {
  model: { select: { id: true, code: true, name: true } },
  currentStage: { select: { id: true, name: true, kind: true, sequence: true } },
} satisfies Prisma.MachineInclude;

type MachineRow = Prisma.MachineGetPayload<{ include: typeof machineInclude }>;

function machineDto(m: MachineRow) {
  return {
    id: m.id,
    serialNo: m.serialNo,
    model: m.model,
    currentStage: m.currentStage,
    targetDispatchDate: toDateOnly(m.targetDispatchDate),
    dispatchedAt: m.dispatchedAt?.toISOString() ?? null,
    deliveredAt: m.deliveredAt?.toISOString() ?? null,
  };
}
export type MachineDto = ReturnType<typeof machineDto>;

const orderInclude = {
  customer: { select: { id: true, name: true, company: true, phone: true } },
  machines: { include: machineInclude, orderBy: { serialNo: "asc" } },
} satisfies Prisma.OrderInclude;

function orderDto(o: Prisma.OrderGetPayload<{ include: typeof orderInclude }>, role: Role) {
  return redactOrder(
    {
      id: o.id,
      orderNo: o.orderNo,
      customer: o.customer,
      orderDate: toDateOnly(o.orderDate),
      promisedDeliveryDate: toDateOnly(o.promisedDeliveryDate),
      orderValue: o.orderValue.toString() as string | undefined,
      advanceReceived: o.advanceReceived.toString() as string | undefined,
      status: o.status,
      notes: o.notes,
      machines: o.machines.map(machineDto),
    },
    role,
  );
}
export type OrderWithMachines = ReturnType<typeof orderDto>;

export async function createOrder(actor: SessionUser | null, input: OrderInput): Promise<OrderWithMachines> {
  const admin = requireRole(actor, "ADMIN");
  const data = OrderInput.parse(input);

  return prisma.$transaction(async (tx) => {
    const customer = await tx.customer.findUnique({ where: { id: data.customerId } });
    if (!customer) throw new ValidationError("customer_not_found");
    if (customer.archived) throw new ValidationError("customer_archived", "This customer is archived");

    const firstStage = await tx.stage.findFirst({ where: { active: true }, orderBy: { sequence: "asc" } });
    if (!firstStage) throw new Error("No active stages configured");

    const order = await tx.order.create({
      data: {
        orderNo: await nextOrderNo(tx, data.orderDate),
        customerId: customer.id,
        orderDate: data.orderDate,
        promisedDeliveryDate: data.promisedDeliveryDate,
        orderValue: data.orderValue,
        advanceReceived: data.advanceReceived,
        notes: data.notes,
      },
    });

    for (const line of data.lines) {
      const model = await tx.machineModel.findUnique({ where: { id: line.modelId } });
      if (!model) throw new ValidationError("model_not_found");
      if (!model.active) throw new ValidationError("model_inactive", `Model ${model.code} is inactive`);
      // Holds off a release of this model until this order is saved, so the release switches these machines too.
      await tx.$queryRaw`SELECT id FROM "machine_models" WHERE id = ${model.id} FOR SHARE`;
      const bomVersion = await tx.bomVersion.findFirst({ where: { modelId: model.id, status: "CURRENT" }, select: { id: true } });
      for (let i = 0; i < line.qty; i++) {
        const machine = await tx.machine.create({
          data: {
            serialNo: await nextSerialNo(tx, model.code),
            orderId: order.id,
            modelId: model.id,
            currentStageId: firstStage.id,
            targetDispatchDate: data.promisedDeliveryDate,
            bomVersionId: bomVersion?.id ?? null,
          },
        });
        await tx.stageEvent.create({ data: { machineId: machine.id, fromStageId: null, toStageId: firstStage.id, userId: admin.id } });
      }
    }

    const full = await tx.order.findUniqueOrThrow({ where: { id: order.id }, include: orderInclude });
    await audit(tx, { userId: admin.id, action: "create", entity: "order", entityId: order.id, after: { orderNo: full.orderNo, lines: data.lines } });
    return orderDto(full, admin.role);
  });
}

export async function getOrder(actor: SessionUser | null, id: string): Promise<OrderWithMachines> {
  const user = requireRole(actor, "ADMIN", "STORE", "SHOP_FLOOR");
  const o = await prisma.order.findUnique({ where: { id }, include: orderInclude });
  if (!o) throw new NotFoundError();
  return orderDto(o, user.role);
}

export type OrderSummary = {
  id: string;
  orderNo: string;
  customerName: string;
  orderDate: string;
  promisedDeliveryDate: string;
  status: OrderStatus;
  machineCount: number;
  orderValue?: string;
  advanceReceived?: string;
};

export async function listOrders(actor: SessionUser | null, opts: { status?: OrderStatus; search?: string; customerId?: string }): Promise<OrderSummary[]> {
  const user = requireRole(actor, "ADMIN", "STORE", "SHOP_FLOOR");
  const q = opts.search?.trim();
  const rows = await prisma.order.findMany({
    where: {
      ...(opts.status ? { status: opts.status } : {}),
      ...(opts.customerId ? { customerId: opts.customerId } : {}),
      ...(q
        ? {
            OR: [
              { orderNo: { contains: q, mode: "insensitive" } },
              { customer: { name: { contains: q, mode: "insensitive" } } },
              { customer: { company: { contains: q, mode: "insensitive" } } },
              { machines: { some: { serialNo: { contains: q, mode: "insensitive" } } } },
            ],
          }
        : {}),
    },
    include: { customer: { select: { name: true } }, _count: { select: { machines: true } } },
    orderBy: { orderDate: "desc" },
    take: 500,
  });
  return rows.map((o) =>
    redactOrder(
      {
        id: o.id,
        orderNo: o.orderNo,
        customerName: o.customer.name,
        orderDate: toDateOnly(o.orderDate),
        promisedDeliveryDate: toDateOnly(o.promisedDeliveryDate),
        status: o.status,
        machineCount: o._count.machines,
        orderValue: o.orderValue.toString(),
        advanceReceived: o.advanceReceived.toString(),
      } as OrderSummary,
      user.role,
    ),
  );
}

export async function updateMachineTargetDate(actor: SessionUser | null, machineId: string, date: string) {
  const admin = requireRole(actor, "ADMIN");
  const target = parseDateOnly(date);
  return prisma.$transaction(async (tx) => {
    const before = await tx.machine.findUnique({ where: { id: machineId } });
    if (!before) throw new NotFoundError();
    const m = await tx.machine.update({ where: { id: machineId }, data: { targetDispatchDate: target } });
    await audit(tx, {
      userId: admin.id, action: "update", entity: "machine", entityId: machineId,
      before: { targetDispatchDate: toDateOnly(before.targetDispatchDate) }, after: { targetDispatchDate: date },
    });
    return m;
  });
}

export const OrderEditInput = z
  .object({
    customerId: z.string().min(1),
    orderDate: dateOnly,
    promisedDeliveryDate: dateOnly,
    orderValue: money,
    advanceReceived: money.optional().default("0"),
    notes: z.string().trim().max(5000).optional().transform((v) => (v ? v : null)),
  })
  .refine((o) => o.promisedDeliveryDate >= o.orderDate, { path: ["promisedDeliveryDate"], message: "Promised date is before order date" });
export type OrderEditInput = z.input<typeof OrderEditInput>;

/** Edit an order's customer, dates, money and notes. Machines whose target date followed the old
 *  promised date move with it; machines given their own target keep it. */
export async function updateOrder(actor: SessionUser | null, id: string, input: OrderEditInput) {
  const admin = requireRole(actor, "ADMIN");
  const data = OrderEditInput.parse(input);
  return prisma.$transaction(async (tx) => {
    const before = await tx.order.findUnique({ where: { id } });
    if (!before) throw new NotFoundError();
    if (data.customerId !== before.customerId) {
      const c = await tx.customer.findUnique({ where: { id: data.customerId } });
      if (!c) throw new ValidationError("customer_not_found");
      if (c.archived) throw new ValidationError("customer_archived", "This customer is archived");
    }
    const after = await tx.order.update({ where: { id }, data });
    if (data.promisedDeliveryDate.getTime() !== before.promisedDeliveryDate.getTime()) {
      await tx.machine.updateMany({
        where: { orderId: id, targetDispatchDate: before.promisedDeliveryDate, dispatchedAt: null },
        data: { targetDispatchDate: data.promisedDeliveryDate },
      });
    }
    await audit(tx, { userId: admin.id, action: "update", entity: "order", entityId: id, before, after });
    return after;
  });
}

/** Cancel (or reopen) an order. A reason is required either way and kept in the audit log. */
export async function setOrderCancelled(actor: SessionUser | null, id: string, cancelled: boolean, reason: string) {
  const admin = requireRole(actor, "ADMIN");
  if (!reason.trim()) throw new ValidationError("reason_required", "Give a reason");
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "orders" WHERE id = ${id} FOR UPDATE`;
    const before = await tx.order.findUnique({ where: { id } });
    if (!before) throw new NotFoundError();
    let status: OrderStatus = "CANCELLED";
    if (!cancelled) {
      const notDelivered = await tx.machine.count({ where: { orderId: id, deliveredAt: null } });
      status = notDelivered === 0 ? "COMPLETED" : "OPEN";
    }
    const after = await tx.order.update({ where: { id }, data: { status } });
    await audit(tx, { userId: admin.id, action: "update", entity: "order", entityId: id, before: { status: before.status }, after: { status, reason: reason.trim() } });
    return after;
  });
}
