// Run with Node 24 after changing the landmarks. One request per second at most.
import { writeFile } from "node:fs/promises";
import { setTimeout } from "node:timers/promises";
import { districts } from "../../src/lib/edinburgh.ts";

const destinations = [
  ["Waverley Steps", -3.1900064, 55.9527895],
  ["Haymarket station", -3.2189062, 55.9453259],
  ["University library", -3.1889932, 55.9426681],
];
const routes = [];
for (const [name, lon, lat] of destinations) {
  const walks = {};
  for (const district of districts) {
    await setTimeout(1200);
    const request = `https://routing.openstreetmap.de/routed-foot/route/v1/foot/${district.center.join(",")};${lon},${lat}?overview=simplified&geometries=geojson`;
    const response = await fetch(request, {
      headers: {
        "User-Agent": "CityDaily/1.0 (https://citydaily.sidkhuntia.in)",
      },
      signal: AbortSignal.timeout(20000),
    });
    if (!response.ok) throw new Error(`${request}: ${response.status}`);
    const { routes, waypoints } = await response.json();
    const { distance, duration, geometry } = routes[0];
    if (waypoints.some((point) => point.distance > 120))
      throw new Error(`Check endpoints: ${request}`);
    walks[district.id] = {
      minutes: Math.round(duration / 60),
      metres: Math.round(distance),
      line: geometry.coordinates,
    };
    console.log(district.name, name, walks[district.id].minutes, "min");
  }
  routes.push({ name, lon, lat, walks });
}
await writeFile(
  "src/lib/edinburghRoutes.json",
  JSON.stringify({ date: new Date().toISOString().slice(0, 10), routes }) +
    "\n",
);
