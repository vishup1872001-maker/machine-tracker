import { describe, it, expect, beforeEach } from "vitest";
import { prisma } from "@/server/db";
import { startBuild, finishBuild, returnFromBuild, cancelBuild, getBuild, listBuilds } from "@/server/builds/builds.service";
import { createDraft, setLine } from "@/server/bom/bom.service";
import { releaseVersion } from "@/server/bom/release.service";
import { receiveStock, onHand, issuedToMachine, reverseMovement } from "@/server/stock/stock.service";
import { resetDb } from "../helpers/db";
import { makeUser, makeOrderWithMachines, makeMaterial, makeMadeItem, makePerson } from "../helpers/factories";

async function setup() {
  const { admin, machineIds } = await makeOrderWithMachines(2);
  const store = await makeUser("STORE");
  const suresh = await makePerson("Suresh");
  const channel = await makeMaterial({ partNo: "CH-100", name: "MS channel 100x50", stockUnit: "m", purchaseUnit: null, purchaseFactor: null });
  const bolt = await makeMaterial({ partNo: "BLT-M16", name: "Bolt M16", stockUnit: "pcs", purchaseUnit: null, purchaseFactor: null });
  const frame = await makeMadeItem("BF-200", 3);
  const v = await createDraft(admin, { materialId: frame.id });
  await setLine(admin, v.id, { materialId: channel.id, qty: "14" });
  await setLine(admin, v.id, { materialId: bolt.id, qty: "24" });
  await releaseVersion(admin, v.id);
  return { admin, store, suresh, channel, bolt, frame, machineIds };
}
const stock = async (id: string) => (await onHand(id)).toString();

