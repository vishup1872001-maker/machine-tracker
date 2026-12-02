/**
 * Forced-interleaving tests: an outside connection holds a lock so two actions overlap in the
 * risky order every time (Phase 3 review, probes P1–P5).
 */
import { describe, it, expect, beforeEach } from "vitest";
import pg from "pg";
import { prisma } from "@/server/db";
import { createDraft, setLine, removeLine, deleteDraft } from "@/server/bom/bom.service";
import { releaseVersion } from "@/server/bom/release.service";
import { startBuild, finishBuild, cancelBuild } from "@/server/builds/builds.service";
import { receiveStock } from "@/server/stock/stock.service";
import { createOrder } from "@/server/orders/orders.service";
import { resetDb } from "../helpers/db";
import { makeUser, makeOrderWithMachines, makePerson, makeCustomer } from "../helpers/factories";

const outside = async () => { const c = new pg.Client({ connectionString: process.env.TEST_DATABASE_URL }); await c.connect(); return c; };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const settle = <T>(p: Promise<T>) => p.then((v) => ({ ok: true as const, v }), (e) => ({ ok: false as const, e }));

describe("races (forced interleavings)", () => {
  beforeEach(resetDb);

  it("deleting a draft while it is being released never deletes a released list", async () => {
    const { admin, machineIds: [m] } = await makeOrderWithMachines(1);
    const model = await prisma.machineModel.findUniqueOrThrow({ where: { code: "M-200" } });
    const a = await prisma.material.create({ data: { partNo: "A", name: "a", stockUnit: "pcs" } });
    const d = await createDraft(admin, { modelId: model.id });
    await setLine(admin, d.id, { materialId: a.id, qty: "1" });
    const o = await outside();
    await o.query("BEGIN");
    await o.query(`SELECT id FROM bom_versions WHERE id = $1 FOR KEY SHARE`, [d.id]);
    const del = settle(deleteDraft(admin, d.id));
    await wait(300);
    const rel = settle(releaseVersion(admin, d.id));
    await wait(500);
    await o.query("COMMIT"); await o.end();
    const [dr, rr] = await Promise.all([del, rel]);
    expect(dr.ok && rr.ok).toBe(false);
    if (rr.ok) {
      expect((await prisma.bomVersion.findUnique({ where: { id: d.id } }))?.status).toBe("CURRENT");
      expect((await prisma.machine.findUniqueOrThrow({ where: { id: m } })).bomVersionId).toBe(d.id);
    }
  });

  it("an order created during a release ends up on the released version", async () => {
    const { admin } = await makeOrderWithMachines(1);
    const model = await prisma.machineModel.findUniqueOrThrow({ where: { code: "M-200" } });
    const a = await prisma.material.create({ data: { partNo: "A", name: "a", stockUnit: "pcs" } });
    const v1 = await createDraft(admin, { modelId: model.id });
    await setLine(admin, v1.id, { materialId: a.id, qty: "1" });
    await releaseVersion(admin, v1.id);
    const v2 = await createDraft(admin, { modelId: model.id });
    await setLine(admin, v2.id, { materialId: a.id, qty: "2" });
    const cust = await makeCustomer("Other");
    const o = await outside();
    await o.query("BEGIN");
    await o.query(`SELECT * FROM counters WHERE key LIKE 'serial:%' FOR UPDATE`);
    const co = settle(createOrder(admin, { customerId: cust.id, orderDate: "2026-12-01", promisedDeliveryDate: "2027-02-15", orderValue: "1", lines: [{ modelId: model.id, qty: 1 }] }));
    await wait(300);
    const rel = settle(releaseVersion(admin, v2.id));
    await wait(300);
    await o.query("COMMIT"); await o.end();
    expect((await co).ok).toBe(true);
    expect((await rel).ok).toBe(true);
    const open = await prisma.machine.findMany({ where: { modelId: model.id, dispatchedAt: null, order: { status: "OPEN" } } });
    expect(open.map((x) => x.bomVersionId)).toEqual(open.map(() => v2.id));
  });

  it("a frame release and a frame build at the same moment both finish (no deadlock)", async () => {
    const { admin } = await makeOrderWithMachines(1);
    const store = await makeUser("STORE");
    const p = await makePerson("Suresh");
    const x = await prisma.material.create({ data: { id: "a-steel", partNo: "X-1", name: "steel", stockUnit: "pcs" } });
    const y = await prisma.material.create({ data: { id: "b-bolt", partNo: "Y-1", name: "bolt", stockUnit: "pcs" } });
    const frame = await prisma.material.create({ data: { id: "z-frame", partNo: "BF", name: "frame", stockUnit: "pcs", kind: "MADE", buildDays: 2 } });
    const v1 = await createDraft(admin, { materialId: frame.id });
    await setLine(admin, v1.id, { materialId: x.id, qty: "1" });
    await setLine(admin, v1.id, { materialId: y.id, qty: "1" });
    await releaseVersion(admin, v1.id);
    await receiveStock(store, { materialId: x.id, qty: "5", unit: "pcs" });
    await receiveStock(store, { materialId: y.id, qty: "5", unit: "pcs" });
    const v2 = await createDraft(admin, { materialId: frame.id });
    await removeLine(admin, v2.id, x.id);
    const o = await outside();
    await o.query("BEGIN");
    await o.query(`SELECT id FROM bom_versions WHERE id = $1 FOR UPDATE`, [v1.id]);
    const rel = settle(releaseVersion(admin, v2.id));
    await wait(300);
    const bld = settle(startBuild(store, { materialId: frame.id, qty: "1", personId: p.id }));
    await wait(300);
    await o.query("COMMIT"); await o.end();
    const [r, b] = await Promise.all([rel, bld]);
    expect(r.ok).toBe(true);
    expect(b.ok).toBe(true);
    // the build ran after the release, so it uses the new version
    expect((await prisma.buildJob.findFirstOrThrow({ include: { bomVersion: true } })).bomVersion.versionNo).toBe(2);
  });

  it("cancelling a build while it is being finished never turns a finished build into cancelled", async () => {
    const { admin } = await makeOrderWithMachines(1);
    const store = await makeUser("STORE");
    const p = await makePerson("Suresh");
    const x = await prisma.material.create({ data: { partNo: "X-1", name: "steel", stockUnit: "pcs" } });
    const frame = await prisma.material.create({ data: { partNo: "BF", name: "frame", stockUnit: "pcs", kind: "MADE", buildDays: 2 } });
    const v1 = await createDraft(admin, { materialId: frame.id });
    await setLine(admin, v1.id, { materialId: x.id, qty: "1" });
    await releaseVersion(admin, v1.id);
    await receiveStock(store, { materialId: x.id, qty: "5", unit: "pcs" });
    const b = await startBuild(store, { materialId: frame.id, qty: "1", personId: p.id });
    const o = await outside();
    await o.query("BEGIN");
    await o.query(`SELECT id FROM materials WHERE id = $1 FOR UPDATE`, [frame.id]);
    const fin = settle(finishBuild(store, { buildJobId: b.id, qty: "1" }));
    await wait(300);
    const can = settle(cancelBuild(admin, { buildJobId: b.id, reason: "oops" }));
    await wait(300);
    await o.query("COMMIT"); await o.end();
    expect((await fin).ok).toBe(true);
    const c = await can;
    expect(c.ok).toBe(false);
    if (!c.ok) expect(c.e).toMatchObject({ code: "build_closed" });
    expect((await prisma.buildJob.findUniqueOrThrow({ where: { id: b.id } })).status).toBe("DONE");
  });
});
