import { describe, it, expect, beforeEach } from "vitest";
import { prisma } from "@/server/db";
import { moveStage, listStages, updateStages } from "@/server/machines/stages.service";
import { resetDb } from "../helpers/db";
import { makeUser, makeOrderWithMachines, stageByName } from "../helpers/factories";

async function moveTo(user: Awaited<ReturnType<typeof makeUser>>, machineId: string, name: string, note?: string) {
  const m = await prisma.machine.findUniqueOrThrow({ where: { id: machineId } });
  return moveStage(user, { machineId, expectedFromStageId: m.currentStageId, toStageId: (await stageByName(name)).id, note });
}

/** Walks a machine forward one stage at a time up to `name` (as admin). */
async function walkTo(admin: Awaited<ReturnType<typeof makeUser>>, machineId: string, name: string) {
  const target = await stageByName(name);
  for (;;) {
    const m = await prisma.machine.findUniqueOrThrow({ where: { id: machineId }, include: { currentStage: true } });
    if (m.currentStage.sequence >= target.sequence) return;
    const next = await prisma.stage.findFirstOrThrow({ where: { active: true, sequence: { gt: m.currentStage.sequence } }, orderBy: { sequence: "asc" } });
    await moveStage(admin, { machineId, expectedFromStageId: m.currentStageId, toStageId: next.id });
  }
}

