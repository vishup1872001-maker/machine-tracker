import { describe, it, expect, beforeEach } from "vitest";
import { prisma } from "@/server/db";
import { createPerson, updatePerson, listPeople } from "@/server/people/people.service";
import { createUser } from "@/server/auth/users";
import { resetDb } from "../helpers/db";
import { makeUser } from "../helpers/factories";

describe("people", () => {
  beforeEach(resetDb);

  it("admin adds, renames and switches off people; activeOnly hides switched-off", async () => {
    const admin = await makeUser("ADMIN");
    const p = await createPerson(admin, { name: "Ramesh", team: "Assembly" });
    await updatePerson(admin, p.id, { name: "Ramesh K", team: "Assembly", active: false });
    expect((await listPeople(admin, {})).find((x) => x.id === p.id)).toMatchObject({ name: "Ramesh K", active: false });
    expect((await listPeople(admin, { activeOnly: true })).some((x) => x.id === p.id)).toBe(false);
    expect(await prisma.auditLog.count({ where: { entity: "person" } })).toBe(2);
  });

  it("creating a login user also creates their person", async () => {
    const admin = await makeUser("ADMIN");
    const u = await createUser(admin, { name: "Sita", username: "sita", role: "STORE", secret: "1234" });
    expect(await prisma.person.findUnique({ where: { userId: u.id } })).toMatchObject({ name: "Sita", active: true });
  });

  it("store can read the list but not add people; blank name rejected", async () => {
    const store = await makeUser("STORE");
    await expect(createPerson(store, { name: "X" })).rejects.toMatchObject({ status: 403 });
    expect(Array.isArray(await listPeople(store, { activeOnly: true }))).toBe(true);
    await expect(createPerson(await makeUser("ADMIN"), { name: "  " })).rejects.toThrow();
  });
});
