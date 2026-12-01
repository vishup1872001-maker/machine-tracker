import { describe, it, expect, beforeEach } from "vitest";
import { prisma } from "@/server/db";
import { resetDb } from "../helpers/db";
import { makeUser } from "../helpers/factories";
import { login, getSessionUser, logout } from "@/server/auth/session";
import { requireRole, AuthError } from "@/server/auth/guard";
import { createUser } from "@/server/auth/users";

const T0 = new Date("2026-12-01T09:00:00Z");
const plus = (ms: number) => new Date(T0.getTime() + ms);
const MIN = 60_000;

describe("login", () => {
  beforeEach(resetDb);

  it("logs in with correct secret", async () => {
    await makeUser("SHOP_FLOOR", { username: "ravi", secret: "4821" });
    const r = await login("ravi", "4821", T0);
    expect(r.ok).toBe(true);
    if (r.ok) expect((await getSessionUser(r.sessionId, T0))?.role).toBe("SHOP_FLOOR");
  });

  it('rejects wrong secret with reason "invalid"', async () => {
    await makeUser("SHOP_FLOOR", { username: "ravi", secret: "4821" });
    expect(await login("ravi", "0000", T0)).toEqual({ ok: false, reason: "invalid" });
  });

  it('unknown username is "invalid"', async () => {
    expect(await login("nobody", "0000", T0)).toEqual({ ok: false, reason: "invalid" });
  });

  it("locks after 5 failures", async () => {
    await makeUser("SHOP_FLOOR", { username: "ravi", secret: "4821" });
    for (let i = 0; i < 5; i++) await login("ravi", "0000", plus(i * 1000));
    expect(await login("ravi", "4821", plus(10_000))).toEqual({ ok: false, reason: "locked" });
    expect((await login("ravi", "4821", plus(15 * MIN + 10_000))).ok).toBe(true);
  });

  it("20 wrong PINs sent in parallel still lock the account", async () => {
    await makeUser("SHOP_FLOOR", { username: "ravi", secret: "4821" });
    const results = await Promise.all(Array.from({ length: 20 }, () => login("ravi", "0000", T0)));
    expect(results.every((r) => !r.ok)).toBe(true);
    expect(await login("ravi", "4821", plus(1000))).toEqual({ ok: false, reason: "locked" });
  });

  it("successful login resets the failure count", async () => {
    await makeUser("SHOP_FLOOR", { username: "ravi", secret: "4821" });
    for (let i = 0; i < 4; i++) await login("ravi", "0000", T0);
    expect((await login("ravi", "4821", T0)).ok).toBe(true);
    for (let i = 0; i < 4; i++) await login("ravi", "0000", T0);
    expect((await login("ravi", "4821", T0)).ok).toBe(true);
  });

  it("inactive user cannot log in", async () => {
    await makeUser("STORE", { username: "old", secret: "4821", active: false });
    expect(await login("old", "4821", T0)).toEqual({ ok: false, reason: "inactive" });
  });
});

describe("sessions", () => {
  beforeEach(resetDb);

  it("expired session returns null (admin 12 h, floor 30 days)", async () => {
    await makeUser("ADMIN", { username: "boss", secret: "long-secret-1" });
    await makeUser("SHOP_FLOOR", { username: "ravi", secret: "4821" });
    const a = await login("boss", "long-secret-1", T0);
    const f = await login("ravi", "4821", T0);
    if (!a.ok || !f.ok) throw new Error("login failed");
    expect(await getSessionUser(a.sessionId, plus(11 * 60 * MIN))).not.toBeNull();
    expect(await getSessionUser(a.sessionId, plus(13 * 60 * MIN))).toBeNull();
    expect(await getSessionUser(f.sessionId, plus(29 * 24 * 60 * MIN))).not.toBeNull();
    expect(await getSessionUser(f.sessionId, plus(31 * 24 * 60 * MIN))).toBeNull();
  });

  it("logout ends the session; undefined/garbage tokens return null", async () => {
    await makeUser("STORE", { username: "s1", secret: "4821" });
    const r = await login("s1", "4821", T0);
    if (!r.ok) throw new Error("login failed");
    await logout(r.sessionId);
    expect(await getSessionUser(r.sessionId, T0)).toBeNull();
    expect(await getSessionUser(undefined, T0)).toBeNull();
    expect(await getSessionUser("garbage", T0)).toBeNull();
  });

  it("session token is not stored in plain text", async () => {
    await makeUser("STORE", { username: "s1", secret: "4821" });
    const r = await login("s1", "4821", T0);
    if (!r.ok) throw new Error("login failed");
    expect(await prisma.session.count({ where: { id: r.sessionId } })).toBe(0);
  });

  it("deactivated user's existing session stops working", async () => {
    const u = await makeUser("STORE", { username: "s1", secret: "4821" });
    const r = await login("s1", "4821", T0);
    if (!r.ok) throw new Error("login failed");
    await prisma.user.update({ where: { id: u.id }, data: { active: false } });
    expect(await getSessionUser(r.sessionId, T0)).toBeNull();
  });
});

describe("requireRole", () => {
  it("throws 401 for no user and 403 for SHOP_FLOOR on ADMIN-only", () => {
    expect(() => requireRole(null, "ADMIN")).toThrow(AuthError);
    try { requireRole(null, "ADMIN"); } catch (e) { expect((e as AuthError).status).toBe(401); }
    const floor = { id: "x", name: "f", role: "SHOP_FLOOR" as const };
    try { requireRole(floor, "ADMIN"); expect.fail("should throw"); } catch (e) { expect((e as AuthError).status).toBe(403); }
    expect(requireRole(floor, "ADMIN", "SHOP_FLOOR")).toBe(floor);
  });
});

describe("createUser", () => {
  beforeEach(resetDb);

  it("enforces secret length: 4+ digits for floor roles, 10+ chars for ADMIN", async () => {
    const admin = await makeUser("ADMIN");
    await expect(createUser(admin, { name: "A", username: "a", role: "SHOP_FLOOR", secret: "123" })).rejects.toThrow();
    await expect(createUser(admin, { name: "A", username: "a", role: "SHOP_FLOOR", secret: "12ab" })).rejects.toThrow();
    await expect(createUser(admin, { name: "B", username: "b", role: "ADMIN", secret: "short-pw1" })).rejects.toThrow();
    const ok = await createUser(admin, { name: "C", username: "c", role: "STORE", secret: "4821" });
    expect(ok.role).toBe("STORE");
    expect((await login("c", "4821", T0)).ok).toBe(true);
  });

  it("only ADMIN can create users, and creation is audited", async () => {
    const floor = await makeUser("SHOP_FLOOR");
    await expect(createUser(floor, { name: "C", username: "c", role: "STORE", secret: "4821" })).rejects.toMatchObject({ status: 403 });
    const admin = await makeUser("ADMIN");
    await createUser(admin, { name: "C", username: "c", role: "STORE", secret: "4821" });
    expect(await prisma.auditLog.count({ where: { entity: "user", action: "create" } })).toBe(1);
  });
});
