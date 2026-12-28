import { expect, it } from "vitest";
import type { Nearby, Spot } from "../../shared/walk";
import { overviewSpots } from "./overview";

const place = (
  key: string,
  what: string,
  minutes: number,
  kind: Spot["kind"],
): Spot => ({
  key,
  what,
  name: key,
  minutes,
  kind,
  coordinates: [0, 0],
  source: { title: key, publisher: "test", url: "https://example.org" },
});
const park = place("p", "Park", 3, "park");
const nearby: Nearby = {
  areas: [],
  lines: [],
  stops: [place("s", "Tram", 2, "station")],
  sights: [park],
  groceries: [
    place("b", "Bakery", 1, "grocery"),
    place("g", "Supermarket", 6, "grocery"),
  ],
  services: [park],
  food: [],
  counts: {
    supermarkets: 1,
    otherGroceries: 1,
    restaurants: 0,
    cafes: 0,
    pharmacies: 0,
    parks: 1,
  },
};

it("shows everyday needs and avoids duplicating a park that is also a sight", () => {
  expect(overviewSpots(nearby, "move").map((p) => p.key)).toEqual([
    "s",
    "g",
    "p",
  ]);
  expect(overviewSpots(nearby, "visit").map((p) => p.key)).toEqual(["p", "s"]);
  expect(
    overviewSpots(
      { ...nearby, stops: [], services: [], groceries: [] },
      "move",
    ),
  ).toEqual([]);
});
