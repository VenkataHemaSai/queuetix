export const statusNames = {
  draft: "Draft",
  scheduled: "Scheduled",
  lobby_open: "Lobby open",
  opening: "Opening",
  on_sale: "On sale",
  sold_out: "Sold out",
  ended: "Ended",
};

export function currencyDigits(currency) {
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency,
  }).resolvedOptions().maximumFractionDigits;
}

export function toMinor(value, currency) {
  const digits = currencyDigits(currency);
  const match = /^\d+(?:\.(\d+))?$/.exec(value.trim());
  if (!match || (match[1]?.length ?? 0) > digits) return null;
  const [major, fraction = ""] = value.trim().split(".");
  const amount =
    Number(major) * 10 ** digits + Number(fraction.padEnd(digits, "0"));
  return Number.isSafeInteger(amount) && amount <= 100_000_000 ? amount : null;
}

export function localDayBoundary(value, end = false) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  )
    return;
  if (end) date.setDate(day + 1);
  return date.toISOString();
}

export function formatPrice(amount, currency) {
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency,
  }).format(amount / 10 ** currencyDigits(currency));
}

export function formatDate(value, timeZone) {
  return new Intl.DateTimeFormat(undefined, {
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone,
    timeZoneName: "short",
  }).format(new Date(value));
}

export function pageNumber(query) {
  const value = Number(query.get("page"));
  return Number.isInteger(value) && value >= 1 && value <= 1000 ? value : 1;
}
