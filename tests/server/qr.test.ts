import { describe, it, expect, beforeEach } from "vitest";
import { machineQrPayload, qrSvg, binQrPayload } from "@/server/labels/qr";
import { listFloorMachines, getFloorMachine, findMachineBySerial } from "@/server/machines/floor.service";
import { resetDb } from "../helpers/db";
import { makeUser, makeOrderWithMachines, stageByName } from "../helpers/factories";
import { prisma } from "@/server/db";

describe("QR labels", () => {
  it('machineQrPayload("M200-0001") is the app URL for that machine', () => {
    process.env.APP_BASE_URL = "https://app.example.test";
    expect(machineQrPayload("M200-0001")).toBe("https://app.example.test/m/M200-0001");
    process.env.APP_BASE_URL = "https://app.example.test/";
    expect(machineQrPayload("M200-0001")).toBe("https://app.example.test/m/M200-0001");
  });
  it('binQrPayload("BRG-6205") is the app URL for that bin', () => {
    process.env.APP_BASE_URL = "https://app.example.test";
    expect(binQrPayload("BRG-6205")).toBe("https://app.example.test/b/BRG-6205");
    expect(binQrPayload("MS/50X5")).toBe("https://app.example.test/b/MS%2F50X5");
  });
  it("renders an SVG", async () => {
    expect(await qrSvg("https://app.example.test/m/M200-0001")).toMatch(/^<svg[\s\S]*<\/svg>\s*$/);
  });
});

describe("floor machines", () => {
  beforeEach(resetDb);

  it("lists undispatched machines with their next stage; dispatched ones drop off", async () => {
    const { machineIds: [a, b] } = await makeOrderWithMachines(2);
    await prisma.machine.update({ where: { id: a }, data: { currentStageId: (await stageByName("Fabrication")).id } });
    await prisma.machine.update({ where: { id: b }, data: { currentStageId: (await stageByName("Dispatched")).id, dispatchedAt: new Date() } });
    const floor = await makeUser("SHOP_FLOOR");
    const list = await listFloorMachines(floor);
    expect(list.map((m) => m.id)).toEqual([a]);
    expect(list[0]).toMatchObject({ stageName: "Fabrication", nextStage: { name: "Assembly" }, customerName: "Anil Sharma" });
  });

  it("machine detail has history and no order money; serial lookup is case-insensitive", async () => {
    const { machineIds: [a] } = await makeOrderWithMachines(1);
    const floor = await makeUser("SHOP_FLOOR");
    const m = await getFloorMachine(floor, a);
    expect(m.history).toHaveLength(1);
    expect(JSON.stringify(m)).not.toContain("100000");
    expect((await findMachineBySerial("m200-0001"))?.id).toBe(a);
    expect(await findMachineBySerial("NOPE-1")).toBeNull();
  });
});