describe("frame builds", () => {
  beforeEach(resetDb);

  it("start issues every component × qty to the build, with who took it", async () => {
    const { store, suresh, channel, bolt, frame } = await setup();
    await receiveStock(store, { materialId: channel.id, qty: "30", unit: "m" });
    await receiveStock(store, { materialId: bolt.id, qty: "50", unit: "pcs" });
    const b = await startBuild(store, { materialId: frame.id, qty: "2", personId: suresh.id });
    expect(b).toMatchObject({ jobNo: "B-0001", qty: 2, status: "OPEN" });
    expect(await stock(channel.id)).toBe("2");
    expect(await stock(bolt.id)).toBe("2");
    const g = await getBuild(store, b.id);
    expect(g.components.map((c) => [c.partNo, c.issued, c.planned])).toEqual([["BLT-M16", "48", "48"], ["CH-100", "28", "28"]]);
    expect(await prisma.stockMovement.count({ where: { buildJobId: b.id, personId: suresh.id } })).toBe(2);
  });

  it("one short component: nothing issued, every shortage listed", async () => {
    const { store, suresh, channel, bolt, frame } = await setup();
    await receiveStock(store, { materialId: channel.id, qty: "10", unit: "m" });
    await receiveStock(store, { materialId: bolt.id, qty: "20", unit: "pcs" });
    const err = await startBuild(store, { materialId: frame.id, qty: "2", personId: suresh.id }).catch((e) => e);
    expect(err).toMatchObject({ code: "shortage" });
    expect(err.message).toContain("CH-100");
    expect(err.message).toContain("need 28 m, have 10 m");
    expect(err.message).toContain("need 48 pcs, have 20 pcs");
    expect(await stock(channel.id)).toBe("10");
    expect(await prisma.buildJob.count()).toBe(0);
  });

  it("finish part, then the rest; frames go into stock; build closes", async () => {
    const { store, suresh, channel, bolt, frame } = await setup();
    await receiveStock(store, { materialId: channel.id, qty: "28", unit: "m" });
    await receiveStock(store, { materialId: bolt.id, qty: "48", unit: "pcs" });
    const b = await startBuild(store, { materialId: frame.id, qty: "2", personId: suresh.id });
    await finishBuild(store, { buildJobId: b.id, qty: "1" });
    expect((await prisma.buildJob.findUniqueOrThrow({ where: { id: b.id } })).status).toBe("OPEN");
    await expect(finishBuild(store, { buildJobId: b.id, qty: "2" })).rejects.toMatchObject({ code: "finish_exceeds" });
    await finishBuild(store, { buildJobId: b.id, qty: "1" });
    const done = await prisma.buildJob.findUniqueOrThrow({ where: { id: b.id } });
    expect(done).toMatchObject({ status: "DONE", finishedQty: 2 });
    expect(await stock(frame.id)).toBe("2");
    await expect(finishBuild(store, { buildJobId: b.id, qty: "1" })).rejects.toMatchObject({ code: "build_closed" });
  });

  it("finish-and-issue moves the frame straight to a machine with taken-by", async () => {
    const { store, suresh, channel, bolt, frame, machineIds: [m1] } = await setup();
    await receiveStock(store, { materialId: channel.id, qty: "14", unit: "m" });
    await receiveStock(store, { materialId: bolt.id, qty: "24", unit: "pcs" });
    const b = await startBuild(store, { materialId: frame.id, qty: "1", personId: suresh.id });
    await expect(finishBuild(store, { buildJobId: b.id, qty: "1", machineId: m1 })).rejects.toMatchObject({ code: "person_required" });
    await finishBuild(store, { buildJobId: b.id, qty: "1", machineId: m1, personId: suresh.id });
    expect(await stock(frame.id)).toBe("0");
    expect(await issuedToMachine(m1)).toEqual([expect.objectContaining({ partNo: "BF-200", qty: "1" })]);
  });

  it("leftovers return to stock, never more than was issued to the build", async () => {
    const { store, suresh, channel, bolt, frame } = await setup();
    await receiveStock(store, { materialId: channel.id, qty: "14", unit: "m" });
    await receiveStock(store, { materialId: bolt.id, qty: "24", unit: "pcs" });
    const b = await startBuild(store, { materialId: frame.id, qty: "1", personId: suresh.id });
    await returnFromBuild(store, { buildJobId: b.id, materialId: channel.id, qty: "1.5", personId: suresh.id });
    expect(await stock(channel.id)).toBe("1.5");
    await expect(returnFromBuild(store, { buildJobId: b.id, materialId: channel.id, qty: "13", personId: suresh.id })).rejects.toMatchObject({ code: "return_exceeds_issued" });
  });

  it("two builds competing for the same steel never go negative", async () => {
    const { store, suresh, channel, bolt, frame } = await setup();
    await receiveStock(store, { materialId: channel.id, qty: "14", unit: "m" });
    await receiveStock(store, { materialId: bolt.id, qty: "48", unit: "pcs" });
    const r = await Promise.allSettled([1, 2, 3].map(() => startBuild(store, { materialId: frame.id, qty: "1", personId: suresh.id })));
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect(await stock(channel.id)).toBe("0");
  });

  it("permissions and checks: shop floor 403; not an in-house item; no parts list; person required; cancel needs admin and reason", async () => {
    const { admin, store, suresh, channel, frame } = await setup();
    await expect(startBuild(await makeUser("SHOP_FLOOR"), { materialId: frame.id, qty: "1", personId: suresh.id })).rejects.toMatchObject({ status: 403 });
    await expect(startBuild(store, { materialId: channel.id, qty: "1", personId: suresh.id })).rejects.toMatchObject({ code: "not_made" });
    const bare = await makeMadeItem("BF-999");
    await expect(startBuild(store, { materialId: bare.id, qty: "1", personId: suresh.id })).rejects.toMatchObject({ code: "no_parts_list" });
    await expect(startBuild(store, { materialId: frame.id, qty: "1", personId: "" })).rejects.toMatchObject({ code: "person_required" });
    await receiveStock(store, { materialId: channel.id, qty: "14", unit: "m" });
    await prisma.stockMovement.create({ data: { materialId: (await prisma.material.findUniqueOrThrow({ where: { partNo: "BLT-M16" } })).id, qty: "24", type: "RECEIPT", userId: admin.id } });
    const b = await startBuild(store, { materialId: frame.id, qty: "1", personId: suresh.id });
    await expect(cancelBuild(store, { buildJobId: b.id, reason: "x" })).rejects.toMatchObject({ status: 403 });
    await expect(cancelBuild(admin, { buildJobId: b.id, reason: " " })).rejects.toMatchObject({ code: "reason_required" });
    await cancelBuild(admin, { buildJobId: b.id, reason: "Drawing wrong" });
    expect((await listBuilds(admin, { status: "CANCELLED" })).map((x) => x.jobNo)).toEqual(["B-0001"]);
  });

  it("build movements can't be reversed (return leftovers or cancel instead)", async () => {
    const { admin, store, suresh, channel, bolt, frame } = await setup();
    await receiveStock(store, { materialId: channel.id, qty: "14", unit: "m" });
    await receiveStock(store, { materialId: bolt.id, qty: "24", unit: "pcs" });
    const b = await startBuild(store, { materialId: frame.id, qty: "1", personId: suresh.id });
    await finishBuild(store, { buildJobId: b.id, qty: "1" });
    for (const mv of await prisma.stockMovement.findMany({ where: { buildJobId: b.id } })) {
      await expect(reverseMovement(admin, { movementId: mv.id, reason: "test" })).rejects.toMatchObject({ code: "build_movement" });
    }
  });
});
