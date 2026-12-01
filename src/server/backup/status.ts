import { readFile } from "node:fs/promises";
import path from "node:path";

export type LastRun = { at: string; ok: boolean; lastSuccessAt?: string; dbBytes?: number; filesBytes?: number; offsiteOk?: boolean; error?: string };
export type BackupStatus = { configured: false } | { configured: true; stale: boolean; last: LastRun | null };

export const STALE_HOURS = 36;

/** Reads <BACKUP_DIR>/last-status.json written by ops/backup/backup.sh. Never throws. */
export async function getBackupStatus(now: Date = new Date(), dir: string | undefined = process.env.BACKUP_DIR): Promise<BackupStatus> {
  if (!dir) return { configured: false };
  let last: LastRun | null = null;
  try {
    last = JSON.parse(await readFile(path.join(dir, "last-status.json"), "utf8")) as LastRun;
  } catch {
    last = null;
  }
  const success = last?.lastSuccessAt ?? (last?.ok ? last.at : undefined);
  const stale = !success || now.getTime() - new Date(success).getTime() > STALE_HOURS * 3_600_000;
  return { configured: true, stale, last };
}
