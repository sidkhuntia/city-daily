/** What a survey found, as numbered evidence for the answer desk. Pure. */
import type { SourceRef } from "../../shared/types";
import type { Journey, Nearby, Spot } from "../../shared/walk";
import type { Briefing } from "../answer/brief";
import type { Doc } from "../_generated/dataModel";

const MAP: SourceRef = {
  title: "Places on the open map",
  url: "https://www.openstreetmap.org/copyright",
  publisher: "OpenStreetMap",
};

const line = (s: Spot) =>
  [
    `${s.name} (${s.what}, ${s.minutes} min on foot`,
    s.hours && `, ${s.hours}`,
    ")",
  ]
    .filter(Boolean)
    .join("");

const route = (j: Journey) =>
  `About ${j.minutes} minutes: ${j.legs
    .map((l) =>
      [l.mode, l.line, l.to && `to ${l.to}`, `${l.minutes} min`]
        .filter(Boolean)
        .join(" "),
    )
    .join(", then ")}.`;

/** The rides in the other direction, since models reverse a route badly. */
export function wayBack(j: Journey): string {
  const rides = j.legs
    .map((leg, i) => ({ leg, board: j.legs[i - 1]?.to }))
    .filter(({ leg, board }) => leg.mode !== "walk" && leg.to && board)
    .reverse()
    .map(({ leg, board }) =>
      [leg.mode, leg.line, `from ${leg.to} to ${board}`]
        .filter(Boolean)
        .join(" "),
    );
  return rides.length > 0
    ? `Going to ${j.from} instead, take the ${rides.join(", then the ")}.`
    : "";
}

export function areaBriefing(
  area: Doc<"areas">,
): Omit<Briefing, "history" | "weather"> {
  const nearby = area.nearby as Nearby | undefined;
  const cards: Briefing["cards"] = [];
  const add = (title: string, spots: Spot[] | undefined, source = MAP) => {
    if (spots?.length) {
      cards.push({ title, summary: spots.map(line).join("; "), source });
    }
  };
  add(
    "Supermarkets, markets, groceries and food shops nearby (a day with no hours is unknown, not closed)",
    nearby?.groceries.slice(0, 14),
  );
  add(
    "Restaurants, cafés and places to eat dinner or lunch nearby",
    nearby?.food.slice(0, 12),
  );
  add("Pharmacies, clinics, doctors, parks nearby", nearby?.services);
  add("Metro, train, tram and bus stops nearby", nearby?.stops);
  add("Sights and things to see nearby", nearby?.sights.slice(0, 12));
  const transit = {
    title: "Public transport routes",
    url: "https://transitous.org/sources/",
    publisher: "Transitous",
  };
  if (area.arrival?.fromAirport) {
    cards.push({
      title: `Getting between here and the airport, ${area.arrival.fromAirport.from}`,
      summary:
        `From the airport to ${area.name}: ${route(area.arrival.fromAirport)} ${wayBack(area.arrival.fromAirport)}`.trim(),
      source: transit,
    });
  }
  if (area.arrival?.toCentre) {
    cards.push({
      title: "Getting to the city centre on a weekday morning commute",
      summary: route(area.arrival.toCentre),
      source: transit,
    });
  }
  if (area.rent && area.rent !== "none") {
    cards.push({
      title: "Rent for a flat here",
      summary: area.rent.summary,
      source: area.rent.sources[0],
    });
  }
  const spots = nearby
    ? [
        ...nearby.sights.slice(0, 12),
        ...nearby.food.slice(0, 12),
        ...nearby.groceries.slice(0, 12),
        ...nearby.stops.slice(0, 6),
        ...nearby.services.slice(0, 8),
      ]
    : [];
  return {
    cityName: [area.name, area.city].filter(Boolean).join(", "),
    country: area.country,
    timezone: area.timezone,
    cards,
    stories: [],
    pins: spots
      .filter((s, i) => spots.findIndex((o) => o.key === s.key) === i)
      .map((s) => ({ key: s.key, name: s.name, description: s.what })),
  };
}
