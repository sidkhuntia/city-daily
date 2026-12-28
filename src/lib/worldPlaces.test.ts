import { describe, expect, it } from "vitest";
import {
  pickDistricts,
  toCities,
  toNearby,
  type WorldPlace,
} from "./worldPlaces";

let nextId = 1;
function feature(
  name: string,
  value: string,
  lon: number,
  lat: number,
  extra: Record<string, unknown> = {},
) {
  return {
    properties: {
      osm_type: "N",
      osm_id: nextId++,
      osm_key: "place",
      osm_value: value,
      name,
      city: "Tokyo",
      country: "Japan",
      countrycode: "jp",
      ...extra,
    },
    geometry: { coordinates: [lon, lat] },
  };
}

const tokyo: WorldPlace = {
  key: "r1",
  name: "Tokyo",
  city: "Tokyo",
  country: "Japan",
  countryCode: "JP",
  where: "Japan",
  center: [139.76, 35.68],
};

describe("world places", () => {
  it("keeps non-Latin cities and skips malformed features", () => {
    const body = {
      features: [
        null,
        { properties: { name: "x" } },
        feature("京都市", "city", 135.77, 35.01, {
          city: undefined,
          osm_type: "R",
          osm_id: 9,
        }),
      ],
    };
    expect(toCities(body)).toEqual([
      {
        key: "r9",
        name: "京都市",
        city: "京都市",
        country: "Japan",
        countryCode: "JP",
        where: "Japan",
        center: [135.77, 35.01],
      },
    ]);
  });

  it("prefers distinct named districts in the same city", () => {
    const body = {
      features: [
        feature("Marunouchi 1", "quarter", 139.765, 35.681),
        feature("Some Ward", "suburb", 139.79, 35.68),
        feature("Ginza", "quarter", 139.765, 35.67),
        feature("Shibuya", "suburb", 139.7, 35.66),
        // Same rank and within 1.2 km of Shibuya, but farther from the centre.
        feature("Next door", "suburb", 139.699, 35.659),
        feature("Kawasaki", "suburb", 139.71, 35.65, { city: "Kawasaki" }),
      ],
    };
    expect(pickDistricts(tokyo, [body, body]).map((p) => p.name)).toEqual([
      "Shibuya",
      "Ginza",
    ]);
  });

  it("keeps the closer of two equally ranked neighbours regardless of input order", () => {
    const nearer = feature("Nearer", "suburb", 139.701, 35.661);
    const farther = feature("Farther", "suburb", 139.7, 35.66);
    for (const features of [
      [farther, nearer],
      [nearer, farther],
    ]) {
      expect(pickDistricts(tokyo, [{ features }]).map((p) => p.name)).toEqual([
        "Nearer",
      ]);
    }
  });

  it("separates areas from destinations", () => {
    const body = {
      features: [
        feature("Asakusa", "suburb", 139.79, 35.71),
        feature("Senso-ji", "place_of_worship", 139.797, 35.715, {
          osm_key: "amenity",
        }),
        feature("Asakusa dori", "primary", 139.79, 35.71, {
          osm_key: "highway",
        }),
      ],
    };
    expect(toNearby(tokyo, body, "area").map((p) => p.name)).toEqual([
      "Asakusa",
    ]);
    expect(toNearby(tokyo, body, "destination").map((p) => p.name)).toEqual([
      "Senso-ji",
    ]);
  });
});
