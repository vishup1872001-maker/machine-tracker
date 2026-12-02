import { describe, it, expect, beforeEach } from "vitest";
import { prisma } from "@/server/db";
import { getDashboard } from "@/server/dashboard/dashboard.service";
import { resetDb } from "../helpers/db";
import { makeUser, makeOrderWithMachines, stageByName } from "../helpers/factories";

const d = (s: string) => new Date(`${s}T00:00:00Z`);
const TODAY = d("2027-02-20");

async function fixture() {
  const { admin, machineIds } = await makeOrderWithMachines(4);
  const assembly = await stageByName("Assembly");
  const delivered = await stageByName("Delivered");
  const [late, dueSoon, later, done] = machineIds;
  await prisma.machine.updateMany({ where: { id: { in: [late, dueSoon, later] } }, data: { currentStageId: assembly.id } });
  await prisma.machine.update({ where: { id: late }, data: { targetDispatchDate: d("2027-02-16") } });
  await prisma.machine.update({ where: { id: dueSoon }, data: { targetDispatchDate: d("2027-02-24") } });
  await prisma.machine.update({ where: { id: later }, data: { targetDispatchDate: d("2027-04-01") } });
  await prisma.machine.update({ where: { id: done }, data: { currentStageId: delivered.id, dispatchedAt: d("2027-02-10"), deliveredAt: d("2027-02-12"), targetDispatchDate: d("2027-02-01") } });
  return { admin, late };
}

describe("getDashboard", () => {
  beforeEach(resetDb);

  it("counts machines per stage up to dispatch; delivered not counted", async () => {
    const { admin } = await fixture();
    const dash = await getDashboard(admin, TODAY);
    expect(dash.perStage.find((s) => s.name === "Assembly")!.count).toBe(3);
    expect(dash.perStage.some((s) => s.name === "Delivered")).toBe(false);
    expect(dash.perStage.some((s) => s.name === "Warranty")).toBe(false);
    expect(dash.perStage[0].name).toBe("Order confirmed");
  });

  it("lists late machines with days late, worst first", async () => {
    const { admin, late } = await fixture();
    const dash = await getDashboard(admin, TODAY);
    expect(dash.late).toHaveLength(1);
    expect(dash.late[0]).toMatchObject({ machineId: late, daysLate: 4, stageName: "Assembly", customerName: "Anil Sharma", targetDispatchDate: "2027-02-16" });
  });

  it("due this week = not dispatched, target within the next 7 days; open orders counted", async () => {
    const { admin } = await fixture();
    const dash = await getDashboard(admin, TODAY);
    expect(dash.dueThisWeek).toBe(1);
    expect(dash.openOrders).toBe(1);
  });

  it("lists active materials below minimum (not at minimum)", async () => {
    const { admin } = await fixture();
    const { makeMaterial } = await import("../helpers/factories");
    const low = await makeMaterial({ partNo: "BRG-6205", stockUnit: "pcs", purchaseUnit: null, purchaseFactor: null, minStock: "10" });
    const atMin = await makeMaterial({ partNo: "BLT-M10", stockUnit: "pcs", purchaseUnit: null, purchaseFactor: null, minStock: "5" });
    await prisma.stockMovement.createMany({ data: [
      { materialId: low.id, qty: "4", type: "RECEIPT", userId: admin.id },
      { materialId: atMin.id, qty: "5", type: "RECEIPT", userId: admin.id },
    ] });
    const dash = await getDashboard(admin, TODAY);
    expect(dash.lowStockCount).toBe(1);
    expect(dash.lowStock).toEqual([expect.objectContaining({ partNo: "BRG-6205", onHand: "4", minStock: "10", stockUnit: "pcs" })]);
  });

  it("ADMIN only", async () => {
    await expect(getDashboard(await makeUser("STORE"), TODAY)).rejects.toMatchObject({ status: 403 });
  });
});
