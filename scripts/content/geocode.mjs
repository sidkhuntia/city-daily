// Nominatim lookups for pin coordinates, cached so each query is sent once.
// Usage: node scripts/content/geocode.mjs "query one" "query two"
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const cacheFile = new URL("./geocache.json", import.meta.url);
const cache = existsSync(cacheFile) ? JSON.parse(readFileSync(cacheFile, "utf8")) : {};

for (const query of process.argv.slice(2)) {
  if (!cache[query]) {
    const url = new URL("https://nominatim.openstreetmap.org/search");
    url.search = new URLSearchParams({ q: query, format: "jsonv2", limit: "3", addressdetails: "0" });
    const res = await fetch(url, { headers: { "User-Agent": "content-research-script" } });
    if (!res.ok) throw new Error(`${res.status} for ${query}`);
    cache[query] = (await res.json()).map((r) => ({
      name: r.display_name,
      lon: Number(r.lon),
      lat: Number(r.lat),
      type: `${r.category}/${r.type}`,
      url: `https://www.openstreetmap.org/${r.osm_type}/${r.osm_id}`,
    }));
    writeFileSync(cacheFile, JSON.stringify(cache, null, 2) + "\n");
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }
  console.log(`## ${query}`);
  for (const r of cache[query]) console.log(`  ${r.lon},${r.lat} ${r.type} ${r.url} | ${r.name.slice(0, 90)}`);
}
