/**
 * The truth gate for model-written lines: every number, weekday and month the
 * host says must appear in the material the line cites.
 */
import { MONTHS, WEEKDAYS, dateParts } from "./time";

const UNITS = [
  "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten",
  "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen",
  "seventeen", "eighteen", "nineteen",
]; // prettier-ignore

const TENS = [
  "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety",
]; // prettier-ignore

// "one", "first" and "second" are left out: they are mostly ordinary English.
const ORDINAL_UNITS = [
  "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth",
  "eleventh", "twelfth", "thirteenth", "fourteenth", "fifteenth", "sixteenth",
  "seventeenth", "eighteenth", "nineteenth",
]; // prettier-ignore

const ORDINAL_TENS: Record<string, number> = { twentieth: 20, thirtieth: 30 };

const MAGNITUDES: Record<string, number> = {
  hundred: 100,
  thousand: 1000,
  million: 1_000_000,
};

const magnitude = (word: string | undefined) =>
  MAGNITUDES[word?.replace(/s$/, "") ?? ""];

/** Small spelled numbers, with how many words they took. */
function spelled(words: string[], i: number): [number, number] | null {
  const word = words[i];
  const tens = TENS.indexOf(word);
  if (tens >= 0) {
    const next = words[i + 1] ?? "";
    const unit = ["one", ...UNITS.slice(0, 8)].indexOf(next) + 1;
    const nth =
      ["first", "second", ...ORDINAL_UNITS.slice(0, 7)].indexOf(next) + 1;
    return [(tens + 2) * 10 + (unit || nth), unit || nth ? 2 : 1];
  }
  if (UNITS.includes(word)) return [UNITS.indexOf(word) + 2, 1];
  if (ORDINAL_UNITS.includes(word)) return [ORDINAL_UNITS.indexOf(word) + 3, 1];
  return word in ORDINAL_TENS ? [ORDINAL_TENS[word], 1] : null;
}

/** "forty thousand", "40,000" and "40 thousand" are all 40000. */
function numbers(text: string): number[] {
  const words =
    text
      .replace(/(\d),(?=\d{3})/g, "$1")
      .toLowerCase()
      .match(/\d+(?:\.\d+)?|[a-z]+/g) ?? [];
  const found: number[] = [];
  for (let i = 0; i < words.length;) {
    const digits = /^\d/.test(words[i]) ? Number(words[i]) : null;
    const read = digits === null ? spelled(words, i) : ([digits, 1] as const);
    let value = read?.[0] ?? magnitude(words[i]);
    i += read?.[1] ?? 1;
    if (value === undefined) continue;
    while (magnitude(words[i])) value *= magnitude(words[i++]);
    found.push(value);
  }
  return found;
}

/** Canonical facts in a text: "n:29", "weekday:tuesday", "month:december". */
export function extractFacts(text: string): Set<string> {
  const facts = new Set<string>(numbers(text).map((n) => `n:${n}`));
  for (const day of WEEKDAYS) {
    if (new RegExp(`\\b${day}s?\\b`).test(text)) {
      facts.add(`weekday:${day.toLowerCase()}`);
    }
  }
  for (const month of MONTHS) {
    // "May" and "March" are also verbs, so they need a date-like neighbour.
    const pattern =
      month === "May" || month === "March"
        ? new RegExp(
            `(\\b(in|of|on|early|late|mid|until|from|since|by)[ -]${month}\\b)|(\\d(st|nd|rd|th)? ${month}\\b)|(\\b${month} \\d)`,
          )
        : new RegExp(`\\b${month}\\b`);
    if (pattern.test(text)) facts.add(`month:${month.toLowerCase()}`);
  }
  return facts;
}

export interface Corpus {
  texts: string[];
  /** ISO dates whose day, month, weekday and year count as cited. */
  dates: string[];
}

export function corpusFacts(corpus: Corpus): Set<string> {
  const facts = new Set<string>();
  for (const text of corpus.texts) {
    for (const fact of extractFacts(text)) facts.add(fact);
    // A source that says 18:00 supports a host who says "six".
    for (const match of text.matchAll(/\b(1[3-9]|2[0-3])[:.][0-5]\d\b/g)) {
      facts.add(`n:${Number(match[1]) - 12}`);
    }
    // A source that counts 40,000 supports "thousands".
    const largest = Math.max(0, ...numbers(text));
    for (const size of Object.values(MAGNITUDES)) {
      if (largest >= size) facts.add(`n:${size}`);
    }
  }
  for (const date of corpus.dates) {
    const parts = dateParts(date);
    facts.add(`n:${parts.day}`);
    facts.add(`n:${parts.year}`);
    facts.add(`month:${parts.month.toLowerCase()}`);
    facts.add(`weekday:${parts.weekday.toLowerCase()}`);
  }
  return facts;
}

/** Facts said in `line` that the corpus does not contain. */
export function ungroundedFacts(line: string, corpus: Corpus): string[] {
  const known = corpusFacts(corpus);
  return [...extractFacts(line)].filter((fact) => !known.has(fact));
}