describe("moveStage", () => {
  beforeEach(resetDb);

  it("shop floor moves to next stage; event written and audited", async () => {
    const { machineIds: [id] } = await makeOrderWithMachines();
    const floor = await makeUser("SHOP_FLOOR");
    const m = await moveTo(floor, id, "Design");
    expect(m.currentStageId).toBe((await stageByName("Design")).id);
    expect(await prisma.stageEvent.count({ where: { machineId: id } })).toBe(2);
    expect(await prisma.auditLog.count({ where: { action: "move_stage", entityId: id } })).toBe(1);
  });

  it("rejects stale move (second move with the same expected stage → 409, one event)", async () => {
    const { machineIds: [id] } = await makeOrderWithMachines();
    const floor = await makeUser("SHOP_FLOOR");
    const from = (await prisma.machine.findUniqueOrThrow({ where: { id } })).currentStageId;
    const to = (await stageByName("Design")).id;
    const results = await Promise.allSettled([
      moveStage(floor, { machineId: id, expectedFromStageId: from, toStageId: to }),
      moveStage(floor, { machineId: id, expectedFromStageId: from, toStageId: to }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
    expect(rejected.reason).toMatchObject({ status: 409, code: "already_moved" });
    expect(await prisma.stageEvent.count({ where: { machineId: id, toStageId: to } })).toBe(1);
  });

  it("shop floor cannot skip a stage (403); store cannot move at all (403)", async () => {
    const { machineIds: [id] } = await makeOrderWithMachines();
    await expect(moveTo(await makeUser("SHOP_FLOOR"), id, "Fabrication")).rejects.toMatchObject({ status: 403 });
    await expect(moveTo(await makeUser("STORE"), id, "Design")).rejects.toMatchObject({ status: 403 });
  });

  it("admin back-move or skip without note rejected; with note allowed", async () => {
    const { admin, machineIds: [id] } = await makeOrderWithMachines();
    await expect(moveTo(admin, id, "Assembly")).rejects.toMatchObject({ code: "note_required" });
    await moveTo(admin, id, "Assembly", "Fabrication done by vendor");
    await expect(moveTo(admin, id, "Design")).rejects.toMatchObject({ code: "note_required" });
    await moveTo(admin, id, "Design", "Drawing change");
    expect((await prisma.stageEvent.findFirstOrThrow({ where: { machineId: id }, orderBy: { at: "desc" } })).note).toBe("Drawing change");
  });

  it("dispatch sets dispatchedAt once; moving back before Dispatched clears it", async () => {
    const { admin, machineIds: [id] } = await makeOrderWithMachines();
    await walkTo(admin, id, "Dispatched");
    const first = (await prisma.machine.findUniqueOrThrow({ where: { id } })).dispatchedAt;
    expect(first).not.toBeNull();
    await moveTo(admin, id, "Ready for dispatch", "Truck cancelled");
    expect((await prisma.machine.findUniqueOrThrow({ where: { id } })).dispatchedAt).toBeNull();
  });

  it("last machine delivered completes order; moving one back reopens it", async () => {
    const { admin, order, machineIds: [a, b] } = await makeOrderWithMachines(2);
    await walkTo(admin, a, "Delivered");
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe("OPEN");
    await walkTo(admin, b, "Delivered");
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe("COMPLETED");
    const mb = await prisma.machine.findUniqueOrThrow({ where: { id: b } });
    expect(mb.deliveredAt).not.toBeNull();
    await moveTo(admin, b, "Dispatched", "Delivered by mistake");
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe("OPEN");
  });

  it("last machines delivered at the same moment still complete the order (10 runs)", async () => {
    for (let run = 0; run < 10; run++) {
      await resetDb();
      const { admin, order, machineIds } = await makeOrderWithMachines(5);
      const from = (await stageByName("Dispatched")).id;
      const delivered = (await stageByName("Delivered")).id;
      await prisma.machine.updateMany({ where: { id: { in: machineIds } }, data: { currentStageId: from, dispatchedAt: new Date() } });
      await Promise.all(machineIds.map((machineId) => moveStage(admin, { machineId, expectedFromStageId: from, toStageId: delivered })));
      expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe("COMPLETED");
    }
  });

  it('inactive stage is skipped by "next"', async () => {
    const { machineIds: [id] } = await makeOrderWithMachines();
    await prisma.stage.update({ where: { name: "Design" }, data: { active: false } });
    const floor = await makeUser("SHOP_FLOOR");
    await expect(moveTo(floor, id, "Design")).rejects.toThrow();
    const m = await moveTo(floor, id, "Material procurement");
    expect(m.currentStageId).toBe((await stageByName("Material procurement")).id);
  });

  it("no next stage after the last one", async () => {
    const { admin, machineIds: [id] } = await makeOrderWithMachines();
    await walkTo(admin, id, "Warranty");
    const m = await prisma.machine.findUniqueOrThrow({ where: { id } });
    await expect(moveStage(await makeUser("SHOP_FLOOR"), { machineId: id, expectedFromStageId: m.currentStageId, toStageId: m.currentStageId })).rejects.toThrow();
  });
});

describe("stage settings", () => {
  beforeEach(resetDb);

  it("admin renames, reorders and adds stages", async () => {
    await makeOrderWithMachines();
    const admin = await makeUser("ADMIN");
    const stages = await listStages();
    const edited = stages.map((s) => ({ id: s.id, name: s.name === "Design" ? "Design & drawings" : s.name, sequence: s.sequence, active: s.active }));
    edited.push({ id: undefined as unknown as string, name: "Painting", sequence: 55, active: true });
    await updateStages(admin, edited);
    const after = await listStages();
    expect(after.map((s) => s.name)).toContain("Design & drawings");
    expect(after.findIndex((s) => s.name === "Painting")).toBe(after.findIndex((s) => s.name === "Assembly") + 1);
  });

  it("Dispatched/Delivered cannot be deactivated or moved out of order; duplicate names rejected; floor cannot edit", async () => {
    await makeOrderWithMachines();
    const admin = await makeUser("ADMIN");
    const stages = await listStages();
    const base = stages.map((s) => ({ id: s.id, name: s.name, sequence: s.sequence, active: s.active }));
    await expect(updateStages(admin, base.map((s) => (s.name === "Dispatched" ? { ...s, active: false } : s)))).rejects.toMatchObject({ code: "protected_stage" });
    await expect(updateStages(admin, base.map((s) => (s.name === "Delivered" ? { ...s, sequence: 5 } : s)))).rejects.toMatchObject({ code: "dispatch_order" });
    await expect(updateStages(admin, base.map((s) => (s.name === "Design" ? { ...s, name: "Assembly" } : s)))).rejects.toMatchObject({ code: "duplicate_name" });
    await expect(updateStages(await makeUser("SHOP_FLOOR"), base)).rejects.toMatchObject({ status: 403 });
  });
});
