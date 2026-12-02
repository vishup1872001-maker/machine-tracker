import { describe, it, expect } from "vitest";
import { assertEnv } from "@/server/env";

const ok = { DATABASE_URL: "postgres://x", SESSION_SECRET: "s", FACTORY_TZ: "Asia/Kolkata" };

describe("assertEnv", () => {
  it("accepts a complete environment", () => {
    expect(() => assertEnv(ok)).not.toThrow();
  });
  it("refuses to start without FACTORY_TZ", () => {
    expect(() => assertEnv({ ...ok, FACTORY_TZ: "" })).toThrow(/FACTORY_TZ/);
  });
  it("refuses an invalid time zone", () => {
    expect(() => assertEnv({ ...ok, FACTORY_TZ: "Mars/Olympus" })).toThrow(/not a valid IANA/);
  });
  it("refuses to start without SESSION_SECRET", () => {
    expect(() => assertEnv({ ...ok, SESSION_SECRET: undefined })).toThrow(/SESSION_SECRET/);
  });
});
