/**
 * Backup retention (design §8.3): keep the 30 newest daily backups and the first backup of each of
 * the last 12 calendar months; everything else may be deleted.
 * "30 newest" counts backups that exist (not a calendar window), so if backups stop for a while the
 * last good ones are never pruned away.
 *
 * Runs with plain Node (type stripping) in the backup container:
 *   node --experimental-strip-types retention.ts <dir>    → prints file names to delete, one per line
 */
export type BackupFile = { name: string; date: Date };

const NAME = /^(?:db|files)-(\d{4})-(\d{2})-(\d{2})/;

export function parseBackupName(name: string): Date | null {
  const m = NAME.exec(name);
  return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : null;
}

const dayKey = (d: Date) => d.toISOString().slice(0, 10);
const monthKey = (d: Date) => d.toISOString().slice(0, 7);

export function selectForDeletion(files: BackupFile[], today: Date): string[] {
  // One backup per day: the newest of that day; other same-day files go.
  const byDay = new Map<string, BackupFile>();
  const del = new Set<string>();
  for (const f of files) {
    const k = dayKey(f.date);
    const cur = byDay.get(k);
    if (!cur) byDay.set(k, f);
    else if (f.date > cur.date) { del.add(cur.name); byDay.set(k, f); }
    else del.add(f.name);
  }

  const days = [...byDay.values()].sort((a, b) => b.date.getTime() - a.date.getTime());
  const keep = new Set(days.slice(0, 30).map((f) => f.name));

  // First backup of each of the last 12 calendar months (including the current one).
  const months = new Set<string>();
  for (let i = 0; i < 12; i++) months.add(monthKey(new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - i, 1))));
  const firstOfMonth = new Map<string, BackupFile>();
  for (const f of days) {
    const mk = monthKey(f.date);
    if (!months.has(mk)) continue;
    const cur = firstOfMonth.get(mk);
    if (!cur || f.date < cur.date) firstOfMonth.set(mk, f);
  }
  for (const f of firstOfMonth.values()) keep.add(f.name);

  for (const f of days) if (!keep.has(f.name)) del.add(f.name);
  return files.map((f) => f.name).filter((n) => del.has(n));
}

// CLI
const isMain = typeof process !== "undefined" && process.argv[1] && import.meta.url.endsWith(process.argv[1].split("/").pop()!);
if (isMain && process.argv[2]) {
  const { readdirSync, statSync } = await import("node:fs");
  const path = await import("node:path");
  const dir = process.argv[2];
  const files = readdirSync(dir)
    .map((name) => ({ name, day: parseBackupName(name) }))
    .filter((f): f is { name: string; day: Date } => f.day !== null)
    .map((f) => ({ name: f.name, date: new Date(f.day.getTime() + (statSync(path.join(dir, f.name)).mtimeMs % 86_400_000)) }));
  for (const n of selectForDeletion(files, new Date())) console.log(n);
}
