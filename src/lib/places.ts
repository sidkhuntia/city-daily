/**
 * Any city or neighbourhood by name, from Photon (OpenStreetMap, no key).
 * Only what the visitor types is sent.
 */
export interface Place {
  /** OpenStreetMap key, e.g. "w945061630". */
  key: string;
  name: string;
  city: string;
  country: string;
  /** "Neighbourhood in Lisbon, Portugal". */
  where: string;
}

interface Feature {
  properties: {
    osm_type?: string;
    osm_id?: number;
    osm_key?: string;
    osm_value?: string;
    type?: string;
    name?: string;
    city?: string;
    state?: string;
    country?: string;
  };
}

const DENSE = /^(city|town|suburb|quarter|neighbourhood|borough|district)$/;

export async function searchPlaces(
  name: string,
  signal: AbortSignal,
): Promise<Place[]> {
  const params = new URLSearchParams({ q: name, limit: "12", lang: "en" });
  for (const layer of ["city", "district", "locality"]) {
    params.append("layer", layer);
  }
  const response = await fetch(`https://photon.komoot.io/api/?${params}`, {
    signal,
  });
  if (!response.ok) throw new Error(`Place search answered ${response.status}`);
  const body = (await response.json()) as { features?: Feature[] };
  const seen = new Set<string>();
  return (
    (body.features ?? [])
      .map(({ properties: p }) => p)
      .filter((p) => p.osm_type && p.osm_id && p.name)
      // Villages and farms have too little on the map to walk around.
      .sort(
        (a, b) =>
          Number(DENSE.test(b.osm_value ?? "") || b.type === "district") -
          Number(DENSE.test(a.osm_value ?? "") || a.type === "district"),
      )
      .map((p): Place => {
        const city = p.city && p.city !== p.name ? p.city : "";
        return {
          key: `${p.osm_type!.toLowerCase()}${p.osm_id}`,
          name: p.name!,
          city,
          country: p.country ?? "",
          where: [city || p.state, p.country]
            .filter((part) => part && part !== p.name)
            .join(", "),
        };
      })
      .filter((place) => {
        const id = `${place.name}|${place.where}`;
        if (seen.has(id)) return false;
        seen.add(id);
        return true;
      })
      .slice(0, 6)
  );
}
