const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2027-02-15" (or an ISO timestamp's date part) → "15-Feb-27" (design §12 default format). */
export function formatDate(isoDate: string | null | undefined): string {
  if (!isoDate) return "";
  const [y, m, d] = isoDate.slice(0, 10).split("-");
  return `${d}-${MONTHS[Number(m) - 1]}-${y.slice(2)}`;
}

/** Thousands-separated amount with the configured currency code in front (blank if none set). */
export function formatMoney(value: string | undefined, currency: string): string {
  if (value === undefined) return "";
  const n = Number(value);
  const s = n.toLocaleString("en", { minimumFractionDigits: n % 1 === 0 ? 0 : 2, maximumFractionDigits: 2 });
  return currency ? `${currency} ${s}` : s;
}

/** A moment in time shown in the factory's time zone: "01-Dec-26 01:30". */
export function formatTimestamp(iso: string | Date | null | undefined, timeZone: string): string {
  if (!iso) return "";
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(typeof iso === "string" ? new Date(iso) : iso);
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  return `${formatDate(`${get("year")}-${get("month")}-${get("day")}`)} ${get("hour")}:${get("minute")}`;
}

/** Stock quantity for display: thousands separators, up to 3 decimals, no trailing zeros. */
export function formatQty(q: string | number): string {
  const n = Number(q);
  return n.toLocaleString("en", { maximumFractionDigits: 3 });
}
