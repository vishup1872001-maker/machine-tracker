import { describe, it, expect, beforeEach } from "vitest";
import { prisma } from "@/server/db";
import { createModel, updateModel, listModels } from "@/server/models/models.service";
import { resetDb } from "../helpers/db";
import { makeUser } from "../helpers/factories";

describe("machine models", () => {
  beforeEach(resetDb);

  it("creates a model; code stored upper-case", async () => {
    const admin = await makeUser("ADMIN");
    const m = await createModel(admin, { code: "m-200", name: "Mixer 200", standardBuildDays: 30 });
    expect(m.code).toBe("M-200");
  });

  it('duplicate model code "m-200" vs "M-200" rejected', async () => {
    const admin = await makeUser("ADMIN");
    await createModel(admin, { code: "M-200", name: "A", standardBuildDays: 30 });
    await expect(createModel(admin, { code: "m-200", name: "B", standardBuildDays: 30 })).rejects.toMatchObject({ code: "code_taken" });
  });

  it("standardBuildDays 0 rejected (1–365 allowed)", async () => {
    const admin = await makeUser("ADMIN");
    await expect(createModel(admin, { code: "X", name: "X", standardBuildDays: 0 })).rejects.toThrow();
    await expect(createModel(admin, { code: "Y", name: "Y", standardBuildDays: 366 })).rejects.toThrow();
    await expect(createModel(admin, { code: "Z", name: "Z", standardBuildDays: 365 })).resolves.toBeTruthy();
  });

  it("listModels activeOnly hides inactive; writes are audited; STORE cannot create", async () => {
    const admin = await makeUser("ADMIN");
    const m = await createModel(admin, { code: "A", name: "A", standardBuildDays: 10 });
    await updateModel(admin, m.id, { code: "A", name: "A", standardBuildDays: 10, active: false });
    expect(await listModels(admin, { activeOnly: true })).toHaveLength(0);
    expect(await listModels(admin, {})).toHaveLength(1);
    expect(await prisma.auditLog.count({ where: { entity: "machine_model" } })).toBe(2);
    await expect(createModel(await makeUser("STORE"), { code: "B", name: "B", standardBuildDays: 1 })).rejects.toMatchObject({ status: 403 });
  });
});
