import { districts, type District } from "./edinburgh";
import snapshot from "./edinburghRoutes.json";

type Walk = { minutes: number; metres: number; line: number[][] };
type Destination = {
  name: string;
  lon: number;
  lat: number;
  walks: Record<string, Walk>;
};
export const destinations: Destination[] = snapshot.routes;
export const routeDate = snapshot.date;
export const rentReport =
  "https://www.citylets.co.uk/research/reports/property-rental-report-postcode-and-towns-2026-q3/?qtr=2026_Q3";
export const pounds = (amount: number) => "£" + amount.toLocaleString("en-GB");
export type Bedrooms = "one" | "two";
export type Option = District & {
  rent: number;
  walk: Walk;
  balance: number | null;
};

export function compareAreas(
  destination: Destination,
  bedrooms: Bedrooms,
  budget: string,
): Option[] {
  const cap = /^\d+$/.test(budget) ? Number(budget) : null;
  return districts.map((district) => ({
    ...district,
    walk: destination.walks[district.id],
    rent: district[bedrooms],
    balance: cap === null ? null : cap - district[bedrooms],
  }));
}

export function budgetSummary(options: Option[]) {
  const eligible = options.filter((o) => o.balance === null || o.balance >= 0);
  const cheapest = options.reduce((a, b) => (a.rent <= b.rent ? a : b));
  if (!eligible.length)
    return `The lowest average is in ${cheapest.postcode} (${cheapest.name}), ${pounds(Math.abs(cheapest.balance ?? 0))} over budget.`;
  const fastest = eligible.reduce((a, b) =>
    a.walk.minutes <= b.walk.minutes ? a : b,
  );
  const prefix =
    fastest.balance === null
      ? ""
      : `Average rent fits your budget in ${eligible.length} of ${options.length} areas. `;
  return (
    prefix +
    (eligible.length === 1
      ? `In ${fastest.name}, allow about ${fastest.walk.minutes} minutes on foot.`
      : `${fastest.name} has the shortest walk${eligible.length < options.length ? " among them" : ""} at about ${fastest.walk.minutes} minutes.`)
  );
}

export function tradeoff(a: Option, b: Option, days: number) {
  const [lower, higher] = a.rent <= b.rent ? [a, b] : [b, a];
  const money = higher.rent - lower.rent;
  const time = (lower.walk.minutes - higher.walk.minutes) * days * 2;
  const cost = money
    ? `${lower.postcode} averages ${pounds(money)} less per month than ${higher.postcode} (${pounds(money * 12)} a year at those rates).`
    : "Both postcodes have the same average rent.";
  const duration = Math.abs(time);
  const hours = Math.floor(duration / 60);
  const label = [
    hours && `${hours} hr`,
    duration % 60 && `${duration % 60} min`,
  ]
    .filter(Boolean)
    .join(" ");
  return (
    cost +
    " " +
    (time
      ? `Walking from ${lower.anchor} instead of ${higher.anchor} would take about ${label} ${time > 0 ? "more" : "less"} each week.`
      : "The two walks take about the same time.")
  );
}

// Web Mercator projection matching the local 3:2 OpenFreeMap extract.
const northing = (lat: number) =>
  (Math.asinh(Math.tan((lat * Math.PI) / 180)) * 180) / Math.PI;
export function project([lon, lat]: number[]) {
  return [
    600 + ((lon + 3.192) * 1200) / 0.21,
    400 + ((northing(55.951) - northing(lat)) * 1200) / 0.21,
  ];
}
