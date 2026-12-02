import { describe, it, expect } from "vitest";
import { selectForDeletion, parseBackupName } from "../../ops/backup/retention";

const DAY = 86_400_000;
const d = (s: string) => new Date(`${s}T00:00:00Z`);
const iso = (t: Date) => t.toISOString().slice(0, 10);

describe("selectForDeletion", () => {
  it("400 consecutive days → keeps exactly 30 recent + 12 month-firsts (overlaps counted once)", () => {
    const today = d("2027-02-20");
    const files = Array.from({ length: 400 }, (_, i) => {
      const date = new Date(today.getTime() - i * DAY);
      return { name: `db-${iso(date)}.dump`, date };
    });
    const del = new Set(selectForDeletion(files, today));
    const kept = files.filter((f) => !del.has(f.name)).map((f) => iso(f.date)).sort();
    // last 30 days: 2027-01-22 .. 2027-02-20; month-firsts Mar-2026 .. Feb-2027, Feb-01 already in the 30
    expect(kept).toHaveLength(41);
    expect(kept).toContain("2026-03-01");
    expect(kept).toContain("2027-01-01");
    expect(kept).not.toContain("2026-02-01");
    expect(kept).not.toContain("2027-01-21");
    expect(kept.at(-1)).toBe("2027-02-20");
  });

  it("empty list → []", () => {
    expect(selectForDeletion([], d("2027-02-20"))).toEqual([]);
  });

  it("same-day duplicates → older one deleted", () => {
    const files = [
      { name: "db-2027-02-20.dump", date: new Date("2027-02-20T01:30:00Z") },
      { name: "db-2027-02-20-manual.dump", date: new Date("2027-02-20T15:00:00Z") },
    ];
    expect(selectForDeletion(files, d("2027-02-20"))).toEqual(["db-2027-02-20.dump"]);
  });

  it("keeps the 30 newest backups even if backups stopped weeks ago (count, not calendar window)", () => {
    const lastRun = d("2027-01-01");
    const files = Array.from({ length: 40 }, (_, i) => {
      const date = new Date(lastRun.getTime() - i * DAY);
      return { name: `db-${iso(date)}.dump`, date };
    });
    const del = new Set(selectForDeletion(files, d("2027-03-15")));
    const kept = files.filter((f) => !del.has(f.name)).map((f) => iso(f.date));
    expect(kept.slice(0, 30)).toEqual(files.slice(0, 30).map((f) => iso(f.date)));
    expect(kept).toContain("2026-12-01"); // month-first, within the 40
  });

  it("a month with a late first backup keeps its earliest available one", () => {
    const recent = Array.from({ length: 30 }, (_, i) => ({ name: `db-${iso(new Date(d("2027-06-01").getTime() - i * DAY))}.dump`, date: new Date(d("2027-06-01").getTime() - i * DAY) }));
    const old = ["2026-11-05", "2026-11-09"].map((s) => ({ name: `db-${s}.dump`, date: d(s) }));
    expect(selectForDeletion([...recent, ...old], d("2027-06-01"))).toEqual(["db-2026-11-09.dump"]);
  });

  it("parses backup file names; ignores others", () => {
    expect(parseBackupName("db-2027-02-20.dump")?.toISOString()).toBe("2027-02-20T00:00:00.000Z");
    expect(parseBackupName("files-2027-02-20.tar.gz")).not.toBeNull();
    expect(parseBackupName("notes.txt")).toBeNull();
  });
});
