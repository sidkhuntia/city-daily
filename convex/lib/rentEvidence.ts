const MONTH_AFTER =
  /^(?:\/-)?\s*(?:(?:\/|per|a|each|every)\s*(?:calendar\s+)?(?:month|mo)\b|p\.?c\.?m\b|p\.?m\b|monthly\b)/;
const OTHER_UNIT_AFTER =
  /^(?:\/-)?\s*(?:(?:\/|per|a|each|every)\s*(?:week|wk|day|night|year|yr|annum|sq)|p\.?w\b|p\.?a\b|weekly\b|yearly\b|lakhs?\b|lacs?\b|k\b)/;
const NOT_RENT = /\b(?:deposit|bond|advance|fees?|sale|save)\b[^\d]*$/;
const AVERAGE = /\b(?:average|avg|median|typical)\b/;

/**
 * Monthly rents a search passage states for this area, bedroom count and
 * currency. Each figure must itself be worded as monthly: listing pages mix
 * rents with deposits and prices for other homes. A passage whose rents
 * disagree widely describes several homes, so only a stated average counts.
 */
export function statedRents(
  text: string,
  district: string,
  beds: 1 | 2,
  currency: string,
): number[] {
  const passage = text.toLowerCase();
  if (!passage.includes(district.toLowerCase())) return [];
  const unit = new RegExp(
    `(?:\\b${beds}|\\b${beds === 1 ? "one" : "two"})[ -]*(?:bed(?:room)?s?|br|bhk)\\b`,
  );
  if (!unit.test(passage)) return [];

  const symbol = new Intl.NumberFormat("en", {
    style: "currency",
    currency,
    currencyDisplay: "narrowSymbol",
  })
    .formatToParts(1)
    .find((part) => part.type === "currency")?.value;
  const markers = [currency, symbol, ...(currency === "INR" ? ["rs"] : [])]
    .filter((marker): marker is string => Boolean(marker))
    .map((marker) => marker.toLowerCase());
  const marked = (before: string, after: string) =>
    markers.some((marker) => {
      const word = /^[a-z]+$/.test(marker);
      return (
        (before.endsWith(marker) &&
          !(
            word &&
            /[a-z]/.test(before.charAt(before.length - marker.length - 1))
          )) ||
        (after.startsWith(marker) &&
          !(word && /[a-z]/.test(after[marker.length] ?? "")))
      );
    });

  const found: { amount: number; average: boolean }[] = [];
  const sentences = passage
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/\brs\./g, "rs")
    .replace(/(\d)[,\s](?=\d{3}\b|\d{2},\d{3}\b)/g, "$1")
    .split(/[.!?;](?=\s|$)|[|#·\n]| — /);
  for (const sentence of sentences) {
    let previousEnd = 0;
    for (const match of sentence.matchAll(/\d+(?:[.,]\d+)?/g)) {
      const start = match.index;
      const end = start + match[0].length;
      const before = sentence.slice(0, start).trimEnd();
      const after = sentence.slice(end).trimStart();
      if (!marked(before, after)) continue;
      const lead = sentence.slice(previousEnd, start);
      previousEnd = end;
      const amount = Number(match[0]);
      const unitText = markers.reduce(
        (rest, marker) =>
          rest.startsWith(marker)
            ? rest.slice(marker.length).trimStart()
            : rest,
        after,
      );
      const range =
        /\d\s*(?:-|–|to)\s*[^\da-z]*(?:[a-z]{2,3})?\s*$/.test(before) ||
        /^(?:-|–|to\b)\s*[^\da-z]*(?:[a-z]{2,3})?\s*\d/.test(unitText);
      if (
        !Number.isSafeInteger(amount) ||
        amount <= 0 ||
        range ||
        NOT_RENT.test(lead) ||
        OTHER_UNIT_AFTER.test(unitText) ||
        !(MONTH_AFTER.test(unitText) || /\bmonthly\b|\bper month\b/.test(lead))
      )
        continue;
      found.push({ amount, average: AVERAGE.test(lead) });
    }
  }
  const amounts = found.map((rent) => rent.amount);
  const agree = Math.max(...amounts) <= 2 * Math.min(...amounts);
  return [
    ...new Set(
      found.filter((rent) => agree || rent.average).map((rent) => rent.amount),
    ),
  ];
}
