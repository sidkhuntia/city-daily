/** Calendar maths in a city's own timezone. Dates are YYYY-MM-DD strings. */

export const DAY_MS = 24 * 60 * 60 * 1000;
export const HOUR_MS = 60 * 60 * 1000;
export const MINUTE_MS = 60 * 1000;

export const WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

export const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

export function localDate(timezone: string, at: number): string {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(at));
}

export function localHour(timezone: string, at: number): number {
  const hour = new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    hour: "2-digit",
    hourCycle: "h23",
  }).format(new Date(at));
  return Number(hour);
}

export function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return (
    !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value)
  );
}

export function addDays(date: string, days: number): string {
  const at = Date.parse(`${date}T00:00:00Z`) + days * DAY_MS;
  return new Date(at).toISOString().slice(0, 10);
}

export function dateParts(date: string): {
  year: number;
  day: number;
  month: (typeof MONTHS)[number];
  weekday: (typeof WEEKDAYS)[number];
} {
  const at = new Date(`${date}T00:00:00Z`);
  return {
    year: at.getUTCFullYear(),
    day: at.getUTCDate(),
    month: MONTHS[at.getUTCMonth()],
    weekday: WEEKDAYS[at.getUTCDay()],
  };
}

export function ordinal(n: number): string {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  return `${n}${["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
}

/** "Tuesday the 29th", the way the host says dates. */
export function spokenDate(date: string): string {
  const { weekday, day } = dateParts(date);
  return `${weekday} the ${ordinal(day)}`;
}

/** Epoch ms of a clock time (8.5 is half past eight) on a date in a timezone. */
export function zonedTime(date: string, hour: number, timezone: string) {
  const asUtc = Date.parse(`${date}T00:00:00Z`) + hour * HOUR_MS;
  const shown = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(new Date(asUtc));
  const part = (type: string) =>
    shown.find((p) => p.type === type)?.value ?? "00";
  const offset =
    Date.parse(
      `${part("year")}-${part("month")}-${part("day")}T${part("hour")}:${part("minute")}:00Z`,
    ) - asUtc;
  return asUtc - offset;
}
