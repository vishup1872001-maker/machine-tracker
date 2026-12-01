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
