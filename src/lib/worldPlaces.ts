// City, district and landmark lookup through Photon (OpenStreetMap), called from the browser.

export type WorldPlace = {
  key: string;
  name: string;
  city: string;
  country: string;
  countryCode: string;
  landmark?: boolean;
  where: string;
  center: [number, number]; // [lon, lat]
};

const PHOTON = "https://photon.komoot.io";

type Hit = WorldPlace & {
  osmKey: string;
  osmValue: string;
};

const text = (value: unknown) =>
  typeof value === "string" ? value.trim() : "";

function parseHit(feature: unknown): Hit | null {
  const { properties, geometry } = (feature ?? {}) as {
    properties?: Record<string, unknown>;
    geometry?: { coordinates?: unknown };
  };
  const coordinates = geometry?.coordinates;
  if (!properties || !Array.isArray(coordinates)) return null;
  const [lon, lat] = coordinates as unknown[];
  if (typeof lon !== "number" || typeof lat !== "number") return null;
  if (!(Math.abs(lon) <= 180 && Math.abs(lat) <= 90)) return null;

  const type = text(properties.osm_type).toLowerCase();
  const id = properties.osm_id;
  const name = text(properties.name);
  const countryCode = text(properties.countrycode).toUpperCase();
  if (!["n", "w", "r"].includes(type) || !Number.isSafeInteger(id)) return null;
  if (!name || !/^[A-Z]{2}$/.test(countryCode)) return null;

  const country = text(properties.country) || countryCode;
  const ownCity = text(properties.city);
  const where = [ownCity, text(properties.state), country].filter(
    (part, i, parts) => part && part !== name && parts.indexOf(part) === i,
  );
  return {
    key: `${type}${id as number}`,
    name,
    city: ownCity,
    country,
    countryCode,
    where: where.join(", "),
    center: [lon, lat],
    osmKey: text(properties.osm_key),
    osmValue: text(properties.osm_value),
  };
}

function parseHits(body: unknown): Hit[] {
  const features = (body as { features?: unknown } | null)?.features;
  if (!Array.isArray(features))
    throw new Error("Unexpected place search reply");
  return features.map(parseHit).filter((hit) => hit !== null);
}

const toPlace = (hit: Hit, city: string): WorldPlace => ({
  key: hit.key,
  name: hit.name,
  city,
  country: hit.country,
  countryCode: hit.countryCode,
  where: hit.where,
  center: hit.center,
});

/** Kilometres between two [lon, lat] points. */
export function distanceKm(a: [number, number], b: [number, number]) {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((b[1] - a[1]) * rad) / 2) ** 2 +
    Math.cos(a[1] * rad) *
      Math.cos(b[1] * rad) *
      Math.sin(((b[0] - a[0]) * rad) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(Math.min(1, h)));
}

const fold = (value: string) =>
  value
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLocaleLowerCase("en")
    .replace(/[^\p{L}\p{N}]/gu, "");

function unique<T extends { key: string; name: string }>(items: T[]) {
  const seen = new Set<string>();
  return items.filter((item) => {
    const name = fold(item.name);
    if (seen.has(item.key) || seen.has(name)) return false;
    seen.add(item.key).add(name);
    return true;
  });
}

export function toCities(body: unknown): WorldPlace[] {
  const hits = parseHits(body).filter(
    (hit) => hit.osmKey === "place" || hit.osmKey === "boundary",
  );
  const seen = new Set<string>();
  return hits
    .filter(
      (hit) =>
        !seen.has(hit.where + hit.name) && seen.add(hit.where + hit.name),
    )
    .slice(0, 6)
    .map((hit) => toPlace(hit, hit.name));
}

// How likely each OSM place type is to be a name people actually use.
const DISTRICT_SCORE: Record<string, number> = {
  suburb: 6,
  borough: 5,
  city: 5, // Tokyo's special wards
  town: 4,
  village: 3, // Lisbon's parishes
  quarter: 2,
  neighbourhood: 2,
  administrative: 1,
};

const ADMIN_NAME =
  /\b(ward|arrondissement|corporation|municipal\w*|district \d+|zone|sector|block|phase|stage|c[eé]lula|constituency|division)\b|\d/iu;

export function pickDistricts(
  city: WorldPlace,
  bodies: unknown[],
): WorldPlace[] {
  const ranked = bodies
    .flatMap(parseHits)
    .flatMap((hit) => {
      const score =
        hit.osmKey === "place" || hit.osmKey === "boundary"
          ? DISTRICT_SCORE[hit.osmValue]
          : undefined;
      const km = distanceKm(city.center, hit.center);
      const elsewhere =
        hit.countryCode !== city.countryCode ||
        (hit.city !== "" && fold(hit.city) !== fold(city.name));
      if (!score || elsewhere || km > 10) return [];
      if (fold(hit.name) === fold(city.name)) return [];
      return [
        { ...hit, score: score - (ADMIN_NAME.test(hit.name) ? 10 : 0), km },
      ];
    })
    .sort((a, b) => b.score - a.score || a.km - b.km);

  const picked: Hit[] = [];
  for (const hit of unique(ranked)) {
    if (picked.length === 5) break;
    if (picked.every((other) => distanceKm(other.center, hit.center) >= 1.2)) {
      picked.push(hit);
    }
  }
  const preferred = picked.filter((hit) => !ADMIN_NAME.test(hit.name));
  return (preferred.length >= 2 ? preferred : picked).map((hit) =>
    toPlace(hit, city.name),
  );
}

