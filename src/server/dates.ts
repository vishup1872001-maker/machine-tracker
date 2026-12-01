/**
 * Business dates (order date, promised date, target dispatch) are calendar dates with no time.
 * They are stored as UTC-midnight `Date`s and exchanged as "yyyy-mm-dd" strings.
 */
const RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function parseDateOnly(s: string): Date {
  const m = RE.exec(s.trim());
  if (!m) throw new RangeError(`Not a yyyy-mm-dd date: "${s}"`);
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  if (d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) throw new RangeError(`Not a real date: "${s}"`);
  return d;
}

export function toDateOnly(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Today's calendar date in the factory time zone, as a UTC-midnight Date. */
export function todayInFactory(now: Date = new Date(), tz: string = process.env.FACTORY_TZ ?? "UTC"): Date {
  const s = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  return parseDateOnly(s);
}

export const DAY_MS = 86_400_000;
