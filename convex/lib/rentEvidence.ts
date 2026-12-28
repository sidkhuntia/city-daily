/** Reject guessed conversions, invented figures and prices with ambiguous units.
 * The search passage is shown for human review before an amount can be used. */
export function supportedQuote(
  text: string,
  amount: number,
  district: string,
  beds: 1 | 2,
  currency: string,
) {
  if (
    !Number.isSafeInteger(amount) ||
    amount <= 0 ||
    !text.toLowerCase().includes(district.toLowerCase())
  )
    return false;
  const unit = new RegExp(
    `(?:\\b${beds}|\\b${beds === 1 ? "one" : "two"})[ -]*(?:bed(?:room)?s?|br|bhk)\\b`,
    "i",
  );
  if (!unit.test(text) || !/(?:\bmonths?\b|monthly|\bpcm\b|\/mo\b)/i.test(text))
    return false;
  const symbol = new Intl.NumberFormat("en", {
    style: "currency",
    currency,
    currencyDisplay: "narrowSymbol",
  })
    .formatToParts(1)
    .find((part) => part.type === "currency")?.value;
  const markers = [
    currency,
    symbol,
    ...(currency === "INR" ? ["Rs.", "Rs"] : []),
  ].filter((m): m is string => Boolean(m));
  const compact = text.replace(/(\d)[,\s](?=\d{3}\b|\d{2},\d{3}\b)/g, "$1");
  return [...compact.matchAll(/\d+(?:[.,]\d+)?/g)].some((m) => {
    if (m[0] !== String(amount)) return false;
    const start = compact.slice(0, m.index).trimEnd();
    const end = compact.slice(m.index + m[0].length).trimStart();
    return markers.some(
      (marker) => start.endsWith(marker) || end.startsWith(marker),
    );
  });
}