const AREA_VALUES = new Set([
  "suburb",
  "borough",
  "quarter",
  "neighbourhood",
  "city",
  "town",
  "village",
  "hamlet",
  "locality",
  "island",
  "administrative",
]);

export function toNearby(
  city: WorldPlace,
  body: unknown,
  kind: "area" | "destination",
): WorldPlace[] {
  const hits = parseHits(body).filter((hit) => {
    if (hit.countryCode !== city.countryCode) return false;
    if (distanceKm(city.center, hit.center) > 80) return false;
    const isArea =
      (hit.osmKey === "place" || hit.osmKey === "boundary") &&
      AREA_VALUES.has(hit.osmValue);
    // Squares and islands are places you can walk to, unlike streets.
    if (kind === "area") return isArea;
    return hit.osmKey !== "highway" && (!isArea || hit.osmValue === "island");
  });
  return unique(hits)
    .slice(0, 6)
    .map((hit) => toPlace(hit, city.name));
}

async function photon(
  path: "api/" | "reverse",
  params: [string, string][],
  signal: AbortSignal,
): Promise<unknown> {
  const query = new URLSearchParams([...params, ["lang", "en"]]);
  const response = await fetch(`${PHOTON}/${path}?${query}`, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(9000)]),
  });
  if (!response.ok) throw new Error(`Place search failed (${response.status})`);
  return response.json();
}

export async function searchCities(
  query: string,
  signal: AbortSignal,
): Promise<WorldPlace[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const body = await photon(
    "api/",
    [
      ["q", q],
      ["layer", "city"],
      ["limit", "10"],
    ],
    signal,
  );
  return toCities(body);
}

export async function discoverDistricts(
  city: WorldPlace,
  signal: AbortSignal,
): Promise<WorldPlace[]> {
  const at: [string, string][] = [
    ["lon", String(city.center[0])],
    ["lat", String(city.center[1])],
  ];
  // Two views, because cities map their districts differently: by place type
  // (Bengaluru's suburbs) and by Photon's district layer (Tokyo's wards).
  const results = await Promise.allSettled([
    photon(
      "reverse",
      [
        ...at,
        ["radius", "8"],
        ["limit", "50"],
        ["osm_tag", "place:suburb"],
        ["osm_tag", "place:borough"],
        ["osm_tag", "place:quarter"],
        ["osm_tag", "place:neighbourhood"],
      ],
      signal,
    ),
    photon(
      "reverse",
      [...at, ["radius", "6"], ["layer", "district"], ["limit", "40"]],
      signal,
    ),
  ]);
  signal.throwIfAborted();
  const bodies = results.flatMap((r) =>
    r.status === "fulfilled" ? [r.value] : [],
  );
  if (bodies.length === 0) throw new Error("District lookup unavailable");
  return pickDistricts(city, bodies);
}

export async function searchNearby(
  city: WorldPlace,
  query: string,
  kind: "area" | "destination",
  signal: AbortSignal,
): Promise<WorldPlace[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const [lon, lat] = city.center;
  const box = [
    Math.max(-180, lon - 1),
    Math.max(-90, lat - 0.72),
    Math.min(180, lon + 1),
    Math.min(90, lat + 0.72),
  ];
  const body = await photon(
    "api/",
    [
      ["q", q],
      ["lon", String(lon)],
      ["lat", String(lat)],
      ["bbox", box.join(",")],
      ["limit", "20"],
    ],
    signal,
  );
  const results = toNearby(city, body, kind);
  if (kind !== "area") return results;
  const markers = toNearby(city, body, "destination").map((p) => ({
    ...p,
    landmark: true,
    where: "Landmark · " + p.where,
  }));
  return [...results, ...markers].slice(0, 6);
}

export function osmLink(key: string) {
  return (
    "https://www.openstreetmap.org/" +
    (key.startsWith("n") ? "node" : key.startsWith("w") ? "way" : "relation") +
    "/" +
    key.slice(1)
  );
}

const services: Record<string, string> = {
  "railway:station": "Station",
  "railway:tram_stop": "Tram",
  "highway:bus_stop": "Bus",
  "shop:supermarket": "Supermarket",
  "shop:convenience": "Convenience shop",
  "leisure:park": "Park",
  "amenity:library": "Library",
  "amenity:pharmacy": "Pharmacy",
};
export async function dailyPlaces(area: WorldPlace, signal: AbortSignal) {
  const [lon, lat] = area.center;
  const params: [string, string][] = [
    ["lon", String(lon)],
    ["lat", String(lat)],
    ["radius", "1"],
    ["limit", "50"],
  ];
  for (const tag of Object.keys(services)) params.push(["osm_tag", tag]);
  const hits = parseHits(await photon("reverse", params, signal));
  const seen = new Set<string>();
  return hits
    .flatMap((hit) => {
      const label = services[hit.osmKey + ":" + hit.osmValue];
      const metres = Math.round(distanceKm(area.center, hit.center) * 1000);
      if (!label || metres > 1000 || hit.countryCode !== area.countryCode)
        return [];
      return [{ name: hit.name, metres, key: hit.key, label }];
    })
    .sort((a, b) => a.metres - b.metres)
    .filter((hit) => {
      if (seen.has(hit.label)) return false;
      seen.add(hit.label);
      return true;
    })
    .slice(0, 5);
}
