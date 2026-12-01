import { describe, it, expect, beforeEach } from "vitest";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { getBackupStatus } from "@/server/backup/status";

let dir: string;
const now = new Date("2027-02-20T09:00:00Z");

describe("getBackupStatus", () => {
  beforeEach(() => { dir = mkdtempSync(path.join(tmpdir(), "mt-bk-")); });

  it("not configured when BACKUP_DIR is unset", async () => {
    expect(await getBackupStatus(now, undefined)).toEqual({ configured: false });
  });

  it("configured but no backup yet → stale", async () => {
    expect(await getBackupStatus(now, dir)).toMatchObject({ configured: true, stale: true, last: null });
  });

  it("fresh success (< 36 h) is not stale; 37 h old is stale; a failed last run shows its error", async () => {
    const write = (o: object) => writeFileSync(path.join(dir, "last-status.json"), JSON.stringify(o));
    write({ at: "2027-02-19T20:00:00Z", ok: true, lastSuccessAt: "2027-02-19T20:00:00Z", dbBytes: 1000, filesBytes: 2000, offsiteOk: true });
    expect(await getBackupStatus(now, dir)).toMatchObject({ stale: false, last: { ok: true } });
    write({ at: "2027-02-18T20:00:00Z", ok: true, lastSuccessAt: "2027-02-18T20:00:00Z", dbBytes: 1, filesBytes: 1, offsiteOk: true });
    expect(await getBackupStatus(now, dir)).toMatchObject({ stale: true });
    write({ at: "2027-02-20T08:00:00Z", ok: false, error: "pg_dump failed", lastSuccessAt: "2027-02-19T20:00:00Z" });
    expect(await getBackupStatus(now, dir)).toMatchObject({ stale: false, last: { ok: false, error: "pg_dump failed" } });
  });

  it("corrupt status file → stale, never throws", async () => {
    writeFileSync(path.join(dir, "last-status.json"), "{not json");
    expect(await getBackupStatus(now, dir)).toMatchObject({ configured: true, stale: true });
  });
});
