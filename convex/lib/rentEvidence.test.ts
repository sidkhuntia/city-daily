import { expect, it } from "vitest";
import { supportedQuote } from "./rentEvidence";
it("requires the actual monthly amount, matching neighbourhood, bedrooms and currency", () => {
  const quote = "2 BHK apartment in Indiranagar, ₹45,000 per month";
  expect(supportedQuote(quote, 45000, "Indiranagar", 2, "INR")).toBe(true);
  expect(supportedQuote(quote, 4500, "Indiranagar", 2, "INR")).toBe(false);
  expect(supportedQuote(quote, 45000, "Indiranagar", 1, "INR")).toBe(false);
  expect(supportedQuote(quote, 45000, "Indiranagar", 2, "GBP")).toBe(false);
  expect(supportedQuote(quote, 45000, "Jayanagar", 2, "INR")).toBe(false);
  expect(
    supportedQuote(
      quote.replace("month", "week"),
      45000,
      "Indiranagar",
      2,
      "INR",
    ),
  ).toBe(false);
});
