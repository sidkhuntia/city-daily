/** Turns raw pages and search hits into compact documents for the editor. */
import { DAY_MS, HOUR_MS } from "../lib/time";

/** Drops images and link targets, which are tokens with no information. */
export function cleanMarkdown(markdown: string): string {
  return markdown
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const UNIT_MS: Record<string, number> = {
  minute: 60 * 1000,
  hour: HOUR_MS,
  day: DAY_MS,
  week: 7 * DAY_MS,
  month: 30 * DAY_MS,
};

/** News results date themselves "3 hours ago" or "12 Dec 2026". */
export function parsePublished(
  value: string | undefined,
  now: number,
): string | undefined {
  if (!value) return undefined;
  const relative = /(\d+|an?)\s+(minute|hour|day|week|month)s?\s+ago/i.exec(
    value,
  );
  if (relative) {
    const count = /^an?$/i.test(relative[1]) ? 1 : Number(relative[1]);
    const at = now - count * UNIT_MS[relative[2].toLowerCase()];
    return new Date(at).toISOString().slice(0, 10);
  }
  // A date without a zone is read as UTC so the day does not shift.
  const zoned = /\d[T ]\d|Z$|GMT|[+-]\d\d:?\d\d$/.test(value);
  const at = Date.parse(zoned ? value : `${value} UTC`);
  const fallback = Number.isNaN(at) ? Date.parse(value) : at;
  return Number.isNaN(fallback)
    ? undefined
    : new Date(fallback).toISOString().slice(0, 10);
}
