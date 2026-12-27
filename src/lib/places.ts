/**
 * Any city by name, from Open-Meteo's geocoder (no key). Only what the visitor
 * types is sent.
 */
export interface Place {
  id: number;
  name: string;
  region: string;
  country: string;
  timezone: string;
  lat: number;
  lng: number;
}

interface Result {
  id?: number;
  name?: string;
  admin1?: string;
  country?: string;
  timezone?: string;
  latitude?: number;
  longitude?: number;
  feature_code?: string;
}

const BASE = "https://geocoding-api.open-meteo.com/v1";

function toPlace(r: Result): Place | null {
  if (
    r.id === undefined ||
    !r.name ||
    !r.timezone ||
    r.latitude === undefined ||
    r.longitude === undefined
  ) {
    return null;
  }
  return {
    id: r.id,
    name: r.name,
    region: r.admin1 && r.admin1 !== r.name ? r.admin1 : "",
    country: r.country ?? "",
    timezone: r.timezone,
    lat: r.latitude,
    lng: r.longitude,
  };
}

export async function searchPlaces(
  name: string,
  signal: AbortSignal,
): Promise<Place[]> {
  const params = new URLSearchParams({ name, count: "10", language: "en" });
  const response = await fetch(`${BASE}/search?${params}`, { signal });
  if (!response.ok) throw new Error(`Geocoder answered ${response.status}`);
  const body = (await response.json()) as { results?: Result[] };
  return (body.results ?? [])
    .filter((r) => r.feature_code?.startsWith("PPL"))
    .map(toPlace)
    .filter((place) => place !== null)
    .slice(0, 5);
}

export async function placeById(id: number): Promise<Place | null> {
  const response = await fetch(`${BASE}/get?id=${id}&language=en`);
  if (!response.ok) return null;
  return toPlace((await response.json()) as Result);
}
