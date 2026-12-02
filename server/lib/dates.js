export const DAY_MS = 24 * 60 * 60 * 1000;

export function toDate(value) {
  return value instanceof Date ? value : new Date(value);
}

export function toISODate(value) {
  return toDate(value).toISOString().slice(0, 10);
}

export function nowIso() {
  return new Date().toISOString();
}

export function addDays(value, days) {
  return new Date(toDate(value).getTime() + days * DAY_MS);
}

export function startOfDay(value) {
  const date = toDate(value);
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

export function daysBetween(from, to) {
  return Math.round((startOfDay(to).getTime() - startOfDay(from).getTime()) / DAY_MS);
}

export function isoDaysFromNow(days) {
  return toISODate(addDays(new Date(), days));
}

export function timestampDaysAgo(days) {
  return new Date(Date.now() - days * DAY_MS).toISOString();
}

export function isPast(value) {
  if (!value) return false;
  return startOfDay(value).getTime() < startOfDay(new Date()).getTime();
}
