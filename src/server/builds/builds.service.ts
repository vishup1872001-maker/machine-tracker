import { Prisma, type BuildStatus } from "@/generated/prisma/client";
import { prisma } from "@/server/db";
import { audit } from "@/server/audit/audit";
import { requireRole } from "@/server/auth/guard";
import type { SessionUser } from "@/server/auth/session";
import { NotFoundError, ValidationError } from "@/server/errors";
import { nextBuildNo } from "@/server/numbering/numbering";
import { assertQtyForUnit, parseQty } from "@/server/stock/units";
import { assertMachineOpen, assertPerson, lockMaterials, onHand, record } from "@/server/stock/stock.service";
import { formatQty } from "@/lib/format";

type Tx = Prisma.TransactionClient;
type Decimal = Prisma.Decimal;
const Dec = Prisma.Decimal;

function wholeQty(s: string, max = 100): number {
  const q = parseQty(s);
  if (!q.isInteger() || q.lt(1) || q.gt(max)) throw new ValidationError("bad_quantity", `Enter a whole number from 1 to ${max}`);
  return q.toNumber();
}

/** Start: issues all components for `qty` units to the build at once — or nothing, listing every shortage (design §15.3). */
export async function startBuild(actor: SessionUser | null, input: { materialId: string; qty: string; personId: string; note?: string | null }) {
  const user = requireRole(actor, "ADMIN", "STORE");
  const qty = wholeQty(input.qty);
  return prisma.$transaction(async (tx) => {
    // Item row first (same lock a release of its parts list takes), then its current list, then the parts.
    await tx.$queryRaw`SELECT id FROM "materials" WHERE id = ${input.materialId} FOR UPDATE`;
    const item = await tx.material.findUnique({ where: { id: input.materialId } });
    if (!item) throw new NotFoundError();
    if (item.kind !== "MADE") throw new ValidationError("not_made", "Only in-house items can be built");
    const version = await tx.bomVersion.findFirst({ where: { materialId: item.id, status: "CURRENT" }, include: { lines: { include: { material: true } } } });
    if (!version || version.lines.length === 0) throw new ValidationError("no_parts_list", "Give this item a parts list first");
    await lockMaterials(tx, version.lines.map((l) => l.materialId));
    const personId = await assertPerson(tx, input.personId, true);
    const needs = version.lines.map((l) => ({ line: l, need: new Dec(l.qty).mul(qty) }));
    const short: string[] = [];
    for (const n of needs) {
      const have = await onHand(n.line.materialId, tx);
      if (have.lt(n.need)) short.push(`${n.line.material.partNo} ${n.line.material.name}: need ${formatQty(n.need.toString())} ${n.line.material.stockUnit}, have ${formatQty(have.toString())} ${n.line.material.stockUnit}`);
    }
    if (short.length) throw new ValidationError("shortage", `Not enough stock — ${short.join("; ")}`);
    const job = await tx.buildJob.create({
      data: { jobNo: await nextBuildNo(tx), materialId: item.id, bomVersionId: version.id, qty, personId: personId!, userId: user.id, note: input.note?.trim() || null },
    });
    for (const n of needs) {
      await record(tx, user, { materialId: n.line.materialId, type: "ISSUE", qty: n.need.neg(), buildJobId: job.id, personId, reason: `Build ${job.jobNo}` });
    }
    await audit(tx, { userId: user.id, action: "create", entity: "build_job", entityId: job.id, after: { jobNo: job.jobNo, item: item.partNo, qty } });
    return job;
  });
}

async function netToBuild(tx: Tx, buildJobId: string, materialId: string): Promise<Decimal> {
  const r = await tx.stockMovement.aggregate({ where: { buildJobId, materialId, type: { in: ["ISSUE", "RETURN"] } }, _sum: { qty: true } });
  return new Dec(r._sum.qty ?? 0).neg();
}

export async function returnFromBuild(actor: SessionUser | null, input: { buildJobId: string; materialId: string; qty: string; personId: string }) {
  const user = requireRole(actor, "ADMIN", "STORE");
  return prisma.$transaction(async (tx) => {
    const job = await tx.buildJob.findUnique({ where: { id: input.buildJobId } });
    if (!job) throw new NotFoundError();
    await lockMaterials(tx, [input.materialId]);
    const m = await tx.material.findUniqueOrThrow({ where: { id: input.materialId } });
    const qty = parseQty(input.qty);
    assertQtyForUnit(qty, m.stockUnit as never);
    const personId = await assertPerson(tx, input.personId, true);
    const issued = await netToBuild(tx, job.id, m.id);
    if (issued.lt(qty)) throw new ValidationError("return_exceeds_issued", `Only ${formatQty(issued.toString())} ${m.stockUnit} was issued to ${job.jobNo}`);
    return record(tx, user, { materialId: m.id, type: "RETURN", qty, buildJobId: job.id, personId, reason: `Leftover from ${job.jobNo}` });
  });
}

