import type { LngLat, Route } from "../../shared/types";
import type { WorldPlace } from "./worldPlaces";

export type WalkTime = { minutes: number; metres: number };
type Table = {
  durations?: (number | null)[][];
  distances?: (number | null)[][];
  sources?: { distance: number }[];
  destinations?: { distance: number }[];
};

export function readTimes(areas: WorldPlace[], data: Table) {
  const times: Record<string, WalkTime> = {};
  for (const [i, area] of areas.entries()) {
    const seconds = data.durations?.[i]?.[0],
      metres = data.distances?.[i]?.[0];
    if (
      seconds == null ||
      metres == null ||
      !Number.isFinite(seconds) ||
      !Number.isFinite(metres) ||
      seconds < 0 ||
      metres < 0
    )
      continue;
    if (!(
      Number(data.sources?.[i]?.distance) <= 120 &&
      Number(data.destinations?.[0]?.distance) <= 120
    ))
      continue;
    times[area.key] = {
      minutes: Math.round(seconds / 60),
      metres: Math.round(metres),
    };
  }
  return times;
}

// Share a single queue between the table and the line on the map.
let nextSlot = 0;
const cache = new Map<string, unknown>();
async function request(
  path: string,
  signal: AbortSignal,
  retry = true,
): Promise<unknown> {
  if (cache.has(path)) return cache.get(path);
  while (nextSlot > Date.now()) {
    await new Promise((resolve) =>
      window.setTimeout(resolve, nextSlot - Date.now()),
    );
    signal.throwIfAborted();
  }
  signal.throwIfAborted();
  nextSlot = Date.now() + 1600;
  const response = await fetch(
    "https://routing.openstreetmap.de/routed-foot/" + path,
    { signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]) },
  );
  if (response.status === 429 && retry) {
    const wait = Number(response.headers.get("Retry-After")) || 4;
    if (wait <= 15) {
      nextSlot = Math.max(nextSlot, Date.now() + wait * 1000);
      return request(path, signal, false);
    }
  }
  if (!response.ok) throw new Error("Routing unavailable");
  const data: unknown = await response.json();
  if (cache.size >= 40) cache.clear();
  cache.set(path, data);
  return data;
}
const point = (p: WorldPlace) => p.center.map((n) => n.toFixed(6)).join(",");
export async function walkingTimes(
  areas: WorldPlace[],
  target: WorldPlace,
  signal: AbortSignal,
) {
  const path = [...areas, target].map(point).join(";");
  const data = (await request(
    `table/v1/foot/${path}?destinations=${areas.length}&annotations=duration,distance`,
    signal,
  )) as Table;
  if (!data.durations) throw new Error("No walking times");
  return readTimes(areas, data);
}

export async function walkingLine(
  area: WorldPlace,
  target: WorldPlace,
  signal: AbortSignal,
): Promise<Route> {
  const path = `${point(area)};${point(target)}`;
  const data = (await request(
    `route/v1/foot/${path}?overview=simplified&geometries=geojson`,
    signal,
  )) as {
    routes?: { geometry: { coordinates: LngLat[] } }[];
    waypoints?: { distance: number }[];
  };
  const coordinates = data.routes?.[0]?.geometry?.coordinates;
  if (
    !coordinates ||
    coordinates.length < 2 ||
    data.waypoints?.some((w) => w.distance > 120)
  )
    throw new Error("No walking route");
  return {
    key: path,
    kind: "walk",
    name: area.name + " to " + target.name,
    coordinates,
    source: {
      title: "Walking route",
      url: "https://routing.openstreetmap.de/",
      publisher: "OSRM",
    },
  };
}

export function compareWeek(
  first: string,
  second: string,
  days: number,
  a?: number,
  b?: number,
) {
  if (a === undefined || b === undefined)
    return "A weekly comparison needs walking routes for both areas.";
  const minutes = Math.abs(a - b) * 2 * days;
  if (!minutes) return "Both walks take about the same time.";
  const h = Math.floor(minutes / 60),
    m = minutes % 60;
  const time = [h && h + " hr", m && m + " min"].filter(Boolean).join(" ");
  return `From ${a < b ? first : second}, you’d spend about ${time} less walking each week.`;
}
