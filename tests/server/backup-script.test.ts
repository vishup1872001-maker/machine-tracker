import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, existsSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

function run(root: string) {
  return spawnSync("sh", ["ops/backup/backup.sh"], {
    env: { ...process.env, BACKUP_ROOT: root, ATTACHMENTS_SRC: root, BACKUP_REMOTE: "offsite:", PGHOST: "127.0.0.1", PGPASSWORD: "x" },
    encoding: "utf8",
  });
}

describe("backup.sh safety", () => {
  it("refuses to run when the backup drive marker is missing (drive not mounted) and touches nothing else", () => {
    const root = mkdtempSync(path.join(tmpdir(), "mt-unmounted-"));
    const r = run(root);
    expect(r.status).not.toBe(0);
    expect(r.stderr).toContain("not mounted");
    const status = JSON.parse(readFileSync(path.join(root, "last-status.json"), "utf8"));
    expect(status).toMatchObject({ ok: false, error: expect.stringContaining("not mounted") });
    expect(readdirSync(root).sort()).toEqual(["last-status.json"]);
    expect(existsSync(path.join(root, "db"))).toBe(false);
  });

  it("caps off-site deletions so a bad local folder can never wipe the remote copy", () => {
    expect(readFileSync("ops/backup/backup.sh", "utf8")).toMatch(/rclone sync [^\n]*--max-delete \d+/);
  });
});
