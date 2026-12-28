import { expect, it } from "vitest";
import { statedRents } from "./rentEvidence";

it("requires a monthly amount, matching neighbourhood, bedrooms and currency", () => {
  const quote = "2 BHK apartment in Indiranagar, ₹45,000 per month";
  expect(statedRents(quote, "Indiranagar", 2, "INR")).toEqual([45000]);
  expect(statedRents(quote, "Indiranagar", 1, "INR")).toEqual([]);
  expect(statedRents(quote, "Indiranagar", 2, "GBP")).toEqual([]);
  expect(statedRents(quote, "Jayanagar", 2, "INR")).toEqual([]);
  expect(
    statedRents(quote.replace("month", "week"), "Indiranagar", 2, "INR"),
  ).toEqual([]);
});

it("offers nothing from a listings page that mixes prices", () => {
  // As returned by a live search. It once offered 150,000 for a 20,000 flat.
  const page =
    "1 BHK Flats for Rent in Vasanth Nagar, Bangalore — # 6 - 1 BHK Flats for rent in Vasanth Nagar, Bangalore ## [1 BHK House for Rent In Vasanth Nagar](https://www.nobroker.in/property/1-bhk-apartment-for-rs-20000/8a9f/detail) Rent (Negotiable) ₹ 1,50,000 ## Premium Properties ₹ 10,000 / Month ₹ 60,000 / Month ₹ 90,000 / Month ₹ 1.3 Lacs / Month";
  expect(statedRents(page, "Vasanth Nagar", 1, "INR")).toEqual([]);
});

it("reads one listing's rent, however the currency is written", () => {
  const listing =
    "1 BHK Flats for Rent in Vasanth nagar, Bangalore — Fully furnished builder floor available. Available at rent of rs. 25000 per month. It has super area of 370 sqft.";
  expect(statedRents(listing, "Vasanth Nagar", 1, "INR")).toEqual([25000]);
  expect(
    statedRents("1 bed flat in Leith, 1,100 GBP pcm", "Leith", 1, "GBP"),
  ).toEqual([1100]);
});

it("ignores deposits, yearly prices, ranges and other units", () => {
  const rents = (text: string) =>
    statedRents(`1 bedroom flat in Leith. ${text}`, "Leith", 1, "GBP");
  expect(rents("Rent £1,100 per month, deposit £1,650")).toEqual([1100]);
  expect(rents("Deposit £1,650 a month in advance")).toEqual([]);
  expect(rents("£13,200 per year")).toEqual([]);
  expect(rents("Monthly rent £250 per week")).toEqual([]);
  expect(rents("£900 - £1,400 per month")).toEqual([]);
  expect(rents("£900 to £1,400 per month")).toEqual([]);
});

it("keeps a stated average when single rents beside it disagree", () => {
  expect(
    statedRents(
      "The average monthly rent for a 1 bedroom flat in Leith is £1,084. Studio £600 per month. Penthouse £2,900 per month.",
      "Leith",
      1,
      "GBP",
    ),
  ).toEqual([1084]);
});