/** Finished units go into stock; optionally straight on to a machine (taken by required). */
export async function finishBuild(actor: SessionUser | null, input: { buildJobId: string; qty: string; machineId?: string | null; personId?: string | null }) {
  const user = requireRole(actor, "ADMIN", "STORE");
  const qty = wholeQty(input.qty);
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "build_jobs" WHERE id = ${input.buildJobId} FOR UPDATE`;
    const job = await tx.buildJob.findUnique({ where: { id: input.buildJobId } });
    if (!job) throw new NotFoundError();
    if (job.status !== "OPEN") throw new ValidationError("build_closed", "This build is already closed");
    if (qty > job.qty - job.finishedQty) throw new ValidationError("finish_exceeds", `Only ${job.qty - job.finishedQty} left to finish in ${job.jobNo}`);
    await lockMaterials(tx, [job.materialId]);
    let personId: string | null = null;
    if (input.machineId) {
      personId = await assertPerson(tx, input.personId, true);
      await assertMachineOpen(tx, input.machineId);
    }
    await record(tx, user, { materialId: job.materialId, type: "BUILT", qty: new Dec(qty), buildJobId: job.id, reason: `Finished ${job.jobNo}` });
    if (input.machineId) {
      await record(tx, user, { materialId: job.materialId, type: "ISSUE", qty: new Dec(-qty), machineId: input.machineId, personId, reason: `From ${job.jobNo}` });
    }
    const finishedQty = job.finishedQty + qty;
    const done = finishedQty === job.qty;
    const updated = await tx.buildJob.update({ where: { id: job.id }, data: { finishedQty, ...(done ? { status: "DONE", closedAt: new Date() } : {}) } });
    await audit(tx, { userId: user.id, action: "update", entity: "build_job", entityId: job.id, after: { finished: qty, total: finishedQty, toMachine: input.machineId ?? null } });
    return updated;
  });
}

export async function cancelBuild(actor: SessionUser | null, input: { buildJobId: string; reason: string }) {
  const admin = requireRole(actor, "ADMIN");
  const reason = input.reason.trim();
  if (!reason) throw new ValidationError("reason_required", "Say why the build is cancelled");
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "build_jobs" WHERE id = ${input.buildJobId} FOR UPDATE`;
    const job = await tx.buildJob.findUnique({ where: { id: input.buildJobId } });
    if (!job) throw new NotFoundError();
    if (job.status !== "OPEN") throw new ValidationError("build_closed", "This build is already closed");
    const c = await tx.buildJob.update({ where: { id: job.id }, data: { status: "CANCELLED", closedAt: new Date(), note: [job.note, `Cancelled: ${reason}`].filter(Boolean).join(" — ") } });
    await audit(tx, { userId: admin.id, action: "update", entity: "build_job", entityId: job.id, after: { cancelled: reason } });
    return c;
  });
}

export async function listBuilds(actor: SessionUser | null, opts: { status?: BuildStatus; materialId?: string }) {
  requireRole(actor, "ADMIN", "STORE", "SHOP_FLOOR");
  const rows = await prisma.buildJob.findMany({
    where: { ...(opts.status ? { status: opts.status } : {}), ...(opts.materialId ? { materialId: opts.materialId } : {}) },
    include: { material: { select: { partNo: true, name: true } }, person: { select: { name: true } }, bomVersion: { select: { versionNo: true } } },
    orderBy: { startedAt: "desc" }, take: 200,
  });
  return rows.map((b) => ({
    id: b.id, jobNo: b.jobNo, materialId: b.materialId, partNo: b.material.partNo, name: b.material.name, qty: b.qty, finishedQty: b.finishedQty,
    status: b.status, personName: b.person.name, versionNo: b.bomVersion.versionNo, startedAt: b.startedAt.toISOString(), closedAt: b.closedAt?.toISOString() ?? null, note: b.note,
  }));
}

export async function getBuild(actor: SessionUser | null, id: string) {
  requireRole(actor, "ADMIN", "STORE", "SHOP_FLOOR");
  const [b] = (await listBuildsById(id));
  if (!b) throw new NotFoundError();
  const job = await prisma.buildJob.findUniqueOrThrow({ where: { id }, include: { bomVersion: { include: { lines: { include: { material: true } } } } } });
  const components = [];
  for (const l of job.bomVersion.lines) {
    const issued = await netToBuild(prisma, id, l.materialId);
    components.push({ materialId: l.materialId, partNo: l.material.partNo, name: l.material.name, unit: l.material.stockUnit, planned: new Dec(l.qty).mul(job.qty).toString(), issued: issued.toString() });
  }
  return { ...b, components: components.sort((a, c) => a.partNo.localeCompare(c.partNo)) };
}

async function listBuildsById(id: string) {
  const b = await prisma.buildJob.findUnique({ where: { id }, include: { material: { select: { partNo: true, name: true, stockUnit: true } }, person: { select: { name: true } }, bomVersion: { select: { versionNo: true } } } });
  return b ? [{
    id: b.id, jobNo: b.jobNo, materialId: b.materialId, partNo: b.material.partNo, name: b.material.name, unit: b.material.stockUnit, qty: b.qty, finishedQty: b.finishedQty,
    status: b.status, personName: b.person.name, versionNo: b.bomVersion.versionNo, startedAt: b.startedAt.toISOString(), closedAt: b.closedAt?.toISOString() ?? null, note: b.note,
  }] : [];
}
